import type { GlobalState, Level, SavedScenarioState, Scenario } from '../types';
import { getScenarioById } from '../content/loadContent';
import { emptyDrawing } from './drawingData';
import { emptyCapacity } from './capacityData';
import { emptyChaos } from './chaosData';
import { emptyTradeoffs } from './tradeoffData';
import { STORAGE_KEY, STORAGE_VERSION, TOTAL_SECONDS } from './storageConstants';
import { parseStoredGlobal } from './storageEnvelope';
import { normalizeTicks } from './ticksNormalize';

export { STORAGE_KEY, STORAGE_VERSION, TOTAL_SECONDS } from './storageConstants';
export { normalizeTicks } from './ticksNormalize';
export { parseStoredGlobal } from './storageEnvelope';

export function getDefaultScenarioState(scenario: Scenario, level: Level, chaosEnabled = false): SavedScenarioState {
  const ticks: Record<string, boolean[]> = {};
  const expanded: Record<string, Record<number, boolean>> = {};
  for (const stage of scenario.stages) {
    if (level === 'senior' && stage.level === 'staff') continue;
    ticks[stage.id] = stage.items.map(() => false);
    expanded[stage.id] = {};
  }
  return {
    answers: {},
    ticks,
    revealed: {},
    expanded,
    view: scenario.stages.filter(s => level === 'staff' || s.level === 'senior')[0]?.id || '',
    remaining: TOTAL_SECONDS,
    running: false,
    deadline: null,
    level,
    drawing: emptyDrawing(),
    capacity: emptyCapacity(scenario.id),
    chaos: emptyChaos(chaosEnabled),
    tradeoffs: emptyTradeoffs(scenario.id),
    history: [],
  };
}

export function normalizeScenarioState(
  scenario: Scenario,
  raw: Partial<SavedScenarioState> | undefined,
  level: Level = 'senior',
): SavedScenarioState {
  const resolvedLevel = raw?.level || level;
  const base = getDefaultScenarioState(scenario, resolvedLevel, raw?.chaos?.enabled);
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    ticks: normalizeTicks(scenario, resolvedLevel, raw.ticks ?? base.ticks),
    drawing: {
      ...base.drawing,
      ...(raw.drawing || {}),
      blocks: raw.drawing?.blocks || base.drawing.blocks,
      containers: raw.drawing?.containers || base.drawing.containers || [],
      edges: raw.drawing?.edges || base.drawing.edges,
    },
    capacity: {
      ...base.capacity,
      ...(raw.capacity || {}),
      variables: {
        ...base.capacity.variables,
        ...(raw.capacity?.helpers || {}),
        ...(raw.capacity?.variables || {}),
      },
      values: { ...base.capacity.values, ...(raw.capacity?.values || {}) },
      results: raw.capacity?.results || {},
      checked: !!raw.capacity?.checked,
      autoChecked: !!raw.capacity?.autoChecked,
      autoResults: raw.capacity?.autoResults || {},
    },
    chaos: { ...base.chaos, ...(raw.chaos || {}), responses: raw.chaos?.responses || {}, triggered: raw.chaos?.triggered || [] },
    tradeoffs: { answers: { ...base.tradeoffs.answers, ...(raw.tradeoffs?.answers || {}) } },
    history: raw.history || [],
  };
}

export const emptyGlobal = (): GlobalState => ({
  version: STORAGE_VERSION,
  lang: 'ar',
  currentScenario: null,
  scenarios: {},
  pitfallsKnown: {},
  awsKnown: {},
});

/** Migrate/repair older or corrupt localStorage shapes into STORAGE_VERSION. */
export function migrateGlobalState(parsed: unknown): GlobalState {
  const envelope = parseStoredGlobal(parsed);
  const scenarios: Record<string, SavedScenarioState> = {};
  for (const [id, raw] of Object.entries(envelope.scenariosRaw)) {
    const sc = getScenarioById(id);
    if (sc) {
      scenarios[id] = normalizeScenarioState(sc, raw as Partial<SavedScenarioState>);
    } else {
      scenarios[id] = raw as SavedScenarioState;
    }
  }
  return {
    version: envelope.version,
    lang: envelope.lang,
    currentScenario: envelope.currentScenario,
    scenarios,
    pitfallsKnown: envelope.pitfallsKnown,
    awsKnown: envelope.awsKnown,
  };
}

export function readGlobalState(): GlobalState {
  try {
    if (typeof localStorage === 'undefined') return emptyGlobal();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyGlobal();
    return migrateGlobalState(JSON.parse(raw));
  } catch {
    return emptyGlobal();
  }
}

export function saveGlobalState(state: GlobalState) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, version: STORAGE_VERSION }));
    }
  } catch { /* ignore */ }
}
