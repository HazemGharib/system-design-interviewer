/**
 * Multi-edge routing: distinct face ports + lane offsets so no two edges
 * share collinear path segments. Screen gap target ≥ EDGE_MIN_SCREEN_GAP.
 */
import type { WalkthroughEdge } from '../../interactive/solutionFlows';
import { LAYOUT_GAP, type IsoEdge, type IsoNode } from './isoLayout';
import { buildScreenEdgePath } from './isoEdges';
import { NODE_H } from './project';

/** Grid-unit lane spacing ≈ 16px+ screen (iso scale ~15.65 px/gu). */
export const EDGE_LANE_GAP_GU = 1.05;
/** Port spacing along a block face. */
export const EDGE_PORT_GAP_GU = 0.85;
/** Minimum clear gap between distinct edge strokes in screen px. */
export const EDGE_MIN_SCREEN_GAP = 10;
/** Length of near-parallel proximity that counts as overlap (screen px). */
export const EDGE_OVERLAP_MIN_LEN = 18;
/** Ignore samples this close to either endpoint (ports legitimately converge). */
export const EDGE_ENDPOINT_IGNORE_PX = 28;

type Pt = { x: number; y: number };
type Face = 'e' | 'w' | 'n' | 's';

function faceOf(dx: number, dy: number): Face {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'e' : 'w';
  return dy >= 0 ? 's' : 'n';
}

function portOnFace(node: IsoNode, face: Face, offset: number): Pt {
  const cx = node.gx + node.w / 2;
  const cy = node.gy + node.d / 2;
  switch (face) {
    case 'e':
      return { x: node.gx + node.w, y: cy + offset };
    case 'w':
      return { x: node.gx, y: cy + offset };
    case 's':
      return { x: cx + offset, y: node.gy + node.d };
    case 'n':
      return { x: cx + offset, y: node.gy };
  }
}

function segmentHitsFootprint(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  o: IsoNode,
  inflate: number,
): boolean {
  const left = o.gx - inflate;
  const right = o.gx + o.w + inflate;
  const top = o.gy - inflate;
  const bottom = o.gy + o.d + inflate;
  const midX = (x0 + x1) / 2;
  const midY = (y0 + y1) / 2;
  if (Math.abs(x0 - x1) < 1e-6) {
    if (x0 < left || x0 > right) return false;
    const lo = Math.min(y0, y1);
    const hi = Math.max(y0, y1);
    return hi > top && lo < bottom && midY > top && midY < bottom;
  }
  if (Math.abs(y0 - y1) < 1e-6) {
    if (y0 < top || y0 > bottom) return false;
    const lo = Math.min(x0, x1);
    const hi = Math.max(x0, x1);
    return hi > left && lo < right && midX > left && midX < right;
  }
  return midX > left && midX < right && midY > top && midY < bottom;
}

function crossesNodes(path: Pt[], from: IsoNode, to: IsoNode, obstacles: IsoNode[]) {
  const others = obstacles.filter(n => n.id !== from.id && n.id !== to.id);
  for (let i = 0; i < path.length - 1; i++) {
    const p0 = path[i];
    const p1 = path[i + 1];
    for (const o of others) {
      if (segmentHitsFootprint(p0.x, p0.y, p1.x, p1.y, o, 0.35)) return true;
    }
  }
  return false;
}

function pathLen(path: Pt[]) {
  let len = 0;
  for (let i = 1; i < path.length; i++) {
    len += Math.abs(path[i].x - path[i - 1].x) + Math.abs(path[i].y - path[i - 1].y);
  }
  return len;
}

