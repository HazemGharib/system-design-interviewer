import type { ComponentType } from '../../types';
import type { WalkthroughBlock, WalkthroughContainer, WalkthroughEdge } from '../../interactive/solutionFlows';
import {
  MIN_FOOTPRINT_GAP,
  NODE_D,
  NODE_H,
  NODE_W,
  PILL_H,
  aabbOverlap,
  footprintOf,
  footprintsConflict,
  iso,
  painterKey,
  silhouetteScreenAABB,
} from './project';

export type IsoNode = {
  id: string;
  type: ComponentType;
  gx: number;
  gy: number;
  w: number;
  d: number;
  h: number;
  depth: number;
};

export type IsoFloor = {
  id: string;
  label: string | { ar: string; en: string };
  gx: number;
  gy: number;
  w: number;
  d: number;
  memberIds: string[];
  depth: number;
};

export type IsoEdge = WalkthroughEdge & {
  gridPath: { x: number; y: number }[];
};

export type IsoLayoutOpts = {
  vertical?: boolean;
};

export type Rect = { x: number; y: number; w: number; h: number };

/** Extra gap beyond MIN_FOOTPRINT_GAP so isometric silhouettes clear. */
const LAYOUT_GAP = 5; // edge→edge; ≥ 3 and clears 4×4×46 AABB neighbors

export function nodeScreenRect(n: IsoNode): Rect {
  const base = silhouetteScreenAABB(n.gx, n.gy, n.w, n.d, n.h);
  if (n.type === 'client') {
    const front = iso(n.gx + n.w / 2, n.gy + n.d + 0.4, 0);
    const pill: Rect = { x: front.x - 55, y: front.y + 10, w: 110, h: PILL_H + 6 };
    return unionRect(base, pill);
  }
  return base;
}

/** Front title pill only (not the whole floor body). */
export function floorPillRect(f: IsoFloor): Rect {
  const title = iso(f.gx + f.w / 2, f.gy + f.d, 0);
  return { x: title.x - 72, y: title.y + 8, w: 144, h: PILL_H + 8 };
}

export function floorScreenRect(f: IsoFloor): Rect {
  return unionRect(silhouetteScreenAABB(f.gx, f.gy, f.w, f.d, 10), floorPillRect(f));
}

function unionRect(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
}

/** Required edge gap so screen AABBs of two footprints no longer intersect. */
function requiredGap(a: IsoNode, b: IsoNode): number {
  // Binary-search a gap along the dominant separation axis is expensive;
  // use a conservative fixed clearance that clears 4×4 and client 9×6 neighbors.
  const big = Math.max(a.w, a.d, b.w, b.d);
  return Math.max(LAYOUT_GAP, MIN_FOOTPRINT_GAP, Math.ceil(big * 0.35) + 3);
}

/**
 * Push nodes until footprint gap ≥ MIN_FOOTPRINT_GAP and silhouettes (+labels) clear.
 */
export function separateNodes(nodes: IsoNode[], maxIters = 120): void {
  for (let iter = 0; iter < maxIters; iter++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const need = requiredGap(a, b);
        const footHit = footprintsConflict(a, b, need);
        const silHit = aabbOverlap(nodeScreenRect(a), nodeScreenRect(b), 1);
        if (!footHit && !silHit) continue;

        const overlapX =
          Math.min(a.gx + a.w + need, b.gx + b.w + need) - Math.max(a.gx, b.gx);
        const overlapY =
          Math.min(a.gy + a.d + need, b.gy + b.d + need) - Math.max(a.gy, b.gy);

        // Move the nearer (higher painter key) node
        const mover = painterKey(a.gx, a.gy) >= painterKey(b.gx, b.gy) ? a : b;
        const other = mover === a ? b : a;

        if (silHit && !footHit) {
          // Footprints clear but diamonds still collide — prefer +gy then +gx
          mover.gy = other.gy + other.d + need;
        } else if (overlapX > 0 && (overlapX <= overlapY || overlapY <= 0)) {
          mover.gx = other.gx + other.w + need;
        } else {
          mover.gy = other.gy + other.d + need;
        }
        mover.depth = painterKey(mover.gx, mover.gy);
        moved = true;
      }
    }
    if (!moved) break;
  }
}

