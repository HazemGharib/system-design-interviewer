import type { Scenario } from '../types';
import type { AwsServicesJson, CheatsheetJson, GlossaryJson, PitfallsJson, ScenarioJson } from './types';
import glossaryJson from '../data/glossary.json';
import paletteJson from '../data/palette.json';
import manifestJson from '../data/scenarios/manifest.json';
/** Lazy loaders — one chunk per scenario JSON. Manifest stays eager. */
const scenarioLoaders = import.meta.glob('../data/scenarios/*.json', {
  import: 'default',
}) as Record<string, () => Promise<ScenarioJson>>;

function isScenarioFile(path: string): boolean {
  return /\/scenarios\/(?!manifest\.json)[^/]+\.json$/.test(path);
}

const loaderById = new Map<string, () => Promise<ScenarioJson>>();
for (const [path, loader] of Object.entries(scenarioLoaders)) {
  if (!isScenarioFile(path)) continue;
  const id = path.split('/').pop()!.replace(/\.json$/, '');
  loaderById.set(id, loader as () => Promise<ScenarioJson>);
}

const scenarioCache = new Map<string, ScenarioJson>();
const inflight = new Map<string, Promise<ScenarioJson | undefined>>();

export function scenarioToModel(s: ScenarioJson): Scenario {
  return {
    id: s.id,
    title: s.title,
    description: s.description,
    difficulty: s.difficulty,
    estimatedTime: s.estimatedTime,
    problemStatement: s.problemStatement,
    facts: s.facts,
    stages: s.stages,
  };
}

/** Manifest-backed list for the picker (no heavy scenario bodies). */
export type ScenarioListItem = {
  id: string;
  title: { ar: string; en: string };
  description: { ar: string; en: string };
  difficulty: { ar: string; en: string };
  estimatedTime: { ar: string; en: string };
};

export const SCENARIO_LIST: ScenarioListItem[] = (
  manifestJson.scenarios as ScenarioListItem[]
).slice();

/** Populated as scenarios are loaded. */
export const SCENARIOS: Scenario[] = [];

export function getScenarioById(id: string): Scenario | undefined {
  const cached = scenarioCache.get(id);
  return cached ? scenarioToModel(cached) : undefined;
}

export function getScenarioJson(id: string): ScenarioJson | undefined {
  return scenarioCache.get(id);
}

/** Dynamic-import one scenario JSON; subsequent calls hit memory cache. */
export async function loadScenarioJson(id: string): Promise<ScenarioJson | undefined> {
  const hit = scenarioCache.get(id);
  if (hit) return hit;
  const pending = inflight.get(id);
  if (pending) return pending;

  const loader = loaderById.get(id);
  if (!loader) return undefined;

  const promise = loader()
    .then(data => {
      scenarioCache.set(id, data);
      if (!SCENARIOS.some(s => s.id === id)) {
        SCENARIOS.push(scenarioToModel(data));
        const order = (manifestJson.scenarios as { id: string }[]).map(s => s.id);
        SCENARIOS.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      }
      inflight.delete(id);
      return data;
    })
    .catch(err => {
      inflight.delete(id);
      throw err;
    });
  inflight.set(id, promise);
  return promise;
}

export async function loadScenarioById(id: string): Promise<Scenario | undefined> {
  const json = await loadScenarioJson(id);
  return json ? scenarioToModel(json) : undefined;
}

/** All scenario ids from the eager manifest. */
export function listScenarioIds(): string[] {
  return (manifestJson.scenarios as { id: string }[]).map(s => s.id);
}

export const GLOSSARY = glossaryJson as GlossaryJson;
export const PALETTE_ITEMS = (paletteJson as {
  items: {
    type: string;
    label: { ar: string; en: string };
    color: string;
    short: string;
    category: string;
    awsService: { ar: string; en: string };
    icon: string;
  }[];
}).items;
export const MANIFEST = manifestJson;

let cheatsheetCache: CheatsheetJson | null = null;

export async function loadCheatsheet(): Promise<CheatsheetJson> {
  if (cheatsheetCache) return cheatsheetCache;
  const mod = await import('../data/cheatsheet.json');
  cheatsheetCache = mod.default as CheatsheetJson;
  return cheatsheetCache;
}

/** Sync access after loadCheatsheet(); empty stub before. */
export function getCheatsheet(): CheatsheetJson | null {
  return cheatsheetCache;
}

let pitfallsCache: PitfallsJson | null = null;

export async function loadPitfalls(): Promise<PitfallsJson> {
  if (pitfallsCache) return pitfallsCache;
  const mod = await import('../data/pitfalls.json');
  pitfallsCache = mod.default as PitfallsJson;
  return pitfallsCache;
}

export function getPitfalls(): PitfallsJson | null {
  return pitfallsCache;
}

let awsServicesCache: AwsServicesJson | null = null;

export async function loadAwsServices(): Promise<AwsServicesJson> {
  if (awsServicesCache) return awsServicesCache;
  const mod = await import('../data/aws-services.json');
  awsServicesCache = mod.default as AwsServicesJson;
  return awsServicesCache;
}

export function getAwsServices(): AwsServicesJson | null {
  return awsServicesCache;
}

export function getGlossaryTerm(id: string) {
  return GLOSSARY.terms.find(t => t.id === id);
}

export function getGlossaryByCategory() {
  return GLOSSARY.categories.map(cat => ({
    ...cat,
    terms: GLOSSARY.terms.filter(t => t.category === cat.id).sort((a, b) => a.name.en.localeCompare(b.name.en)),
  }));
}