/** Initial Manhattan route between two nodes (centers), avoiding footprints. */
export function routeAroundFootprints(
  from: IsoNode,
  to: IsoNode,
  obstacles: IsoNode[],
  vertical: boolean,
): Pt[] {
  const ax = from.gx + from.w / 2;
  const ay = from.gy + from.d / 2;
  const bx = to.gx + to.w / 2;
  const by = to.gy + to.d / 2;
  const others = obstacles.filter(n => n.id !== from.id && n.id !== to.id);

  const hv = [
    { x: ax, y: ay },
    { x: bx, y: ay },
    { x: bx, y: by },
  ];
  const vh = [
    { x: ax, y: ay },
    { x: ax, y: by },
    { x: bx, y: by },
  ];
  const direct =
    Math.abs(ax - bx) < 0.05 || Math.abs(ay - by) < 0.05
      ? [
          { x: ax, y: ay },
          { x: bx, y: by },
        ]
      : null;

  const pad = LAYOUT_GAP;
  const minY = Math.min(...others.map(o => o.gy), from.gy, to.gy) - pad;
  const maxY = Math.max(...others.map(o => o.gy + o.d), from.gy + from.d, to.gy + to.d) + pad;
  const minX = Math.min(...others.map(o => o.gx), from.gx, to.gx) - pad;
  const maxX = Math.max(...others.map(o => o.gx + o.w), from.gx + from.w, to.gx + to.w) + pad;

  const candidates: Pt[][] = [];
  if (direct) candidates.push(direct);
  if (vertical) candidates.push(vh, hv);
  else candidates.push(hv, vh);
  candidates.push(
    [
      { x: ax, y: ay },
      { x: ax, y: minY },
      { x: bx, y: minY },
      { x: bx, y: by },
    ],
    [
      { x: ax, y: ay },
      { x: ax, y: maxY },
      { x: bx, y: maxY },
      { x: bx, y: by },
    ],
    [
      { x: ax, y: ay },
      { x: minX, y: ay },
      { x: minX, y: by },
      { x: bx, y: by },
    ],
    [
      { x: ax, y: ay },
      { x: maxX, y: ay },
      { x: maxX, y: by },
      { x: bx, y: by },
    ],
  );

  let best = candidates[0];
  let bestScore = Infinity;
  for (const c of candidates) {
    const hit = crossesNodes(c, from, to, obstacles) ? 1000 : 0;
    const score = hit + pathLen(c) + (c.length - 2) * 0.5;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best.map(p => ({ ...p }));
}

function rangesOverlap(a0: number, a1: number, b0: number, b1: number, pad = 0.05) {
  return Math.min(a1, b1) - Math.max(a0, b0) > pad;
}

type HSeg = { edge: number; yi: number; y: number; x0: number; x1: number };
type VSeg = { edge: number; xi: number; x: number; y0: number; y1: number };

function extractSegs(paths: Pt[][]) {
  const hs: HSeg[] = [];
  const vs: VSeg[] = [];
  paths.forEach((path, edge) => {
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      if (Math.abs(a.y - b.y) < 1e-6 && Math.abs(a.x - b.x) > 0.05) {
        hs.push({
          edge,
          yi: i,
          y: a.y,
          x0: Math.min(a.x, b.x),
          x1: Math.max(a.x, b.x),
        });
      } else if (Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) > 0.05) {
        vs.push({
          edge,
          xi: i,
          x: a.x,
          y0: Math.min(a.y, b.y),
          y1: Math.max(a.y, b.y),
        });
      }
    }
  });
  return { hs, vs };
}

/**
 * Push collinear / near-collinear segments onto distinct lanes.
 * Mutates `paths` in place.
 */
