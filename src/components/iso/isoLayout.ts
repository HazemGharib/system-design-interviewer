import type { ComponentType } from '../../types';
import type { WalkthroughBlock, WalkthroughContainer, WalkthroughEdge } from '../../interactive/solutionFlows';
import { iso, NODE_D, NODE_W, painterKey } from './project';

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
  /** Orthogonal waypoints in iso grid space (centers). */
  gridPath: { x: number; y: number }[];
};

const GAP = 1.15;

/**
 * Map layered walkthrough blocks onto an isometric grid.
 * layer (from unique screen-x or screen-y depending on orientation sense) → gx
 * index within layer → gy
 * Container members stay clustered; floors wrap with padding and never share cells.
 */
export function buildIsoScene(
  blocks: WalkthroughBlock[],
  containers: WalkthroughContainer[],
  edges: WalkthroughEdge[],
): { nodes: IsoNode[]; floors: IsoFloor[]; isoEdges: IsoEdge[] } {
  // Discrete columns from original layout x (or y if stacked)
  const xs = [...new Set(blocks.map(b => Math.round(b.x)))].sort((a, b) => a - b);
  const colIndex = new Map(xs.map((x, i) => [x, i]));

  // Group by container membership for gy packing
  const memberOf = new Map<string, string>();
  for (const c of containers) {
    for (const id of c.memberIds) memberOf.set(id, c.id);
  }

  // Assign provisional (col, row) from screen coords
  const byCol = new Map<number, WalkthroughBlock[]>();
  for (const b of blocks) {
    const col = colIndex.get(Math.round(b.x)) ?? 0;
    const list = byCol.get(col) || [];
    list.push(b);
    byCol.set(col, list);
  }
  for (const list of byCol.values()) list.sort((a, b) => a.y - b.y || a.x - b.x);

  const nodes: IsoNode[] = [];
  const nodeMap = new Map<string, IsoNode>();

  // Pack rows: keep container bands separate so floors don't overlap
  const containerOrder = [...containers]
    .filter(c => c.memberIds.length)
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map(c => c.id);
  const bandOf = new Map<string, number>();
  containerOrder.forEach((id, i) => bandOf.set(id, i));
  const unassignedBand = containerOrder.length; // shared strip

  const bandRowBase: number[] = [];
  let rowCursor = 0;
  const bandHeight = new Map<number, number>();

  // Measure max rows needed per band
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
    bandHeight.set(band, h);
    bandRowBase.push(rowCursor);
    rowCursor += h + 1.2; // gap between bands
  }

  const colCounters = new Map<string, number>(); // `${band}:${col}` → next row

  for (const b of blocks) {
    const col = colIndex.get(Math.round(b.x)) ?? 0;
    const cid = memberOf.get(b.id);
    const band = cid ? (bandOf.get(cid) ?? unassignedBand) : unassignedBand;
    const key = `${band}:${col}`;
    const rowLocal = colCounters.get(key) || 0;
    colCounters.set(key, rowLocal + 1);
    const gy = bandRowBase[band] + rowLocal;
    const gx = col * (NODE_W + GAP);
    const node: IsoNode = {
      id: b.id,
      type: b.type,
      gx,
      gy: gy * (NODE_D + GAP * 0.85),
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
    const minX = Math.min(...members.map(m => m.gx)) - 0.55;
    const minY = Math.min(...members.map(m => m.gy)) - 0.55;
    const maxX = Math.max(...members.map(m => m.gx + NODE_W)) + 0.55;
    const maxY = Math.max(...members.map(m => m.gy + NODE_D)) + 0.55;
    return {
      id: c.id,
      label: c.label,
      gx: minX,
      gy: minY,
      w: maxX - minX,
      d: maxY - minY,
      memberIds: c.memberIds,
      depth: painterKey(minX, minY) - 10,
    };
  });

  // Ensure floors don't overlap: if they do, nudge later floors down in gy
  floors.sort((a, b) => a.gy - b.gy);
  for (let i = 1; i < floors.length; i++) {
    const prev = floors[i - 1];
    const cur = floors[i];
    const overlapX = Math.min(prev.gx + prev.w, cur.gx + cur.w) - Math.max(prev.gx, cur.gx);
    const overlapY = Math.min(prev.gy + prev.d, cur.gy + cur.d) - Math.max(prev.gy, cur.gy);
    if (overlapX > 0 && overlapY > 0) {
      const shift = overlapY + 0.8;
      const dy = shift;
      cur.gy += dy;
      for (const id of cur.memberIds) {
        const n = nodeMap.get(id);
        if (n) {
          n.gy += dy;
          n.depth = painterKey(n.gx, n.gy);
        }
      }
      cur.depth = painterKey(cur.gx, cur.gy) - 10;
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
      // Manhattan in grid space
      if (Math.abs(ax - bx) < 0.01 || Math.abs(ay - by) < 0.01) {
        gridPath.push({ x: ax, y: ay }, { x: bx, y: by });
      } else {
        // Prefer routing around: go in x then y, or via a clear mid
        gridPath.push({ x: ax, y: ay }, { x: bx, y: ay }, { x: bx, y: by });
      }
    }
    return { ...e, gridPath };
  });

  nodes.sort((a, b) => a.depth - b.depth);
  floors.sort((a, b) => a.depth - b.depth);

  return { nodes, floors, isoEdges };
}

/** Center of a node footprint in iso screen space (z=0). */
export function nodeCenterScreen(n: IsoNode, z = 0) {
  return iso(n.gx + NODE_W / 2, n.gy + NODE_D / 2, z);
}
