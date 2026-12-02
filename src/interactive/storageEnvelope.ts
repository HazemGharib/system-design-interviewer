import type { Lang } from '../types';
import { STORAGE_VERSION } from './storageConstants';

/** Pure envelope repair — no scenario content imports (safe for unit tests). */
export function parseStoredGlobal(parsed: unknown): {
  version: number;
  lang: Lang;
  currentScenario: string | null;
  scenariosRaw: Record<string, unknown>;
  pitfallsKnown: Record<string, boolean>;
} {
  if (parsed == null || typeof parsed !== 'object') {
    return {
      version: STORAGE_VERSION,
      lang: 'ar',
      currentScenario: null,
      scenariosRaw: {},
      pitfallsKnown: {},
    };
  }
  const obj = parsed as Record<string, unknown>;
  const scenariosIn = obj.scenarios;
  const scenariosRaw: Record<string, unknown> = {};
  if (scenariosIn && typeof scenariosIn === 'object' && !Array.isArray(scenariosIn)) {
    for (const [id, raw] of Object.entries(scenariosIn as Record<string, unknown>)) {
      if (raw && typeof raw === 'object') scenariosRaw[id] = raw;
    }
  }
  const pitfallsKnown: Record<string, boolean> = {};
  const knownIn = obj.pitfallsKnown;
  if (knownIn && typeof knownIn === 'object' && !Array.isArray(knownIn)) {
    for (const [id, v] of Object.entries(knownIn as Record<string, unknown>)) {
      if (v === true) pitfallsKnown[id] = true;
    }
  }
  return {
    version: STORAGE_VERSION,
    lang: obj.lang === 'en' ? 'en' : 'ar',
    currentScenario: typeof obj.currentScenario === 'string' ? obj.currentScenario : null,
    scenariosRaw,
    pitfallsKnown,
  };
}