function separateLanes(paths: Pt[][]) {
  const gap = EDGE_LANE_GAP_GU;
  for (let pass = 0; pass < 12; pass++) {
    let moved = false;
    const { hs } = extractSegs(paths);

    // Horizontal clusters: same-ish y, overlapping x, different edges
    for (let i = 0; i < hs.length; i++) {
      for (let j = i + 1; j < hs.length; j++) {
        const a = hs[i];
        const b = hs[j];
        if (a.edge === b.edge) continue;
        if (!rangesOverlap(a.x0, a.x1, b.x0, b.x1, 0.2)) continue;
        if (Math.abs(a.y - b.y) >= gap - 0.01) continue;
        // Push the later edge's segment (and connected collinear run) by +gap
        const dy = gap - Math.abs(a.y - b.y) + 0.01;
        const sign = a.edge < b.edge ? 1 : -1;
        const target = b.edge > a.edge ? b : a;
        const path = paths[target.edge];
        const yBefore = path[target.yi].y;
        // Shift this horizontal segment's both endpoints
        path[target.yi].y += sign * dy;
        path[target.yi + 1].y += sign * dy;
        // Keep adjacent collinear stubs glued if they shared the old y
        for (let k = 0; k < path.length; k++) {
          if (k === target.yi || k === target.yi + 1) continue;
          if (Math.abs(path[k].y - yBefore) < 1e-6) {
            // only pull waypoints that are part of the same elbow chain near the segment
            const near =
              Math.abs(k - target.yi) <= 1 || Math.abs(k - (target.yi + 1)) <= 1;
            if (near) path[k].y += sign * dy;
          }
        }
        moved = true;
      }
    }

    const { vs: vs2 } = extractSegs(paths);
    for (let i = 0; i < vs2.length; i++) {
      for (let j = i + 1; j < vs2.length; j++) {
        const a = vs2[i];
        const b = vs2[j];
        if (a.edge === b.edge) continue;
        if (!rangesOverlap(a.y0, a.y1, b.y0, b.y1, 0.2)) continue;
        if (Math.abs(a.x - b.x) >= gap - 0.01) continue;
        const dx = gap - Math.abs(a.x - b.x) + 0.01;
        const sign = a.edge < b.edge ? 1 : -1;
        const target = b.edge > a.edge ? b : a;
        const path = paths[target.edge];
        const xBefore = path[target.xi].x;
        path[target.xi].x += sign * dx;
        path[target.xi + 1].x += sign * dx;
        for (let k = 0; k < path.length; k++) {
          if (k === target.xi || k === target.xi + 1) continue;
          if (Math.abs(path[k].x - xBefore) < 1e-6) {
            const near =
              Math.abs(k - target.xi) <= 1 || Math.abs(k - (target.xi + 1)) <= 1;
            if (near) path[k].x += sign * dx;
          }
        }
        moved = true;
      }
    }
    if (!moved) break;
  }
}

/**
 * Assign distinct face ports and rebuild start/end of each path.
 */
function applyPorts(
  nodes: IsoNode[],
  nodeMap: Map<string, IsoNode>,
  edges: WalkthroughEdge[],
  paths: Pt[][],
) {
  type Attach = { edge: number; end: 'from' | 'to'; face: Face; sortKey: number };
  const byNodeFace = new Map<string, Attach[]>();

  edges.forEach((e, ei) => {
    const path = paths[ei];
    if (path.length < 2) return;
    const from = nodeMap.get(e.fromId)!;
    const to = nodeMap.get(e.toId)!;
    const outFace = faceOf(path[1].x - path[0].x, path[1].y - path[0].y);
    const inFace = faceOf(path[path.length - 1].x - path[path.length - 2].x, path[path.length - 1].y - path[path.length - 2].y);
    const outKey = outFace === 'e' || outFace === 'w' ? to.gy + to.d / 2 : to.gx + to.w / 2;
    const inKey = inFace === 'e' || inFace === 'w' ? from.gy + from.d / 2 : from.gx + from.w / 2;

    const push = (nodeId: string, att: Attach) => {
      const k = `${nodeId}|${att.face}`;
      const list = byNodeFace.get(k) || [];
      list.push(att);
      byNodeFace.set(k, list);
    };
    push(from.id, { edge: ei, end: 'from', face: outFace, sortKey: outKey });
    push(to.id, { edge: ei, end: 'to', face: inFace, sortKey: inKey });
  });

  const portOf = new Map<string, number>(); // `${edge}|from|to` → offset
  for (const [, list] of byNodeFace) {
    list.sort((a, b) => a.sortKey - b.sortKey || a.edge - b.edge);
    const n = list.length;
    list.forEach((att, i) => {
      const offset = (i - (n - 1) / 2) * EDGE_PORT_GAP_GU;
      portOf.set(`${att.edge}|${att.end}`, offset);
    });
  }

  edges.forEach((e, ei) => {
    const path = paths[ei];
    if (path.length < 2) return;
    const from = nodeMap.get(e.fromId)!;
    const to = nodeMap.get(e.toId)!;
    const outFace = faceOf(path[1].x - path[0].x, path[1].y - path[0].y);
    const inDx = path[path.length - 1].x - path[path.length - 2].x;
    const inDy = path[path.length - 1].y - path[path.length - 2].y;
    const inFace = faceOf(inDx, inDy);
    const outOff = portOf.get(`${ei}|from`) ?? 0;
    const inOff = portOf.get(`${ei}|to`) ?? 0;
    const start = portOnFace(from, outFace, outOff);
    const end = portOnFace(to, inFace, inOff);
    path[0] = start;
    path[path.length - 1] = end;
    // Pull the first interior waypoint onto the port's free axis so the exit is orthogonal
    if (path.length >= 3) {
      if (outFace === 'e' || outFace === 'w') path[1].y = start.y;
      else path[1].x = start.x;
      if (inFace === 'e' || inFace === 'w') path[path.length - 2].y = end.y;
      else path[path.length - 2].x = end.x;
    }
  });

  void nodes;
}