function routeAroundFootprints(
  from: IsoNode,
  to: IsoNode,
  obstacles: IsoNode[],
  vertical: boolean,
): { x: number; y: number }[] {
  const ax = from.gx + from.w / 2;
  const ay = from.gy + from.d / 2;
  const bx = to.gx + to.w / 2;
  const by = to.gy + to.d / 2;
  const others = obstacles.filter(n => n.id !== from.id && n.id !== to.id);

  const crosses = (path: { x: number; y: number }[]) => {
    for (let i = 0; i < path.length - 1; i++) {
      const p0 = path[i];
      const p1 = path[i + 1];
      for (const o of others) {
        if (segmentHitsFootprint(p0.x, p0.y, p1.x, p1.y, o, 0.4)) return true;
      }
    }
    return false;
  };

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

  const candidates: { x: number; y: number }[][] = [];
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
    const hit = crosses(c) ? 1000 : 0;
    let len = 0;
    for (let i = 1; i < c.length; i++) {
      len += Math.abs(c[i].x - c[i - 1].x) + Math.abs(c[i].y - c[i - 1].y);
    }
    const score = hit + len + (c.length - 2) * 0.5;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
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
  return false;
}

/**
 * Pack with per-type footprints, separate until clear, hug floors, route edges around blocks.
 */
