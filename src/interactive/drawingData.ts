import { getScenarioJson } from '../content/loadContent';
import type { ExpectedDesign } from './drawingScore';

export type { ExpectedDesign } from './drawingScore';
export { edgeKey, scoreDrawingAgainstExpected } from './drawingScore';

/** Sync lookup — scenario JSON must already be loaded into cache. */
export function getDrawingExpectation(scenarioId: string): ExpectedDesign | undefined {
  return getScenarioJson(scenarioId)?.drawing as ExpectedDesign | undefined;
}

/** @deprecated Use getDrawingExpectation; kept for DrawingBoard call sites. */
export const DRAWING_EXPECTATIONS: Record<string, ExpectedDesign> = new Proxy(
  {} as Record<string, ExpectedDesign>,
  {
    get(_t, prop: string) {
      return getDrawingExpectation(prop);
    },
  },
);

export function emptyDrawing() {
  return {
    blocks: [],
    containers: [] as import('../types').DrawingContainer[],
    edges: [],
    compared: false,
    matchedComponents: [] as string[],
    missedComponents: [] as string[],
    matchedEdges: [] as string[],
    missedEdges: [] as string[],
    score: 0,
  };
}