/**
 * Build fully separated iso edges for a placed node set.
 */
export function buildSeparatedIsoEdges(
  nodes: IsoNode[],
  edges: WalkthroughEdge[],
  vertical: boolean,
): IsoEdge[] {
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  const paths = edges.map(e => {
    const a = nodeMap.get(e.fromId);
    const b = nodeMap.get(e.toId);
    if (!a || !b) return [] as Pt[];
    return routeAroundFootprints(a, b, nodes, vertical);
  });

  // Prefer unique bend depths for edges leaving the same node in the same direction
  fanOutSharedCorridors(edges, nodeMap, paths, vertical);
  applyPorts(nodes, nodeMap, edges, paths);
  separateLanes(paths);
  // One more port snap after lane shifts so ends stay on faces
  applyPorts(nodes, nodeMap, edges, paths);
  separateLanes(paths);

  const isoEdges: IsoEdge[] = edges.map((e, i) => ({
    ...e,
    gridPath: paths[i].length >= 2 ? paths[i] : [],
  }));

  // Final pass: bow mid-path in screen space so parallel runs clear ≥ EDGE_MIN_SCREEN_GAP
  // while endpoints stay glued to face ports.
  const screenPaths = isoEdges.map(e => {
    const a = nodeMap.get(e.fromId);
    const b = nodeMap.get(e.toId);
    if (!a || !b || e.gridPath.length < 2) return [] as { x: number; y: number }[];
    return buildScreenEdgePath(a, b, e.gridPath, NODE_H * 0.5);
  });
  separateScreenPaths(screenPaths);
  return isoEdges.map((e, i) => ({
    ...e,
    screenPath: screenPaths[i].length >= 2 ? screenPaths[i] : undefined,
  }));
}

/**
 * Bow overlapping mid-segments apart in screen space. Endpoints stay fixed;
 * interior points (t∈(0.12,0.88)) take the full offset.
 */
function separateScreenPaths(paths: { x: number; y: number }[][]) {
  // Densify once up front so bows have control points
  for (let i = 0; i < paths.length; i++) {
    if (paths[i].length >= 2 && paths[i].length < 6) {
      paths[i] = densifyPath(paths[i], 6);
    }
  }
  const gap = EDGE_MIN_SCREEN_GAP + 3;
  for (let pass = 0; pass < 36; pass++) {
    let moved = false;
    const boost = 2 + pass * 0.35;
    for (let i = 0; i < paths.length; i++) {
      for (let j = i + 1; j < paths.length; j++) {
        const A = paths[i];
        const B = paths[j];
        if (A.length < 2 || B.length < 2) continue;
        // Only separate near-parallel runs (not single-point crossings).
        const prox = parallelProximityRun(A, B, gap);
        if (prox < 12) continue;
        const sa = midSamples(A, 5);
        const sb = midSamples(B, 5);
        if (!sa.length || !sb.length) continue;

        let sumDx = 0;
        let sumDy = 0;
        let hitN = 0;
        let minDist = Infinity;
        for (const pa of sa) {
          for (const pb of sb) {
            const d = Math.hypot(pa.x - pb.x, pa.y - pb.y);
            if (d < gap) {
              hitN++;
              minDist = Math.min(minDist, d);
              const ux = pb.x - pa.x;
              const uy = pb.y - pa.y;
              const len = Math.hypot(ux, uy) || 1;
              sumDx += ux / len;
              sumDy += uy / len;
            }
          }
        }
        if (hitN < 2 || minDist >= gap) continue;

        let ox = sumDx / hitN;
        let oy = sumDy / hitN;
        const olen = Math.hypot(ox, oy);
        if (olen < 0.2) {
          // Alternate perpendicular by pair index so stacks fan both ways
          const chordX = B[B.length - 1].x - B[0].x;
          const chordY = B[B.length - 1].y - B[0].y;
          const cl = Math.hypot(chordX, chordY) || 1;
          const side = (i + j) % 2 === 0 ? 1 : -1;
          ox = (-chordY / cl) * side;
          oy = (chordX / cl) * side;
        } else {
          ox /= olen;
          oy /= olen;
        }
        const push = (gap - minDist) / 2 + boost;
        bowOffset(A, -ox * push, -oy * push);
        bowOffset(B, ox * push, oy * push);
        moved = true;
      }
    }
    if (!moved) break;
  }
}

