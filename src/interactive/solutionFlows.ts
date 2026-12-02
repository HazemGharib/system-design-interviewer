import type { Bi, FlowStepJson, ScenarioJson, SolutionFlowJson } from '../content/types';
import type { ComponentType } from '../types';

/** Default node box when caller does not pass fitted sizes (keeps this module free of palette/vite imports). */
const DEFAULT_NODE = { w: 152, h: 68 };

export function edgeKey(from: string, to: string): string {
  return `${from}->${to}`;
}

export function parseEdgeKey(key: string): { from: string; to: string } | null {
  const idx = key.indexOf('->');
  if (idx <= 0) return null;
  return { from: key.slice(0, idx), to: key.slice(idx + 2) };
}

export function nodesFromEdgeKeys(edgeKeys: string[]): string[] {
  const set = new Set<string>();
  for (const key of edgeKeys) {
    const p = parseEdgeKey(key);
    if (p) {
      set.add(p.from);
      set.add(p.to);
    }
  }
  return [...set];
}

/** Normalize a step so nodes/packet are always usable in the UI. */
export function normalizeFlowStep(step: FlowStepJson): FlowStepJson & {
  nodes: string[];
  packet?: { from: string; to: string };
} {
  const nodes = step.nodes?.length ? step.nodes : nodesFromEdgeKeys(step.edgeKeys);
  let packet = step.packet;
  if (!packet && step.edgeKeys[0]) {
    const p = parseEdgeKey(step.edgeKeys[0]);
    if (p) packet = p;
  }
  return { ...step, nodes, packet };
}

/** When scenario has no flows, build a simple 3-step overview from drawing edges. */
export function synthesizeFlowsFromDrawing(drawing: NonNullable<ScenarioJson['drawing']>): SolutionFlowJson[] {
  const edges = drawing.edges;
  if (!edges.length) {
    return [{
      id: 'overview',
      title: { ar: 'نظرة عامة', en: 'Overview' },
      steps: [{
        id: 's1',
        caption: {
          ar: 'لا توجد وصلات في الرسم المرجعي بعد.',
          en: 'No edges in the reference drawing yet.',
        },
        edgeKeys: ['__none__'],
        nodes: drawing.referenceLayout.map(r => r.type),
      }],
    }];
  }

  const chunk = Math.max(1, Math.ceil(edges.length / 3));
  const steps: FlowStepJson[] = [];
  for (let i = 0; i < edges.length; i += chunk) {
    const slice = edges.slice(i, i + chunk);
    const keys = slice.map(e => edgeKey(e.from, e.to));
    const n = Math.floor(i / chunk) + 1;
    const labels = slice.map(e => e.label.en).filter(Boolean).join(', ');
    steps.push({
      id: `syn-${n}`,
      caption: {
        ar: `الخطوة ${n}: ${slice.map(e => e.label.ar).filter(Boolean).join('، ') || 'مسار البيانات'}`,
        en: `Step ${n}: ${labels || 'Data path'}`,
      },
      edgeKeys: keys,
      nodes: nodesFromEdgeKeys(keys),
      packet: { from: slice[0].from, to: slice[0].to },
      durationMs: 2400,
    });
  }

  return [{
    id: 'overview',
    title: { ar: 'نظرة عامة', en: 'Overview' },
    steps: steps.slice(0, 3),
  }];
}

export function flowsForScenario(scenario: ScenarioJson | undefined): SolutionFlowJson[] {
  if (!scenario?.drawing) return [];
  if (scenario.flows?.length) return scenario.flows;
  return synthesizeFlowsFromDrawing(scenario.drawing);
}

export function resolveContainerLabel(label: string | Bi, lang: 'ar' | 'en'): string {
  if (typeof label === 'string') return label;
  return label[lang] || label.en || label.ar || '';
}

