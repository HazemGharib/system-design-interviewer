/**
 * Pitfalls & Tips: schema shape + filter/progress helpers.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import {
  allPitfallItems,
  filterPitfallItems,
  filterPitfallSections,
  findPitfallItem,
  pitfallsProgress,
  togglePitfallKnown,
} from '../src/interactive/pitfallsFilter';
import type { PitfallsJson } from '../src/content/types';

const Bi = z.object({ ar: z.string().min(1), en: z.string().min(1) });
const PitfallCode = z.object({
  code: z.string().min(1),
  complexity: z.string().min(1).optional(),
});
const PitfallsSchema = z.object({
  sections: z.array(z.object({
    id: z.enum(['clean-code', 'pitfalls', 'algorithms']),
    title: Bi,
    items: z.array(z.object({
      id: z.string().min(1),
      title: Bi,
      explanation: Bi,
      lang: z.enum(['ts', 'js', 'py']),
      do: PitfallCode,
      dont: PitfallCode,
      termIds: z.array(z.string()),
      tags: z.array(z.string()),
    })).min(1),
  })).length(3),
});

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const raw = JSON.parse(readFileSync(join(root, 'src/data/pitfalls.json'), 'utf8'));
const parsed = PitfallsSchema.parse(raw);
const data = parsed as PitfallsJson;

assert.equal(data.sections.length, 3);
assert.ok(data.sections.find(s => s.id === 'clean-code')!.items.length >= 12);
assert.ok(data.sections.find(s => s.id === 'pitfalls')!.items.length >= 12);
assert.ok(data.sections.find(s => s.id === 'algorithms')!.items.length >= 10);

const all = allPitfallItems(data);
const ids = new Set(all.map(i => i.id));
assert.equal(ids.size, all.length);

const arabicRe = /[\u0600-\u06FF]/;
for (const section of data.sections) {
  for (const item of section.items) {
    assert.ok(item.do.code.trim().length > 0);
    assert.ok(item.dont.code.trim().length > 0);
    assert.ok(!arabicRe.test(item.do.code), `${item.id} do.code has Arabic`);
    assert.ok(!arabicRe.test(item.dont.code), `${item.id} dont.code has Arabic`);
    assert.ok(!item.title.ar.includes('واحدةحدة'), `${item.id} title typo`);
    assert.ok(!item.explanation.ar.includes('واحدةحدة'), `${item.id} explanation typo`);
    if (section.id === 'algorithms') {
      assert.ok(item.do.complexity);
      assert.ok(item.dont.complexity);
    }
  }
}

assert.ok(findPitfallItem(data, 'meaningful-names'));
assert.equal(findPitfallItem(data, 'missing-id'), null);

const filtered = filterPitfallItems(all, {
  query: 'idempotency',
  knownFilter: 'all',
  known: {},
  lang: 'en',
});
assert.ok(filtered.some(i => i.id === 'missing-idempotency'));

const knownOnly = filterPitfallItems(all, {
  query: '',
  knownFilter: 'known',
  known: { 'meaningful-names': true },
  lang: 'en',
});
assert.equal(knownOnly.length, 1);
assert.equal(knownOnly[0].id, 'meaningful-names');

const sections = filterPitfallSections(data, {
  sectionId: 'clean-code',
  query: 'early',
  knownFilter: 'all',
  known: {},
  lang: 'en',
});
assert.equal(sections.length, 1);
assert.ok(sections[0].items.some(i => i.id === 'early-return'));

let known = togglePitfallKnown({}, 'a');
assert.equal(known.a, true);
known = togglePitfallKnown(known, 'a');
assert.equal(known.a, undefined);

const progress = pitfallsProgress(all.length, { 'meaningful-names': true, 'early-return': true });
assert.equal(progress.knownCount, 2);
assert.equal(progress.total, all.length);
assert.ok(progress.percent > 0 && progress.percent < 100);

console.log('test-pitfalls: ok');