function densifyPath(pts: { x: number; y: number }[], minPts: number): { x: number; y: number }[] {
  let cur = pts.map(p => ({ ...p }));
  while (cur.length < minPts) {
    const next: { x: number; y: number }[] = [];
    for (let i = 0; i < cur.length - 1; i++) {
      const a = cur[i];
      const b = cur[i + 1];
      next.push(a);
      next.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}

function bowOffset(pts: { x: number; y: number }[], ox: number, oy: number) {
  if (pts.length < 2) return;
  const n = pts.length - 1;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const w = t <= 0.12 || t >= 0.88 ? 0 : 1;
    pts[i].x += ox * w;
    pts[i].y += oy * w;
  }
}

/**
 * When several edges leave A toward the +x (or +y) half-plane along the same
 * first corridor, give each a unique bend so they don't stack.
 */
function fanOutSharedCorridors(
  edges: WalkthroughEdge[],
  nodeMap: Map<string, IsoNode>,
  paths: Pt[][],
  vertical: boolean,
) {
  // Group by fromId
  const byFrom = new Map<string, number[]>();
  edges.forEach((e, i) => {
    const list = byFrom.get(e.fromId) || [];
    list.push(i);
    byFrom.set(e.fromId, list);
  });

  for (const [, idxs] of byFrom) {
    if (idxs.length < 2) continue;
    // Sort by target position on cross axis
    idxs.sort((ia, ib) => {
      const ta = nodeMap.get(edges[ia].toId)!;
      const tb = nodeMap.get(edges[ib].toId)!;
      return vertical
        ? ta.gx + ta.w / 2 - (tb.gx + tb.w / 2)
        : ta.gy + ta.d / 2 - (tb.gy + tb.d / 2);
    });
    const n = idxs.length;
    idxs.forEach((ei, rank) => {
      const lane = (rank - (n - 1) / 2) * EDGE_LANE_GAP_GU;
      const path = paths[ei];
      const from = nodeMap.get(edges[ei].fromId)!;
      const to = nodeMap.get(edges[ei].toId)!;
      if (path.length < 2) return;

      // Rebuild as a gated HV/VH with lane offset on the first corridor
      const ax = from.gx + from.w / 2;
      const ay = from.gy + from.d / 2;
      const bx = to.gx + to.w / 2;
      const by = to.gy + to.d / 2;

      if (!vertical) {
        // Horizontal primary: first go to y = ay + lane, then to bx, then by
        const yLane = ay + lane;
        const next: Pt[] = [
          { x: ax, y: ay },
          { x: ax, y: yLane },
          { x: bx, y: yLane },
          { x: bx, y: by },
        ];
        // Collapse near-duplicates
        paths[ei] = dedupePath(next);
      } else {
        const xLane = ax + lane;
        const next: Pt[] = [
          { x: ax, y: ay },
          { x: xLane, y: ay },
          { x: xLane, y: by },
          { x: bx, y: by },
        ];
        paths[ei] = dedupePath(next);
      }

      // If the fanned path crosses a foreign footprint, fall back to detour around maxY/minY
      if (crossesNodes(paths[ei], from, to, [...nodeMap.values()])) {
        const pad = LAYOUT_GAP + Math.abs(lane);
        const detourY = lane >= 0
          ? Math.max(from.gy + from.d, to.gy + to.d) + pad
          : Math.min(from.gy, to.gy) - pad;
        paths[ei] = dedupePath([
          { x: ax, y: ay },
          { x: ax, y: detourY },
          { x: bx, y: detourY },
          { x: bx, y: by },
        ]);
      }
    });
  }

  // Also fan edges that share the same toId (converging)
  const byTo = new Map<string, number[]>();
  edges.forEach((e, i) => {
    const list = byTo.get(e.toId) || [];
    list.push(i);
    byTo.set(e.toId, list);
  });
  for (const [, idxs] of byTo) {
    if (idxs.length < 2) continue;
    // Only adjust if they still share a collinear approach after from-fan
    separateLanes(paths);
  }
}

function dedupePath(path: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of path) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev.x - p.x) < 1e-6 && Math.abs(prev.y - p.y) < 1e-6) continue;
    // Collapse collinear middle points
    if (out.length >= 2) {
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      const colH = Math.abs(a.y - b.y) < 1e-6 && Math.abs(b.y - p.y) < 1e-6;
      const colV = Math.abs(a.x - b.x) < 1e-6 && Math.abs(b.x - p.x) < 1e-6;
      if (colH || colV) {
        out[out.length - 1] = p;
        continue;
      }
    }
    out.push(p);
  }
  return out;
}