export type WalkthroughBlock = {
  id: string;
  type: ComponentType;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type WalkthroughContainer = {
  id: string;
  label: string | Bi;
  x: number;
  y: number;
  w: number;
  h: number;
  memberIds: string[];
};

export type WalkthroughEdge = {
  id: string;
  key: string;
  fromType: string;
  toType: string;
  fromId: string;
  toId: string;
  label: Bi;
};

const H_GAP = 48;
const V_GAP = 36;
const PAD = 28;

export type NodeSizeFn = (type: ComponentType) => { w: number; h: number };

type RawBlock = { id: string; type: ComponentType; ox: number; oy: number; w: number; h: number };

/** Stable order within a layer from authored reference coords. */
function refOrder(a: RawBlock, b: RawBlock, orientation: 'horizontal' | 'vertical') {
  if (orientation === 'horizontal') return a.oy - b.oy || a.ox - b.ox;
  return a.ox - b.ox || a.oy - b.oy;
}

/** Drop back-edges (DFS) so topo layering stays a DAG. */
function breakCycleEdges<T extends { fromId: string; toId: string }>(edges: T[]): T[] {
  const adj = new Map<string, T[]>();
  for (const e of edges) {
    const list = adj.get(e.fromId) || [];
    list.push(e);
    adj.set(e.fromId, list);
  }
  const WHITE = 0, GRAY = 1, BLACK = 2;
  const color = new Map<string, number>();
  const keep = new Set<T>();
  const visit = (u: string) => {
    color.set(u, GRAY);
    for (const e of adj.get(u) || []) {
      const c = color.get(e.toId) ?? WHITE;
      if (c === GRAY) continue; // back-edge → skip
      keep.add(e);
      if (c === WHITE) visit(e.toId);
    }
    color.set(u, BLACK);
  };
  const nodes = new Set<string>();
  for (const e of edges) {
    nodes.add(e.fromId);
    nodes.add(e.toId);
  }
  for (const id of nodes) {
    if ((color.get(id) ?? WHITE) === WHITE) visit(id);
  }
  return edges.filter(e => keep.has(e));
}

export type Pt = { x: number; y: number };
type Box = { id?: string; x: number; y: number; w: number; h: number };

function centerOf(b: Box): Pt {
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

function inflate(b: Box, pad: number): Box {
  return { id: b.id, x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 };
}

function pointInBox(p: Pt, b: Box) {
  return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
}

/** True if the open segment a→b crosses any obstacle (endpoints may touch endpoints). */
function segmentHitsBoxes(a: Pt, b: Pt, boxes: Box[]) {
  const steps = Math.max(8, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 12));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    if (boxes.some(box => pointInBox(p, box))) return true;
  }
  return false;
}

function pathHitsBoxes(pts: Pt[], boxes: Box[]) {
  for (let i = 0; i < pts.length - 1; i++) {
    if (segmentHitsBoxes(pts[i], pts[i + 1], boxes)) return true;
  }
  return false;
}

function pathLength(pts: Pt[]) {
  let n = 0;
  for (let i = 0; i < pts.length - 1; i++) n += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
  return n;
}

/**
 * Orthogonal-ish route that skirts other nodes when a straight line would cross them.
 * Returns polyline points (world coords) from exit of `from` to entry of `to`.
 */
export function routeWalkthroughEdge(
  from: Box,
  to: Box,
  obstacles: Box[],
  edgePointFn: (box: Box, toward: Pt) => Pt,
): Pt[] {
  const ca = centerOf(from);
  const cb = centerOf(to);
  const p1 = edgePointFn(from, cb);
  const p2 = edgePointFn(to, ca);
  const others = obstacles
    .filter(b => b !== from && b !== to && b.id !== from.id && b.id !== to.id)
    .map(b => inflate(b, 10));

  if (!segmentHitsBoxes(p1, p2, others)) return [p1, p2];

  // Clear corridors outside the union of all obstacles + endpoints.
  const all = [...others, inflate(from, 10), inflate(to, 10)];
  const minX = Math.min(...all.map(b => b.x));
  const maxX = Math.max(...all.map(b => b.x + b.w));
  const minY = Math.min(...all.map(b => b.y));
  const maxY = Math.max(...all.map(b => b.y + b.h));
  const left = minX - 24;
  const right = maxX + 24;
  const top = minY - 24;
  const bottom = maxY + 24;
  const midX = (ca.x + cb.x) / 2;
  const midY = (ca.y + cb.y) / 2;

  // Exit toward corridor first so the first segment leaves the node cleanly.
  const exitToward = (box: Box, target: Pt) => edgePointFn(box, target);
  const candidates: Pt[][] = [];
  for (const x of [right, left, midX]) {
    const a = exitToward(from, { x, y: ca.y });
    const b = exitToward(to, { x, y: cb.y });
    candidates.push([a, { x, y: a.y }, { x, y: b.y }, b]);
  }
  for (const y of [top, bottom, midY]) {
    const a = exitToward(from, { x: ca.x, y });
    const b = exitToward(to, { x: cb.x, y });
    candidates.push([a, { x: a.x, y }, { x: b.x, y }, b]);
  }
  // Two-bend around far corner
  candidates.push(
    [exitToward(from, { x: right, y: ca.y }), { x: right, y: ca.y }, { x: right, y: top }, { x: cb.x, y: top }, exitToward(to, { x: cb.x, y: top })],
    [exitToward(from, { x: left, y: ca.y }), { x: left, y: ca.y }, { x: left, y: bottom }, { x: cb.x, y: bottom }, exitToward(to, { x: cb.x, y: bottom })],
  );

  let best: Pt[] | null = null;
  let bestLen = Infinity;
  for (const path of candidates) {
    if (pathHitsBoxes(path, others)) continue;
    const len = pathLength(path);
    if (len < bestLen) {
      bestLen = len;
      best = path;
    }
  }
  if (best) return best;

  // Last resort: wide outer frame (guaranteed clear of interior nodes)
  const a = exitToward(from, { x: right + 40, y: ca.y });
  const b = exitToward(to, { x: right + 40, y: cb.y });
  return [a, { x: right + 40, y: a.y }, { x: right + 40, y: b.y }, b];
}

