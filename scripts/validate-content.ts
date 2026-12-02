#!/usr/bin/env npx tsx
/**
 * Validates JSON content under src/data/. Fails the build on schema/i18n/glossary issues.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'src/data');
const errors: string[] = [];

function fail(msg: string) {
  errors.push(msg);
}

const Bi = z.object({ ar: z.string().min(1), en: z.string().min(1) });

const ChecklistItem = z.object({
  text: Bi,
  detail: z.object({
    ar: z.object({ why: z.string(), how: z.string(), tradeoffs: z.string(), examples: z.string(), mistakes: z.string() }),
    en: z.object({ why: z.string(), how: z.string(), tradeoffs: z.string(), examples: z.string(), mistakes: z.string() }),
  }),
});

const Stage = z.object({
  id: z.string().min(1),
  title: Bi,
  shortTitle: Bi,
  prompt: Bi,
  items: z.array(ChecklistItem).min(1),
  level: z.enum(['senior', 'staff']),
});

const FormulaPart = z.union([
  z.object({ text: z.string() }),
  z.object({ const: z.number() }),
  z.object({ ref: z.string().min(1) }),
  z.object({ var: z.string().min(1) }),
]);

const CapacityVarRange = z.object({
  goodMin: z.number(),
  goodMax: z.number(),
  okMin: z.number(),
  okMax: z.number(),
});

const CapacityVariable = z.object({
  id: z.string().min(1),
  label: Bi,
  unit: Bi,
  default: z.number(),
  role: z.enum(['input', 'assumption']),
  range: CapacityVarRange.optional(),
  rangeHint: Bi.optional(),
});

const CapacityMetric = z.object({
  id: z.string().min(1),
  label: Bi,
  unit: Bi,
  format: z.enum(['count', 'qps', 'storage']),
  expr: z.string().min(1),
  display: z.array(FormulaPart).min(1),
  practice: z.boolean(),
});

const Chaos = z.object({
  id: z.string(),
  title: Bi,
  description: Bi,
  afterStage: z.string(),
  seconds: z.number().positive(),
  checklist: z.array(Bi).min(1),
});

const Tradeoff = z.object({
  id: z.string(),
  question: Bi,
  optionA: Bi,
  optionB: Bi,
  expected: z.enum(['A', 'B', 'either']),
  expectedNote: Bi,
  prosA: Bi,
  consA: Bi,
  prosB: Bi,
  consB: Bi,
  whenOtherWins: Bi,
});

const DrawingContainer = z.object({
  id: z.string().min(1),
  label: Bi,
  x: z.number(),
  y: z.number(),
  w: z.number().positive(),
  h: z.number().positive(),
  parentId: z.string().nullable().optional(),
});

const FlowStep = z.object({
  id: z.string().min(1),
  caption: Bi,
  nodes: z.array(z.string()).optional(),
  edgeKeys: z.array(z.string()).min(1),
  packet: z.object({ from: z.string().min(1), to: z.string().min(1) }).optional(),
  durationMs: z.number().positive().optional(),
});

const Flow = z.object({
  id: z.string().min(1),
  title: Bi,
  steps: z.array(FlowStep).min(1),
});

const Drawing = z.object({
  components: z.array(z.string()).min(1),
  edges: z.array(z.object({ from: z.string(), to: z.string(), label: Bi })),
  referenceLayout: z.array(z.object({ type: z.string(), x: z.number(), y: z.number() })),
  containers: z.array(DrawingContainer).optional(),
});

const ScenarioSchema = z.object({
  id: z.string().min(1),
  title: Bi,
  description: Bi,
  difficulty: Bi,
  estimatedTime: Bi,
  problemStatement: Bi,
  facts: z.array(z.object({ label: Bi, value: Bi })).min(1),
  stages: z.array(Stage).min(1),
  capacity: z.object({
    variables: z.array(CapacityVariable).min(1),
    metrics: z.array(CapacityMetric).min(1),
    steps: z.array(Bi).min(1),
  }).nullable(),
  chaos: z.array(Chaos),
  tradeoffs: z.array(Tradeoff),
  drawing: Drawing.nullable(),
  flows: z.array(Flow).optional(),
});

const CheatEntry = z.object({
  id: z.string(),
  problem: Bi,
  patterns: Bi,
  when: Bi,
  tradeoffs: Bi,
  example: Bi,
  tags: z.array(z.string()),
  termIds: z.array(z.string()).default([]),
});

const CheatsheetSchema = z.object({
  categories: z.array(z.object({
    id: z.string(),
    title: Bi,
    entries: z.array(CheatEntry).min(1),
  })).min(1),
  numbers: z.object({
    title: Bi,
    items: z.array(z.object({ label: Bi, value: Bi })).min(1),
  }),
});

const GlossarySchema = z.object({
  categories: z.array(z.object({ id: z.string(), title: Bi })).min(1),
  terms: z.array(z.object({
    id: z.string(),
    category: z.string(),
    name: Bi,
    short: Bi,
    definition: Bi,
    when: Bi,
    pros: Bi,
    cons: Bi,
    example: Bi,
    related: z.array(z.string()),
  })).min(1),
});

function readJson(rel: string) {
  return JSON.parse(readFileSync(join(dataDir, rel), 'utf8'));
}

console.log('Validating content JSON…');

const glossary = GlossarySchema.parse(readJson('glossary.json'));
const termIds = new Set(glossary.terms.map(t => t.id));
const catIds = new Set(glossary.categories.map(c => c.id));

for (const term of glossary.terms) {
  if (!catIds.has(term.category)) fail(`glossary term "${term.id}" has unknown category "${term.category}"`);
  for (const rel of term.related) {
    if (!termIds.has(rel)) fail(`glossary term "${term.id}" related to missing id "${rel}"`);
  }
}

const cheatsheet = CheatsheetSchema.parse(readJson('cheatsheet.json'));
for (const cat of cheatsheet.categories) {
  for (const entry of cat.entries) {
    for (const tid of entry.termIds || []) {
      if (!termIds.has(tid)) fail(`cheatsheet entry "${entry.id}" links missing glossary term "${tid}"`);
    }
    if (!(entry.termIds || []).length) fail(`cheatsheet entry "${entry.id}" has no termIds`);
  }
}

const manifest = readJson('scenarios/manifest.json') as { scenarios: { id: string }[] };
const scenarioFiles = readdirSync(join(dataDir, 'scenarios')).filter(f => f.endsWith('.json') && f !== 'manifest.json');
const fileIds = scenarioFiles.map(f => f.replace(/\.json$/, ''));

for (const id of manifest.scenarios.map(s => s.id)) {
  if (!fileIds.includes(id)) fail(`manifest lists scenario "${id}" but src/data/scenarios/${id}.json is missing`);
}
for (const id of fileIds) {
  if (!manifest.scenarios.some(s => s.id === id)) fail(`scenario file "${id}.json" missing from manifest.json`);
}

for (const file of scenarioFiles) {
  const raw = readJson(`scenarios/${file}`);
  const parsed = ScenarioSchema.safeParse(raw);
  if (!parsed.success) {
    fail(`scenario ${file}: ${parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
    continue;
  }
  const sc = parsed.data;
  if (sc.id !== file.replace(/\.json$/, '')) fail(`scenario file ${file} id mismatch (${sc.id})`);
  const stageIds = new Set(sc.stages.map(s => s.id));
  for (const incident of sc.chaos) {
    if (!stageIds.has(incident.afterStage)) fail(`scenario ${sc.id} chaos "${incident.id}" afterStage "${incident.afterStage}" not in stages`);
  }
  if (sc.drawing) {
    for (const edge of sc.drawing.edges) {
      if (!sc.drawing.components.includes(edge.from as never) && !sc.drawing.referenceLayout.some(r => r.type === edge.from)) {
        // soft: components list should include edge endpoints
      }
    }
  }
  const rawFlows = (raw as { flows?: unknown }).flows;
  if (Array.isArray(rawFlows) && sc.drawing) {
    const edgeKeySet = new Set(sc.drawing.edges.map(e => `${e.from}->${e.to}`));
    const layoutTypes = new Set(sc.drawing.referenceLayout.map(r => r.type));
    for (const flow of rawFlows as {
      id: string;
      steps: {
        id: string;
        nodes?: string[];
        edgeKeys: string[];
        packet?: { from: string; to: string };
      }[];
    }[]) {
      for (const step of flow.steps) {
        for (const n of step.nodes || []) {
          if (!layoutTypes.has(n) && !sc.drawing.components.includes(n)) {
            fail(`scenario ${sc.id} flow "${flow.id}" step "${step.id}" node "${n}" not in drawing`);
          }
        }
        for (const ek of step.edgeKeys) {
          if (!edgeKeySet.has(ek)) {
            fail(`scenario ${sc.id} flow "${flow.id}" step "${step.id}" edgeKey "${ek}" not in drawing.edges`);
          }
        }
        if (step.packet) {
          const pk = `${step.packet.from}->${step.packet.to}`;
          if (!edgeKeySet.has(pk)) {
            fail(`scenario ${sc.id} flow "${flow.id}" step "${step.id}" packet ${pk} not in drawing.edges`);
          }
        }
      }
    }
  }
  if (sc.capacity) {
    const varIds = new Set(sc.capacity.variables.map(v => v.id));
    const metricIds = new Set<string>();
    if (!sc.capacity.variables.some(v => v.role === 'input')) {
      fail(`scenario ${sc.id} capacity has no input variables`);
    }
    for (const v of sc.capacity.variables) {
      if (v.role === 'assumption') {
        if (!v.range) fail(`scenario ${sc.id} assumption "${v.id}" missing range`);
        else if (v.range.goodMin > v.range.goodMax || v.range.okMin > v.range.okMax) {
          fail(`scenario ${sc.id} assumption "${v.id}" has invalid range bounds`);
        }
        if (!v.rangeHint) fail(`scenario ${sc.id} assumption "${v.id}" missing rangeHint`);
      }
    }
    for (const m of sc.capacity.metrics) {
      metricIds.add(m.id);
      for (const part of m.display) {
        if ('var' in part && !varIds.has(part.var)) fail(`scenario ${sc.id} metric "${m.id}" display var "${part.var}" missing`);
        if ('ref' in part && !varIds.has(part.ref) && !metricIds.has(part.ref) && !sc.capacity.metrics.some(x => x.id === part.ref)) {
          // ref may point to earlier metric — check full set after loop
        }
      }
    }
    const allMetricIds = new Set(sc.capacity.metrics.map(m => m.id));
    for (const m of sc.capacity.metrics) {
      for (const part of m.display) {
        if ('ref' in part && !varIds.has(part.ref) && !allMetricIds.has(part.ref)) {
          fail(`scenario ${sc.id} metric "${m.id}" display ref "${part.ref}" missing`);
        }
      }
    }
  }
}

const PaletteItem = z.object({
  type: z.string().min(1),
  label: Bi,
  color: z.string().min(1),
  short: z.string().min(1),
  category: z.enum(['networking', 'compute', 'storage', 'data', 'messaging', 'observability', 'security']),
  awsService: Bi,
  icon: z.string().regex(/^aws-icons\/.+\.svg$/, 'icon must be aws-icons/*.svg'),
});

const palette = readJson('palette.json') as { items: unknown[] };
if (!palette.items?.length) fail('palette.json has no items');
else {
  const seen = new Set<string>();
  for (const raw of palette.items) {
    const parsed = PaletteItem.safeParse(raw);
    if (!parsed.success) {
      fail(`palette item invalid: ${parsed.error.message}`);
      continue;
    }
    const item = parsed.data;
    if (seen.has(item.type)) fail(`palette duplicate type "${item.type}"`);
    seen.add(item.type);
    const iconPath = join(root, 'public', item.icon);
    if (!existsSync(iconPath)) fail(`palette icon missing for "${item.type}": public/${item.icon}`);
  }
  for (const file of scenarioFiles) {
    const sc = readJson(`scenarios/${file}`) as { id: string; drawing?: { components?: string[] } | null };
    if (!sc.drawing?.components) continue;
    for (const c of sc.drawing.components) {
      if (!seen.has(c)) fail(`scenario ${sc.id} drawing component "${c}" not in palette.json`);
    }
  }
}

// Light templates.json check (optional file)
const templatesPath = join(dataDir, 'templates.json');
if (existsSync(templatesPath)) {
  try {
    const templates = JSON.parse(readFileSync(templatesPath, 'utf8')) as {
      generic?: { id?: string; blocks?: unknown[] }[];
      scenarios?: Record<string, { blocks?: unknown[] }>;
    };
    if (!Array.isArray(templates.generic) || templates.generic.length < 1) {
      fail('templates.json generic must be a non-empty array');
    } else {
      for (const tpl of templates.generic) {
        if (!tpl?.id) fail('templates.json generic entry missing id');
        if (!Array.isArray(tpl.blocks) || tpl.blocks.length < 2) {
          fail(`templates.json generic "${tpl?.id || '?'}" needs ≥2 blocks`);
        }
      }
    }
  } catch (e) {
    fail(`templates.json parse error: ${(e as Error).message}`);
  }
}

const PitfallCode = z.object({
  code: z.string().min(1),
  complexity: z.string().min(1).optional(),
});

const PitfallItem = z.object({
  id: z.string().min(1),
  title: Bi,
  explanation: Bi,
  lang: z.enum(['ts', 'js', 'py']),
  do: PitfallCode,
  dont: PitfallCode,
  termIds: z.array(z.string()),
  tags: z.array(z.string()),
});

const PitfallsSchema = z.object({
  sections: z.array(z.object({
    id: z.enum(['clean-code', 'pitfalls', 'algorithms']),
    title: Bi,
    items: z.array(PitfallItem).min(1),
  })).length(3),
});

const pitfallsPath = join(dataDir, 'pitfalls.json');
if (!existsSync(pitfallsPath)) {
  fail('pitfalls.json is missing');
} else {
  const pitfallsRaw = readJson('pitfalls.json');
  const pitfallsParsed = PitfallsSchema.safeParse(pitfallsRaw);
  if (!pitfallsParsed.success) {
    fail(`pitfalls.json: ${pitfallsParsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  } else {
    const pitfalls = pitfallsParsed.data;
    const ids = new Set<string>();
    const sectionIds = pitfalls.sections.map(s => s.id);
    for (const need of ['clean-code', 'pitfalls', 'algorithms'] as const) {
      if (!sectionIds.includes(need)) fail(`pitfalls.json missing section "${need}"`);
    }
    for (const section of pitfalls.sections) {
      if (section.id === 'clean-code' && section.items.length < 12) {
        fail(`pitfalls clean-code needs ≥12 items (got ${section.items.length})`);
      }
      if (section.id === 'pitfalls' && section.items.length < 12) {
        fail(`pitfalls common section needs ≥12 items (got ${section.items.length})`);
      }
      if (section.id === 'algorithms' && section.items.length < 10) {
        fail(`pitfalls algorithms needs ≥10 items (got ${section.items.length})`);
      }
      for (const entry of section.items) {
        if (ids.has(entry.id)) fail(`pitfalls duplicate item id "${entry.id}"`);
        ids.add(entry.id);
        for (const tid of entry.termIds) {
          if (!termIds.has(tid)) fail(`pitfalls item "${entry.id}" links missing glossary term "${tid}"`);
        }
        if (section.id === 'algorithms') {
          if (!entry.do.complexity || !entry.dont.complexity) {
            fail(`pitfalls algorithm item "${entry.id}" must include complexity on both do and dont`);
          }
        }
        if (!entry.do.code.trim() || !entry.dont.code.trim()) {
          fail(`pitfalls item "${entry.id}" needs non-empty do/dont code`);
        }
        const arabicInCode = /[\u0600-\u06FF]/;
        if (arabicInCode.test(entry.do.code)) {
          fail(`pitfalls item "${entry.id}" do.code must not contain Arabic (keep comments in English)`);
        }
        if (arabicInCode.test(entry.dont.code)) {
          fail(`pitfalls item "${entry.id}" dont.code must not contain Arabic (keep comments in English)`);
        }
        for (const field of ['title', 'explanation'] as const) {
          const ar = entry[field].ar;
          if (ar.includes('واحدةحدة')) {
            fail(`pitfalls item "${entry.id}" ${field}.ar contains typo "واحدةحدة" (use "واحدة")`);
          }
        }
      }
    }
  }
}

const AwsBiList = z.object({
  ar: z.array(z.string().min(1)).min(1),
  en: z.array(z.string().min(1)).min(1),
});

const AwsCategoryIds = z.enum([
  'compute',
  'containers',
  'storage',
  'databases',
  'networking',
  'security',
  'integration',
  'analytics',
  'developer-tools',
  'management',
  'serverless',
  'ai-ml',
]);

const AwsExample = z.object({
  lang: z.literal('ts'),
  do: z.object({ code: z.string().min(1) }),
  dont: z.object({ code: z.string().min(1) }),
});

const AwsService = z.object({
  id: z.string().min(1),
  name: Bi,
  category: AwsCategoryIds,
  summary: Bi,
  whatItIs: Bi,
  keyDetails: AwsBiList,
  whenToUse: AwsBiList,
  whenNotToUse: AwsBiList,
  compareWith: Bi,
  pricingModel: Bi,
  docsUrl: z.string().url().refine((u) => u.startsWith('https://'), 'docsUrl must be https'),
  relatedServiceIds: z.array(z.string()),
  termIds: z.array(z.string()),
  tags: z.array(z.string()),
  example: AwsExample.optional(),
});

const AwsServicesSchema = z.object({
  categories: z.array(z.object({
    id: AwsCategoryIds,
    title: Bi,
    startHere: Bi,
  })).length(12),
  services: z.array(AwsService).min(80),
});

const awsPath = join(dataDir, 'aws-services.json');
let awsCount = 0;
if (!existsSync(awsPath)) {
  fail('aws-services.json is missing');
} else {
  const awsRaw = readJson('aws-services.json');
  const awsParsed = AwsServicesSchema.safeParse(awsRaw);
  if (!awsParsed.success) {
    fail(`aws-services.json: ${awsParsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  } else {
    const aws = awsParsed.data;
    awsCount = aws.services.length;
    const catIds = new Set(aws.categories.map(c => c.id));
    const needed = [
      'compute', 'containers', 'storage', 'databases', 'networking', 'security',
      'integration', 'analytics', 'developer-tools', 'management', 'serverless', 'ai-ml',
    ] as const;
    for (const need of needed) {
      if (!catIds.has(need)) fail(`aws-services.json missing category "${need}"`);
    }
    const serviceIds = new Set<string>();
    const arabicInCode = /[\u0600-\u06FF]/;
    for (const cat of aws.categories) {
      if (!cat.startHere.ar.trim() || !cat.startHere.en.trim()) {
        fail(`aws category "${cat.id}" needs startHere`);
      }
    }
    for (const svc of aws.services) {
      if (serviceIds.has(svc.id)) fail(`aws duplicate service id "${svc.id}"`);
      serviceIds.add(svc.id);
      if (!catIds.has(svc.category)) fail(`aws service "${svc.id}" unknown category "${svc.category}"`);
      if (svc.keyDetails.ar.length < 4 || svc.keyDetails.en.length < 4) {
        fail(`aws service "${svc.id}" keyDetails needs ≥4 bullets`);
      }
      if (svc.keyDetails.ar.length > 6 || svc.keyDetails.en.length > 6) {
        fail(`aws service "${svc.id}" keyDetails should be ≤6 bullets`);
      }
      for (const tid of svc.termIds) {
        if (!termIds.has(tid)) fail(`aws service "${svc.id}" links missing glossary term "${tid}"`);
      }
      if (svc.example) {
        if (arabicInCode.test(svc.example.do.code) || arabicInCode.test(svc.example.dont.code)) {
          fail(`aws service "${svc.id}" example code must not contain Arabic`);
        }
      }
    }
    for (const svc of aws.services) {
      for (const rid of svc.relatedServiceIds) {
        if (!serviceIds.has(rid)) fail(`aws service "${svc.id}" relatedServiceIds missing "${rid}"`);
      }
    }
    const aiCount = aws.services.filter(s => s.category === 'ai-ml').length;
    if (aiCount < 18) fail(`aws ai-ml category needs ≥18 services (got ${aiCount})`);
  }
}

if (errors.length) {
  console.error('\nContent validation FAILED:\n');
  for (const e of errors) console.error(' -', e);
  console.error(`\n${errors.length} error(s).`);
  process.exit(1);
}

const pitfallsCount = existsSync(pitfallsPath)
  ? (readJson('pitfalls.json') as { sections: { items: unknown[] }[] }).sections.reduce((n, s) => n + s.items.length, 0)
  : 0;
console.log(`OK — ${fileIds.length} scenarios, ${cheatsheet.categories.reduce((n, c) => n + c.entries.length, 0)} cheat entries, ${glossary.terms.length} glossary terms, ${pitfallsCount} pitfalls tips, ${awsCount} aws services.`);
