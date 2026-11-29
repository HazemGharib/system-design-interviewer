import { z } from 'zod';
import type { Lang } from '../types';
import { STORAGE_VERSION } from './storageConstants';

const GlobalStateSchema = z.object({
  version: z.number().optional(),
  lang: z.enum(['ar', 'en']).optional(),
  currentScenario: z.string().nullable().optional(),
  scenarios: z.record(z.string(), z.unknown()).optional(),
}).passthrough();

/** Pure envelope repair — no scenario content imports (safe for unit tests). */
export function parseStoredGlobal(parsed: unknown): {
  version: number;
  lang: Lang;
  currentScenario: string | null;
  scenariosRaw: Record<string, unknown>;
} {
  if (parsed == null || typeof parsed !== 'object') {
    return { version: STORAGE_VERSION, lang: 'ar', currentScenario: null, scenariosRaw: {} };
  }
  const result = GlobalStateSchema.safeParse(parsed);
  const obj = (result.success ? result.data : parsed) as Record<string, unknown>;
  const scenariosIn = obj.scenarios;
  const scenariosRaw: Record<string, unknown> = {};
  if (scenariosIn && typeof scenariosIn === 'object' && !Array.isArray(scenariosIn)) {
    for (const [id, raw] of Object.entries(scenariosIn as Record<string, unknown>)) {
      if (raw && typeof raw === 'object') scenariosRaw[id] = raw;
    }
  }
  return {
    version: STORAGE_VERSION,
    lang: obj.lang === 'en' ? 'en' : 'ar',
    currentScenario: typeof obj.currentScenario === 'string' ? obj.currentScenario : null,
    scenariosRaw,
  };
}
