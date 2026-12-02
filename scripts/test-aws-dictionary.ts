import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  awsProgress,
  filterAwsServices,
  findAwsService,
  toggleAwsKnown,
} from '../src/interactive/awsFilter.ts';

const Bi = z.object({ ar: z.string().min(1), en: z.string().min(1) });
const BiList = z.object({
  ar: z.array(z.string().min(1)).min(1),
  en: z.array(z.string().min(1)).min(1),
});

const Schema = z.object({
  categories: z.array(z.object({
    id: z.string(),
    title: Bi,
    startHere: Bi,
  })).length(12),
  services: z.array(z.object({
    id: z.string(),
    name: Bi,
    category: z.string(),
    summary: Bi,
    whatItIs: Bi,
    keyDetails: BiList,
    whenToUse: BiList,
    whenNotToUse: BiList,
    compareWith: Bi,
    pricingModel: Bi,
    docsUrl: z.string().url(),
    relatedServiceIds: z.array(z.string()),
    termIds: z.array(z.string()),
    tags: z.array(z.string()),
    example: z.object({
      lang: z.literal('ts'),
      do: z.object({ code: z.string().min(1) }),
      dont: z.object({ code: z.string().min(1) }),
    }).optional(),
  })).min(80),
});

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const raw = JSON.parse(readFileSync(join(root, 'src/data/aws-services.json'), 'utf8'));
const data = Schema.parse(raw);

assert.ok(data.services.length >= 80);
assert.equal(new Set(data.services.map(s => s.id)).size, data.services.length);
assert.ok(data.services.some(s => s.id.includes('bedrock') || s.name.en.includes('Bedrock')));
assert.ok(data.services.some(s => s.name.en.includes('Q Developer') || s.id.includes('q-developer')));

const ai = data.services.filter(s => s.category === 'ai-ml');
assert.ok(ai.length >= 18, `ai-ml count ${ai.length}`);

for (const s of data.services) {
  assert.ok(s.docsUrl.startsWith('https://'));
  assert.ok(s.keyDetails.ar.length >= 4 && s.keyDetails.ar.length <= 6);
  assert.ok(s.keyDetails.en.length >= 4 && s.keyDetails.en.length <= 6);
  if (s.example) {
    assert.equal(s.example.lang, 'ts');
    assert.ok(!/[\u0600-\u06FF]/.test(s.example.do.code));
    assert.ok(!/[\u0600-\u06FF]/.test(s.example.dont.code));
  }
}

const known = toggleAwsKnown({}, data.services[0].id);
assert.equal(known[data.services[0].id], true);
const progress = awsProgress(data.services.length, known);
assert.equal(progress.knownCount, 1);

const filtered = filterAwsServices(data, {
  categoryId: 'ai-ml',
  query: 'bedrock',
  knownFilter: 'all',
  known: {},
  lang: 'en',
});
assert.ok(filtered.length === 1);
assert.ok(filtered[0].services.length >= 1);

const found = findAwsService(data, data.services[0].id);
assert.ok(found);
assert.equal(found!.service.id, data.services[0].id);

console.log(`test-aws-dictionary: ok (${data.services.length} services, ${ai.length} ai-ml)`);
