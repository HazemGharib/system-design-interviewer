import type { Level, Scenario } from '../types';

/** Pad/trim tick arrays to match current stage item counts (new checklist items must work). */
export function normalizeTicks(
  scenario: Scenario,
  level: Level,
  rawTicks: Record<string, boolean[]> | undefined,
): Record<string, boolean[]> {
  const ticks: Record<string, boolean[]> = {};
  for (const stage of scenario.stages) {
    if (level === 'senior' && stage.level === 'staff') continue;
    const prev = rawTicks?.[stage.id] || [];
    ticks[stage.id] = stage.items.map((_, i) => !!prev[i]);
  }
  return ticks;
}
