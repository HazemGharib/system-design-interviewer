import type { ComponentType, DrawingBlock, DrawingEdge } from '../types';

export interface ExpectedDesign {
  components: ComponentType[];
  edges: { from: ComponentType; to: ComponentType; label: { ar: string; en: string } }[];
  referenceLayout: { type: ComponentType; x: number; y: number }[];
}

export function edgeKey(from: ComponentType | string, to: ComponentType | string) {
  return `${from}->${to}`;
}

/** Score user drawing vs expected graph; extras (surplus blocks/edges) reduce the score. */
export function scoreDrawingAgainstExpected(
  blocks: DrawingBlock[],
  edges: DrawingEdge[],
  expected: ExpectedDesign,
): {
  matchedComponents: string[];
  missedComponents: string[];
  matchedEdges: string[];
  missedEdges: string[];
  extraComponents: number;
  extraEdges: number;
  score: number;
} {
  const expectedCompCounts = new Map<string, number>();
  for (const c of expected.components) {
    expectedCompCounts.set(c, (expectedCompCounts.get(c) || 0) + 1);
  }
  const userCompCounts = new Map<string, number>();
  for (const b of blocks) {
    userCompCounts.set(b.type, (userCompCounts.get(b.type) || 0) + 1);
  }

  const matchedComponents: string[] = [];
  const missedComponents: string[] = [];
  let extraComponents = 0;

  for (const [type, need] of expectedCompCounts) {
    const have = userCompCounts.get(type) || 0;
    const hit = Math.min(need, have);
    for (let i = 0; i < hit; i++) matchedComponents.push(type);
    for (let i = hit; i < need; i++) missedComponents.push(type);
    if (have > need) extraComponents += have - need;
  }
  for (const [type, have] of userCompCounts) {
    if (!expectedCompCounts.has(type)) extraComponents += have;
  }

  // Only block↔block edges map onto the expected component graph.
  // Edges touching containers are extras (not in the expected design).
  const userEdgeMultiset = new Map<string, number>();
  let extraEdges = 0;
  for (const e of edges) {
    const a = blocks.find(b => b.id === e.from);
    const b = blocks.find(bl => bl.id === e.to);
    if (a && b) {
      const k = edgeKey(a.type, b.type);
      userEdgeMultiset.set(k, (userEdgeMultiset.get(k) || 0) + 1);
    } else {
      extraEdges += 1;
    }
  }
  const expectedEdgeMultiset = new Map<string, number>();
  for (const e of expected.edges) {
    const k = edgeKey(e.from, e.to);
    expectedEdgeMultiset.set(k, (expectedEdgeMultiset.get(k) || 0) + 1);
  }

  const matchedEdges: string[] = [];
  const missedEdges: string[] = [];

  for (const [k, need] of expectedEdgeMultiset) {
    const have = userEdgeMultiset.get(k) || 0;
    const hit = Math.min(need, have);
    for (let i = 0; i < hit; i++) matchedEdges.push(k);
    for (let i = hit; i < need; i++) missedEdges.push(k);
    if (have > need) extraEdges += have - need;
  }
  for (const [k, have] of userEdgeMultiset) {
    if (!expectedEdgeMultiset.has(k)) extraEdges += have;
  }

  const compDenom = expected.components.length + extraComponents;
  const edgeDenom = expected.edges.length + extraEdges;
  const compScore = compDenom ? matchedComponents.length / compDenom : 0;
  const edgeScore = edgeDenom ? matchedEdges.length / edgeDenom : (extraEdges ? 0 : 1);
  const score = Math.round((compScore * 0.6 + edgeScore * 0.4) * 100) / 100;

  return {
    matchedComponents,
    missedComponents,
    matchedEdges,
    missedEdges,
    extraComponents,
    extraEdges,
    score,
  };
}
