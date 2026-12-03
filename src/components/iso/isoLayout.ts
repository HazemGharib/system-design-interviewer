import type { ComponentType } from '../../types';
import type { WalkthroughBlock, WalkthroughContainer, WalkthroughEdge } from '../../interactive/solutionFlows';
import { COL_STRIDE, NODE_D, NODE_W, ROW_STRIDE, iso, painterKey } from './project';

export type IsoNode = {
  id: string;
  type: ComponentType;
  gx: number;
  gy: number;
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

/**
 * Generous grid: layer → gx (or gy on phone), index → cross axis.
 * Stride = footprint + 4 so blocks never overlap.
 * Container bands separated so floors never overlap.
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

  const bandRowBase: number[] = [];
  let rowCursor = 0;
  for (let band = 0; band <= unassignedBand; band++) {
    const bandBlocks = blocks.filter(b => {
      const cid = memberOf.get(b.id);
      const bIdx = cid ? (bandOf.get(cid) ?? unassignedBand) : unassignedBand;
      return bIdx === band;
    });
    const perCol = new Map<number, number>();
    for (const b of bandBlocks) {
      const col = colIndex.get(Math.round(b.x)) ?? 0;
      perCol.set(col, (perCol.get(col) || 0) + 1);
    }
    const h = Math.max(1, ...perCol.values(), 1);
    bandRowBase.push(rowCursor);
    // One empty row between container bands (stride already = footprint + gap)
    rowCursor += h + (band < unassignedBand ? 1 : 0);
  }

  const colCounters = new Map<string, number>();
  const nodes: IsoNode[] = [];
  const nodeMap = new Map<string, IsoNode>();

  for (const b of blocks) {
    const col = colIndex.get(Math.round(b.x)) ?? 0;
    const cid = memberOf.get(b.id);
    const band = cid ? (bandOf.get(cid) ?? unassignedBand) : unassignedBand;
    const key = `${band}:${col}`;
    const rowLocal = colCounters.get(key) || 0;
    colCounters.set(key, rowLocal + 1);
    const layer = col;
    const cross = bandRowBase[band] + rowLocal;

    let gx: number;
    let gy: number;
    if (vertical) {
      gx = cross * COL_STRIDE;
      gy = layer * ROW_STRIDE;
    } else {
      gx = layer * COL_STRIDE;
      gy = cross * ROW_STRIDE;
    }

    const node: IsoNode = {
      id: b.id,
      type: b.type,
      gx,
      gy,
      depth: painterKey(gx, gy),
    };
    nodes.push(node);
    nodeMap.set(node.id, node);
  }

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
    const pad = 1.0;
    const minX = Math.min(...members.map(m => m.gx)) - pad;
    const minY = Math.min(...members.map(m => m.gy)) - pad;
    const maxX = Math.max(...members.map(m => m.gx + NODE_W)) + pad;
    const maxY = Math.max(...members.map(m => m.gy + NODE_D)) + pad;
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

  // Separate overlapping floors along gy (full stride)
  floors.sort((a, b) => a.gy - b.gy || a.gx - b.gx);
  for (let i = 1; i < floors.length; i++) {
    const prev = floors[i - 1];
    const cur = floors[i];
    const overlapX = Math.min(prev.gx + prev.w, cur.gx + cur.w) - Math.max(prev.gx, cur.gx);
    const overlapY = Math.min(prev.gy + prev.d, cur.gy + cur.d) - Math.max(prev.gy, cur.gy);
    if (overlapX > 0.05 && overlapY > 0.05) {
      const dy = overlapY + 2.5;
      cur.gy += dy;
      for (const id of cur.memberIds) {
        const n = nodeMap.get(id);
        if (n) {
          n.gy += dy;
          n.depth = painterKey(n.gx, n.gy);
        }
      }
      cur.depth = painterKey(cur.gx, cur.gy) - 50;
    }
  }

  const isoEdges: IsoEdge[] = edges.map(e => {
    const a = nodeMap.get(e.fromId);
    const b = nodeMap.get(e.toId);
    const gridPath: { x: number; y: number }[] = [];
    if (a && b) {
      const ax = a.gx + NODE_W / 2;
      const ay = a.gy + NODE_D / 2;
      const bx = b.gx + NODE_W / 2;
      const by = b.gy + NODE_D / 2;
      const dx = bx - ax;
      const dy = by - ay;
      // Prefer single-axis when nearly aligned; else ONE bend (2 segments)
      if (Math.abs(dx) < NODE_W * 0.15) {
        gridPath.push({ x: ax, y: ay }, { x: bx, y: by });
      } else if (Math.abs(dy) < NODE_D * 0.15) {
        gridPath.push({ x: ax, y: ay }, { x: bx, y: by });
      } else if (vertical) {
        // vertical layout: prefer y then x (1 bend)
        gridPath.push({ x: ax, y: ay }, { x: ax, y: by }, { x: bx, y: by });
      } else {
        // desktop L→R: prefer x then y (1 bend) — shorter stray diagonals
        gridPath.push({ x: ax, y: ay }, { x: bx, y: ay }, { x: bx, y: by });
      }
    }
    return { ...e, gridPath };
  });

  nodes.sort((a, b) => a.depth - b.depth);
  floors.sort((a, b) => a.depth - b.depth);

  return { nodes, floors, isoEdges };
}

export function nodeCenterScreen(n: IsoNode, z = 0) {
  return iso(n.gx + NODE_W / 2, n.gy + NODE_D / 2, z);
}