/** Point at fraction t along a polyline. */
export function pointAlongPath(pts: Pt[], t: number): Pt {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1) return pts[0];
  const total = pathLength(pts) || 1;
  let dist = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < pts.length - 1; i++) {
    const seg = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    if (dist <= seg || i === pts.length - 2) {
      const u = seg ? dist / seg : 0;
      return {
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * u,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * u,
      };
    }
    dist -= seg;
  }
  return pts[pts.length - 1];
}

/** Topo-layer a subset of nodes; positions are local (origin ≈ PAD). */
function layoutLayersForIds(
  ids: string[],
  byId: Map<string, RawBlock>,
  allEdges: WalkthroughEdge[],
  orientation: 'horizontal' | 'vertical',
): Map<string, { x: number; y: number }> {
  const positions = new Map<string, { x: number; y: number }>();
  if (!ids.length) return positions;

  const idSet = new Set(ids);
  const layeringEdges = allEdges.filter(e => idSet.has(e.fromId) && idSet.has(e.toId) && e.fromId !== e.toId);
  const forwardEdges = breakCycleEdges(layeringEdges);

  const outgoing = new Map<string, string[]>();
  const indeg = new Map<string, number>();
  for (const id of ids) {
    outgoing.set(id, []);
    indeg.set(id, 0);
  }
  for (const e of forwardEdges) {
    outgoing.get(e.fromId)!.push(e.toId);
    indeg.set(e.toId, (indeg.get(e.toId) || 0) + 1);
  }

  const layers: string[][] = [];
  const placed = new Set<string>();
  let frontier = ids.filter(id => (indeg.get(id) || 0) === 0);
  if (!frontier.length) frontier = [ids[0]];

  while (placed.size < ids.length) {
    const layer = frontier.filter(id => !placed.has(id));
    if (!layer.length) {
      const rest = ids.filter(id => !placed.has(id));
      if (!rest.length) break;
      rest.sort((a, b) => refOrder(byId.get(a)!, byId.get(b)!, orientation));
      frontier = [rest[0]];
      continue;
    }
    layer.sort((a, b) => refOrder(byId.get(a)!, byId.get(b)!, orientation));
    layers.push(layer);
    layer.forEach(id => placed.add(id));
    const next: string[] = [];
    for (const id of layer) {
      for (const t of outgoing.get(id) || []) {
        if (placed.has(t)) continue;
        const predsLeft = forwardEdges.filter(e => e.toId === t && !placed.has(e.fromId)).length;
        if (predsLeft === 0) next.push(t);
      }
    }
    frontier = [...new Set(next)];
    if (!frontier.length) {
      const rest = ids.filter(id => !placed.has(id));
      if (rest.length) {
        rest.sort((a, b) => {
          const da = forwardEdges.filter(e => e.toId === a && !placed.has(e.fromId)).length;
          const db = forwardEdges.filter(e => e.toId === b && !placed.has(e.fromId)).length;
          if (da !== db) return da - db;
          return refOrder(byId.get(a)!, byId.get(b)!, orientation);
        });
        frontier = [rest[0]];
      }
    }
  }

  if (orientation === 'horizontal') {
    let x = 0;
    for (const layer of layers) {
      const sized = layer.map(id => byId.get(id)!);
      const layerW = Math.max(...sized.map(b => b.w));
      const totalH = sized.reduce((s, b) => s + b.h, 0) + V_GAP * Math.max(0, sized.length - 1);
      let y = 0;
      for (const b of sized) {
        positions.set(b.id, { x, y });
        y += b.h + V_GAP;
      }
      if (totalH < 200) {
        const offset = (200 - totalH) / 2;
        for (const b of sized) {
          const p = positions.get(b.id)!;
          positions.set(b.id, { x: p.x, y: p.y + offset });
        }
      }
      x += layerW + H_GAP;
    }
  } else {
    let y = 0;
    for (const layer of layers) {
      const sized = layer.map(id => byId.get(id)!);
      const layerH = Math.max(...sized.map(b => b.h));
      const totalW = sized.reduce((s, b) => s + b.w, 0) + H_GAP * Math.max(0, sized.length - 1);
      let x = 0;
      if (totalW < 280) x = (280 - totalW) / 2;
      for (const b of sized) {
        positions.set(b.id, { x, y });
        x += b.w + H_GAP;
      }
      y += layerH + V_GAP;
    }
  }
  return positions;
}