/** Local unit tangent at arc-length position along polyline. */
function tangentAt(pts: { x: number; y: number }[], atLen: number): { x: number; y: number } {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    const seg = Math.hypot(dx, dy);
    if (acc + seg >= atLen || i === pts.length - 1) {
      const len = seg || 1;
      return { x: dx / len, y: dy / len };
    }
    acc += seg;
  }
  return { x: 1, y: 0 };
}

/**
 * Longest run (px) where two paths stay within `gap` AND are near-parallel
 * (|dot| ≥ 0.75). Angled single-point crossings do not accumulate.
 */
function parallelProximityRun(
  aPts: { x: number; y: number }[],
  bPts: { x: number; y: number }[],
  gap: number,
): number {
  const aSamples = midSamples(aPts, 5);
  const bSamples = midSamples(bPts, 5);
  if (!aSamples.length || !bSamples.length) return 0;
  const aLen = totalLen(aPts);
  const bLen = totalLen(bPts);
  let run = 0;
  let maxRun = 0;
  // Map sample index → approx arc length in the mid window
  for (let i = 0; i < aSamples.length; i++) {
    const pa = aSamples[i];
    let nearest = Infinity;
    let nearestJ = 0;
    for (let j = 0; j < bSamples.length; j++) {
      const d = Math.hypot(pa.x - bSamples[j].x, pa.y - bSamples[j].y);
      if (d < nearest) {
        nearest = d;
        nearestJ = j;
      }
    }
    if (nearest < gap) {
      const aT = EDGE_ENDPOINT_IGNORE_PX + (i / Math.max(1, aSamples.length - 1)) * Math.max(1, aLen - 2 * EDGE_ENDPOINT_IGNORE_PX);
      const bT = EDGE_ENDPOINT_IGNORE_PX + (nearestJ / Math.max(1, bSamples.length - 1)) * Math.max(1, bLen - 2 * EDGE_ENDPOINT_IGNORE_PX);
      const ta = tangentAt(aPts, aT);
      const tb = tangentAt(bPts, bT);
      const parallel = Math.abs(ta.x * tb.x + ta.y * tb.y) >= 0.75;
      if (parallel) {
        run += 5;
        maxRun = Math.max(maxRun, run);
      } else {
        run = 0;
      }
    } else {
      run = 0;
    }
  }
  return maxRun;
}

/** Sample polyline at ~step px along its length. */
export function samplePolyline(pts: { x: number; y: number }[], step = 6): { x: number; y: number }[] {
  if (pts.length < 2) return pts.slice();
  const out: { x: number; y: number }[] = [];
  let carry = 0;
  out.push({ ...pts[0] });
  for (let i = 1; i < pts.length; i++) {
    let x0 = pts[i - 1].x;
    let y0 = pts[i - 1].y;
    const x1 = pts[i].x;
    const y1 = pts[i].y;
    let rem = Math.hypot(x1 - x0, y1 - y0);
    if (rem < 1e-6) continue;
    const ux = (x1 - x0) / rem;
    const uy = (y1 - y0) / rem;
    while (carry + rem >= step) {
      const need = step - carry;
      x0 += ux * need;
      y0 += uy * need;
      out.push({ x: x0, y: y0 });
      rem -= need;
      carry = 0;
    }
    carry += rem;
  }
  out.push({ ...pts[pts.length - 1] });
  return out;
}

