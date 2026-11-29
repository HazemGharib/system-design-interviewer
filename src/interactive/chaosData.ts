import type { ChaosIncident } from '../types';
import { getScenarioJson } from '../content/loadContent';

export function getChaosIncidents(scenarioId: string): ChaosIncident[] {
  return getScenarioJson(scenarioId)?.chaos || [];
}

/** @deprecated Use getChaosIncidents after loadScenarioJson. */
export const CHAOS_INCIDENTS: Record<string, ChaosIncident[]> = new Proxy(
  {} as Record<string, ChaosIncident[]>,
  {
    get(_t, prop: string) {
      return getChaosIncidents(prop);
    },
  },
);

export function emptyChaos(enabled = false) {
  return {
    enabled,
    activeIncidentId: null as string | null,
    deadline: null as number | null,
    responses: {} as Record<string, { incidentId: string; answer: string; ticks: boolean[]; revealed: boolean; timedOut: boolean }>,
    triggered: [] as string[],
  };
}