function boundsOf(
  ids: string[],
  positions: Map<string, { x: number; y: number }>,
  byId: Map<string, RawBlock>,
) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const id of ids) {
    const p = positions.get(id);
    const b = byId.get(id);
    if (!p || !b) continue;
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x + b.w);
    maxY = Math.max(maxY, p.y + b.h);
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  return { minX, minY, maxX, maxY };
}

/** Layered left-to-right (wide) or top-to-bottom (narrow) layout using caller-provided node sizes. */
export function layoutToWalkthroughGraph(
  drawing: NonNullable<ScenarioJson['drawing']>,
  orientation: 'horizontal' | 'vertical' = 'horizontal',
  sizeOf: NodeSizeFn = () => DEFAULT_NODE,
) {
  const typeCount = new Map<string, number>();
  const rawBlocks = drawing.referenceLayout.map(r => {
    const n = typeCount.get(r.type) || 0;
    typeCount.set(r.type, n + 1);
    const fit = sizeOf(r.type as ComponentType);
    return {
      id: n === 0 ? r.type : `${r.type}#${n}`,
      type: r.type as ComponentType,
      ox: r.x,
      oy: r.y,
      w: fit.w,
      h: fit.h,
    };
  });

  const byType = new Map<string, typeof rawBlocks>();
  for (const b of rawBlocks) {
    const list = byType.get(b.type) || [];
    list.push(b);
    byType.set(b.type, list);
  }

  const pick = (type: string, used: Map<string, number>) => {
    const list = byType.get(type) || [];
    if (!list.length) return null;
    const idx = used.get(type) || 0;
    used.set(type, idx + 1);
    return list[Math.min(idx, list.length - 1)];
  };

  const usedFrom = new Map<string, number>();
  const usedTo = new Map<string, number>();
  const edges: WalkthroughEdge[] = drawing.edges.map((e, i) => {
    const from = pick(e.from, usedFrom);
    const to = pick(e.to, usedTo);
    return {
      id: `ref-e-${i}`,
      key: edgeKey(e.from, e.to),
      fromType: e.from,
      toType: e.to,
      fromId: from?.id || e.from,
      toId: to?.id || e.to,
      label: e.label,
    };
  });

  const byId = new Map(rawBlocks.map(b => [b.id, b]));
  const authoredContainers = drawing.containers || [];

  // Membership from authored reference coords (tighter container wins if overlap).
  const membership = new Map<string, string>();
  const byArea = [...authoredContainers].sort((a, b) => a.w * a.h - b.w * b.h);
  for (const c of byArea) {
    for (const b of rawBlocks) {
      if (membership.has(b.id)) continue;
      const cx = b.ox + b.w / 2;
      const cy = b.oy + b.h / 2;
      if (cx >= c.x && cx <= c.x + c.w && cy >= c.y && cy <= c.y + c.h) {
        membership.set(b.id, c.id);
      }
    }
  }

  const populatedGroups = authoredContainers
    .map(c => ({
      c,
      ids: rawBlocks.filter(b => membership.get(b.id) === c.id).map(b => b.id),
    }))
    .filter(g => g.ids.length > 0)
    .sort((a, b) => a.c.y - b.c.y || a.c.x - b.c.x);

  const unassignedIds = rawBlocks.filter(b => !membership.has(b.id)).map(b => b.id);
  const useGroupedLayout = populatedGroups.length >= 2;

  const positions = new Map<string, { x: number; y: number }>();
  const REGION_GAP = orientation === 'vertical' ? 96 : 72;
  const TITLE_PAD = 48; // room above nodes for container title

  if (useGroupedLayout) {
    // Layout each container as its own subgraph, then stack regions so boxes never overlap.
    let cursorY = PAD;
    let maxGroupRight = PAD;
    for (const g of populatedGroups) {
      const local = layoutLayersForIds(g.ids, byId, edges, orientation);
      const b = boundsOf(g.ids, local, byId);
      const ox = PAD - b.minX;
      const oy = cursorY + TITLE_PAD - b.minY;
      for (const id of g.ids) {
        const p = local.get(id)!;
        positions.set(id, { x: p.x + ox, y: p.y + oy });
      }
      const placed = boundsOf(g.ids, positions, byId);
      maxGroupRight = Math.max(maxGroupRight, placed.maxX);
      cursorY = placed.maxY + REGION_GAP;
    }
    if (unassignedIds.length) {
      const local = layoutLayersForIds(unassignedIds, byId, edges, orientation);
      const b = boundsOf(unassignedIds, local, byId);
      const ox = maxGroupRight + REGION_GAP - b.minX;
      const oy = PAD + TITLE_PAD - b.minY;
      for (const id of unassignedIds) {
        const p = local.get(id)!;
        positions.set(id, { x: p.x + ox, y: p.y + oy });
      }
    }
  } else {
    const ids = rawBlocks.map(b => b.id);
    const local = layoutLayersForIds(ids, byId, edges, orientation);
    // Preserve prior single-graph feel: nudge into PAD and optional vertical center for short columns.
    if (orientation === 'horizontal') {
      const cols = new Map<number, string[]>();
      for (const id of ids) {
        const p = local.get(id)!;
        const key = Math.round(p.x);
        const list = cols.get(key) || [];
        list.push(id);
        cols.set(key, list);
      }
      for (const [, colIds] of cols) {
        const totalH = colIds.reduce((s, id) => s + byId.get(id)!.h, 0) + V_GAP * Math.max(0, colIds.length - 1);
        const offset = totalH < 280 ? (280 - totalH) / 2 : 0;
        for (const id of colIds) {
          const p = local.get(id)!;
          positions.set(id, { x: p.x + PAD, y: p.y + PAD + offset });
        }
      }
    } else {
      for (const id of ids) {
        const p = local.get(id)!;
        positions.set(id, { x: p.x + PAD, y: p.y + PAD });
      }
    }
  }

  const blocks: WalkthroughBlock[] = rawBlocks.map(b => {
    const p = positions.get(b.id) || { x: b.ox, y: b.oy };
    return { id: b.id, type: b.type, x: p.x, y: p.y, w: b.w, h: b.h };
  });

  // Containers: membership from authored coords, then re-wrap fitted positions (non-overlapping when grouped).
  const containers: WalkthroughContainer[] = authoredContainers.map(c => {
    const memberIds = rawBlocks.filter(b => membership.get(b.id) === c.id).map(b => b.id);
    if (!memberIds.length) {
      return { id: c.id, label: c.label, x: c.x, y: c.y, w: c.w, h: c.h, memberIds };
    }
    const placedMembers = blocks.filter(b => memberIds.includes(b.id));
    const minX = Math.min(...placedMembers.map(b => b.x)) - 28;
    const minY = Math.min(...placedMembers.map(b => b.y)) - TITLE_PAD;
    const maxX = Math.max(...placedMembers.map(b => b.x + b.w)) + 28;
    const maxY = Math.max(...placedMembers.map(b => b.y + b.h)) + 24;
    return {
      id: c.id,
      label: c.label,
      x: minX,
      y: minY,
      w: Math.max(120, maxX - minX),
      h: Math.max(80, maxY - minY),
      memberIds,
    };
  });

  return { blocks, edges, containers };
}