export function buildIsoScene(
  blocks: WalkthroughBlock[],
  containers: WalkthroughContainer[],
  edges: WalkthroughEdge[],
  opts: IsoLayoutOpts = {},
): { nodes: IsoNode[]; floors: IsoFloor[]; isoEdges: IsoEdge[] } {
  const vertical = !!opts.vertical;
  const xs = [...new Set(blocks.map(b => Math.round(b.x)))].sort((a, b) => a - b);
  const colIndex = new Map(xs.map((x, i) => [x, i]));

  const memberOf = new Map<string, string>();
  for (const c of containers) {
    for (const id of c.memberIds) memberOf.set(id, c.id);
  }

  const containerOrder = [...containers]
    .filter(c => c.memberIds.length)
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map(c => c.id);
  const bandOf = new Map<string, number>();
  containerOrder.forEach((id, i) => bandOf.set(id, i));
  const unassignedBand = containerOrder.length;

  type Slot = {
    block: WalkthroughBlock;
    band: number;
    col: number;
    row: number;
    fp: ReturnType<typeof footprintOf>;
  };
  const slots: Slot[] = [];
  const colCounters = new Map<string, number>();
  const bandRows = Array(unassignedBand + 1).fill(0);
  const colWidths: number[] = [];

  for (const b of blocks) {
    const col = colIndex.get(Math.round(b.x)) ?? 0;
    const cid = memberOf.get(b.id);
    const band = cid ? (bandOf.get(cid) ?? unassignedBand) : unassignedBand;
    const key = `${band}:${col}`;
    const row = colCounters.get(key) || 0;
    colCounters.set(key, row + 1);
    const fp = footprintOf(b.type);
    slots.push({ block: b, band, col, row, fp });
    bandRows[band] = Math.max(bandRows[band], row + 1);
    while (colWidths.length <= col) colWidths.push(NODE_W);
    colWidths[col] = Math.max(colWidths[col], fp.w);
  }

  // Column origins: each column advances by its max width + layout gap
  const colOrigin: number[] = [];
  let xCursor = 0;
  for (let c = 0; c < Math.max(colWidths.length, 1); c++) {
    colOrigin.push(xCursor);
    xCursor += (colWidths[c] || NODE_W) + LAYOUT_GAP;
  }

  // Band/row origins with per-row max depth
  const bandRowOrigin: number[][] = [];
  let yCursor = 0;
  for (let band = 0; band <= unassignedBand; band++) {
    const rows = Math.max(1, bandRows[band] || 1);
    const rowMaxD = Array(rows).fill(NODE_D);
    for (const s of slots) {
      if (s.band === band) rowMaxD[s.row] = Math.max(rowMaxD[s.row], s.fp.d);
    }
    const origins: number[] = [];
    let local = 0;
    for (let r = 0; r < rows; r++) {
      origins.push(yCursor + local);
      local += rowMaxD[r] + LAYOUT_GAP;
    }
    bandRowOrigin.push(origins);
    yCursor += local + (band < unassignedBand ? LAYOUT_GAP + 2 : 0);
  }

  const nodes: IsoNode[] = [];
  const nodeMap = new Map<string, IsoNode>();

  for (const s of slots) {
    const ox = colOrigin[s.col] ?? 0;
    const oy = bandRowOrigin[s.band][s.row] ?? 0;
    const gx = vertical ? oy : ox;
    const gy = vertical ? ox : oy;
    const node: IsoNode = {
      id: s.block.id,
      type: s.block.type,
      gx,
      gy,
      w: s.fp.w,
      d: s.fp.d,
      h: s.fp.h,
      depth: painterKey(gx, gy),
    };
    nodes.push(node);
    nodeMap.set(node.id, node);
  }

  separateNodes(nodes);

  const FLOOR_PAD = 0.5;
  const floors: IsoFloor[] = containers.map(c => {
    const members = c.memberIds.map(id => nodeMap.get(id)).filter(Boolean) as IsoNode[];
    if (!members.length) {
      return {
        id: c.id,
        label: c.label,
        gx: 0,
        gy: 0,
        w: NODE_W,
        d: NODE_D,
        memberIds: [],
        depth: -999,
      };
    }
    const minX = Math.min(...members.map(m => m.gx)) - FLOOR_PAD;
    const minY = Math.min(...members.map(m => m.gy)) - FLOOR_PAD;
    const maxX = Math.max(...members.map(m => m.gx + m.w)) + FLOOR_PAD;
    const maxY = Math.max(...members.map(m => m.gy + m.d)) + FLOOR_PAD + 1.4;
    return {
      id: c.id,
      label: c.label,
      gx: minX,
      gy: minY,
      w: maxX - minX,
      d: maxY - minY,
      memberIds: c.memberIds,
      depth: painterKey(minX, minY) - 50,
    };
  });

  // Separate overlapping floors in grid space (not screen AABB)
  floors.sort((a, b) => a.gy - b.gy || a.gx - b.gx);
  for (let i = 0; i < floors.length; i++) {
    for (let j = i + 1; j < floors.length; j++) {
      const a = floors[i];
      const b = floors[j];
      const overlapX = Math.min(a.gx + a.w, b.gx + b.w) - Math.max(a.gx, b.gx);
      const overlapY = Math.min(a.gy + a.d, b.gy + b.d) - Math.max(a.gy, b.gy);
      if (overlapX > 0.05 && overlapY > 0.05) {
        const dy = overlapY + LAYOUT_GAP;
        b.gy += dy;
        for (const id of b.memberIds) {
          const n = nodeMap.get(id);
          if (n) {
            n.gy += dy;
            n.depth = painterKey(n.gx, n.gy);
          }
        }
        b.depth = painterKey(b.gx, b.gy) - 50;
      }
    }
  }

  separateNodes(nodes);

  // Re-hug floors; grow front strip until title pill clears member silhouettes
  for (const f of floors) {
    const members = f.memberIds.map(id => nodeMap.get(id)).filter(Boolean) as IsoNode[];
    if (!members.length) continue;
    f.gx = Math.min(...members.map(m => m.gx)) - FLOOR_PAD;
    f.gy = Math.min(...members.map(m => m.gy)) - FLOOR_PAD;
    f.w = Math.max(...members.map(m => m.gx + m.w)) + FLOOR_PAD - f.gx;
    f.d = Math.max(...members.map(m => m.gy + m.d)) + FLOOR_PAD + 1.4 - f.gy;
    for (let k = 0; k < 16; k++) {
      const pill = floorPillRect(f);
      if (!members.some(m => aabbOverlap(pill, nodeScreenRect(m), 2))) break;
      f.d += 0.9;
    }
    f.depth = painterKey(f.gx, f.gy) - 50;
  }

  // Keep foreign nodes out of floor footprints (grid)
  for (const f of floors) {
    for (const n of nodes) {
      if (f.memberIds.includes(n.id)) continue;
      if (
        footprintsConflict(
          { gx: f.gx, gy: f.gy, w: f.w, d: f.d },
          { gx: n.gx, gy: n.gy, w: n.w, d: n.d },
          0.25,
        )
      ) {
        n.gy = f.gy + f.d + LAYOUT_GAP;
        n.depth = painterKey(n.gx, n.gy);
      }
    }
  }
  separateNodes(nodes);

  // Final hug after foreign pushes
  for (const f of floors) {
    const members = f.memberIds.map(id => nodeMap.get(id)).filter(Boolean) as IsoNode[];
    if (!members.length) continue;
    f.gx = Math.min(...members.map(m => m.gx)) - FLOOR_PAD;
    f.gy = Math.min(...members.map(m => m.gy)) - FLOOR_PAD;
    f.w = Math.max(...members.map(m => m.gx + m.w)) + FLOOR_PAD - f.gx;
    f.d = Math.max(...members.map(m => m.gy + m.d)) + FLOOR_PAD + 1.4 - f.gy;
    for (let k = 0; k < 16; k++) {
      const pill = floorPillRect(f);
      if (!members.some(m => aabbOverlap(pill, nodeScreenRect(m), 2))) break;
      f.d += 0.9;
    }
    f.depth = painterKey(f.gx, f.gy) - 50;
  }

  const isoEdges: IsoEdge[] = edges.map(e => {
    const a = nodeMap.get(e.fromId);
    const b = nodeMap.get(e.toId);
    const gridPath = a && b ? routeAroundFootprints(a, b, nodes, vertical) : [];
    return { ...e, gridPath };
  });

  nodes.sort((a, b) => a.depth - b.depth);
  floors.sort((a, b) => a.depth - b.depth);

  return { nodes, floors, isoEdges };
}

