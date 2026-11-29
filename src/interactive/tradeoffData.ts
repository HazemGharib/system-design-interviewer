import type { TradeoffCard } from '../types';
import { getScenarioJson } from '../content/loadContent';

export function getTradeoffCards(scenarioId: string): TradeoffCard[] {
  return getScenarioJson(scenarioId)?.tradeoffs || [];
}

/** @deprecated Use getTradeoffCards after loadScenarioJson. */
export const TRADEOFF_CARDS: Record<string, TradeoffCard[]> = new Proxy(
  {} as Record<string, TradeoffCard[]>,
  {
    get(_t, prop: string) {
      return getTradeoffCards(prop);
    },
  },
);

export function emptyTradeoffs(scenarioId: string) {
  const cards = getTradeoffCards(scenarioId);
  const answers: Record<string, { choice: 'A' | 'B' | null; justification: string; revealed: boolean; scored: boolean }> = {};
  for (const c of cards) {
    answers[c.id] = { choice: null, justification: '', revealed: false, scored: false };
  }
  return { answers };
}