/**
 * Detect collinear / near-parallel edge overlaps in screen space, and edge-pill hits.
 */
function distAlong(pts: { x: number; y: number }[], idx: number) {
  let d = 0;
  for (let i = 1; i <= idx && i < pts.length; i++) {
    d += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return d;
}

function totalLen(pts: { x: number; y: number }[]) {
  return distAlong(pts, pts.length - 1);
}

/** Drop samples within ENDPOINT_IGNORE of either tip so port fans don't false-positive. */
function midSamples(pts: { x: number; y: number }[], step = 5) {
  const samples = samplePolyline(pts, step);
  const len = totalLen(pts);
  if (len < EDGE_ENDPOINT_IGNORE_PX * 2 + 8) return samples.slice(1, -1);
  const out: { x: number; y: number }[] = [];
  // Re-sample with arc-length gate
  let carry = 0;
  let traveled = 0;
  for (let i = 1; i < pts.length; i++) {
    let x0 = pts[i - 1].x;
    let y0 = pts[i - 1].y;
    const x1 = pts[i].x;
    const y1 = pts[i].y;
    let rem = Math.hypot(x1 - x0, y1 - y0);
    if (rem < 1e-6) continue;
    const ux = (x1 - x0) / rem;
    const uy = (y1 - y0) / rem;
    while (carry + rem >= step) {
      const need = step - carry;
      x0 += ux * need;
      y0 += uy * need;
      traveled += need;
      rem -= need;
      carry = 0;
      if (traveled >= EDGE_ENDPOINT_IGNORE_PX && traveled <= len - EDGE_ENDPOINT_IGNORE_PX) {
        out.push({ x: x0, y: y0 });
      }
    }
    carry += rem;
    traveled += rem;
  }
  return out;
}

export function findEdgeOverlaps(
  nodes: IsoNode[],
  isoEdges: IsoEdge[],
  edgeLabels: { id: string; x: number; y: number; w: number; h: number }[] = [],
  minGap = EDGE_MIN_SCREEN_GAP,
  minLen = EDGE_OVERLAP_MIN_LEN,
): string[] {
  const issues: string[] = [];
  const screens = isoEdges.map(e => {
    const a = nodes.find(n => n.id === e.fromId);
    const b = nodes.find(n => n.id === e.toId);
    if (!a || !b || e.gridPath.length < 2) return null;
    const pts =
      e.screenPath && e.screenPath.length >= 2
        ? e.screenPath
        : buildScreenEdgePath(a, b, e.gridPath, NODE_H * 0.5);
    return { edge: e, pts, samples: midSamples(pts, 5) };
  });

  for (let i = 0; i < screens.length; i++) {
    const A = screens[i];
    if (!A) continue;
    for (let j = i + 1; j < screens.length; j++) {
      const B = screens[j];
      if (!B) continue;
      // Flag near-parallel collinear runs; brief angled crossings are OK.
      const maxRun = parallelProximityRun(A.pts, B.pts, minGap);
      if (maxRun >= minLen) {
        issues.push(`edge-overlap ${A.edge.key}↔${B.edge.key} (~${maxRun.toFixed(0)}px)`);
      }
    }
  }

  // Edge pills must not cover each other.
  for (let i = 0; i < edgeLabels.length; i++) {
    for (let j = i + 1; j < edgeLabels.length; j++) {
      const a = edgeLabels[i];
      const b = edgeLabels[j];
      const hit = !(
        a.x + a.w + 4 < b.x ||
        a.x > b.x + b.w + 4 ||
        a.y + a.h + 4 < b.y ||
        a.y > b.y + b.h + 4
      );
      if (hit) issues.push(`edge-pill ${a.id}↔${b.id}`);
    }
  }

  return issues;
}