export function nodeCenterScreen(n: IsoNode, z = 0) {
  return iso(n.gx + n.w / 2, n.gy + n.d / 2, z);
}

/** Pairwise overlap violations for tests. */
export function findLayoutOverlaps(nodes: IsoNode[], floors: IsoFloor[] = []): string[] {
  const issues: string[] = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      if (footprintsConflict(a, b, MIN_FOOTPRINT_GAP)) {
        issues.push(`footprint-gap ${a.id}↔${b.id}`);
      }
      if (aabbOverlap(nodeScreenRect(a), nodeScreenRect(b), 0)) {
        issues.push(`silhouette ${a.id}↔${b.id}`);
      }
    }
  }
  for (const f of floors) {
    const pill = floorPillRect(f);
    for (const n of nodes) {
      // Foreign node must not sit inside the floor's grid footprint
      if (
        !f.memberIds.includes(n.id) &&
        footprintsConflict(
          { gx: f.gx, gy: f.gy, w: f.w, d: f.d },
          { gx: n.gx, gy: n.gy, w: n.w, d: n.d },
          0.05,
        )
      ) {
        issues.push(`floor-body ${f.id}↔${n.id}`);
      }
      // Title pill must not cover any node silhouette (including members)
      if (aabbOverlap(pill, nodeScreenRect(n), 0)) {
        issues.push(`floor-label ${f.id}↔${n.id}`);
      }
    }
  }
  return issues;
}

export { NODE_H };
