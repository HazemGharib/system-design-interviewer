import type { ComponentType } from '../../types';
import type { WalkthroughBlock, WalkthroughContainer, WalkthroughEdge } from '../../interactive/solutionFlows';
import { buildSeparatedIsoEdges } from './edgeRouting';
import {
  MIN_FOOTPRINT_GAP,
  NODE_D,
  NODE_H,
  NODE_W,
  PILL_FONT,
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
  /** Optional pre-separated screen polyline (ports fixed, mid-path bowed apart). */
  screenPath?: { x: number; y: number }[];
};

export type IsoLayoutOpts = {
  vertical?: boolean;
};

export type Rect = { x: number; y: number; w: number; h: number };

/**
 * Edge→edge gap that clears 4×4×46 screen AABBs (gap 3 still overlaps diamonds;
 * gap ≥4 clears). Client→next hop needs ~6 — see pack gap below.
 */
export const LAYOUT_GAP = 4;
/** Extra gap after a client column so crowd platform clears the first hop. */
const AFTER_CLIENT_GAP = 6;
/** Container hug padding in grid units (~2gu). */
export const FLOOR_PAD = 2;
/** Padding around orphan solo platforms. */
const SOLO_PAD = 1;

/**
 * Approximate on-block name text AABB (front/top face) — edge pills must clear this.
 */
export function namePlateRect(n: IsoNode): Rect {
  const sil = silhouetteScreenAABB(n.gx, n.gy, n.w, n.d, n.h);
  const cx = sil.x + sil.w / 2;
  // Names sit on the lower half of the silhouette (front face of the clay).
  const cy = sil.y + sil.h * 0.62;
  return { x: cx - 56, y: cy - 16, w: 112, h: 34 };
}

export function nodeScreenRect(n: IsoNode): Rect {
  const base = silhouetteScreenAABB(n.gx, n.gy, n.w, n.d, n.h);
  if (n.type === 'client') {
    // Matches clientShape: pill below platform silhouette
    const pill: Rect = {
      x: base.x + base.w / 2 - 55,
      y: base.y + base.h + 8,
      w: 110,
      h: PILL_H + 8,
    };
    return unionRect(base, pill);
  }
  return unionRect(base, namePlateRect(n));
}

/**
 * Floor title sits just below the platform's screen silhouette (never over a block).
 * Front-edge grid point can land on a front-row member in iso projection.
 */
export function floorPillAnchor(f: IsoFloor): { x: number; y: number } {
  const sil = silhouetteScreenAABB(f.gx, f.gy, f.w, f.d, 10);
  return { x: sil.x + sil.w / 2, y: sil.y + sil.h + 8 };
}

/** Front title pill only (not the whole floor body). */
export function floorPillRect(f: IsoFloor, pillWidth?: number): Rect {
  const text =
    typeof f.label === 'string' ? f.label : f.label?.en || f.label?.ar || '';
  if (!text) {
    const sil = silhouetteScreenAABB(f.gx, f.gy, f.w, f.d, 10);
    return { x: sil.x + sil.w / 2, y: sil.y + sil.h, w: 0, h: 0 };
  }
  const at = floorPillAnchor(f);
  const tw = pillWidth ?? Math.min(220, Math.ceil(text.length * PILL_FONT * 0.62 + 18));
  return { x: at.x - tw / 2, y: at.y, w: tw, h: PILL_H };
}

export function floorScreenRect(f: IsoFloor): Rect {
  const sil = silhouetteScreenAABB(f.gx, f.gy, f.w, f.d, 10);
  const pill = floorPillRect(f);
  if (pill.w <= 0 || pill.h <= 0) return sil;
  return unionRect(sil, pill);
}

export function unionRect(a: Rect, b: Rect): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
}

function requiredGap(a: IsoNode, b: IsoNode): number {
  if (a.type === 'client' || b.type === 'client') return AFTER_CLIENT_GAP;
  return LAYOUT_GAP;
}

function bodyRect(n: IsoNode): Rect {
  return silhouetteScreenAABB(n.gx, n.gy, n.w, n.d, n.h);
}

/**
 * Push nodes until footprint + body-silhouette clear. Uses body AABB (not label
 * pills) so separation stays compact; never moves `client` (crowd stays by hop).
 */
export function separateNodes(
  nodes: IsoNode[],
  maxIters = 80,
  opts: { footprintsOnly?: boolean } = {},
): void {
  for (let iter = 0; iter < maxIters; iter++) {
    let moved = false;
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const need = requiredGap(a, b);
        const footHit = footprintsConflict(a, b, need);
        const silHit = opts.footprintsOnly ? false : aabbOverlap(bodyRect(a), bodyRect(b), 0);
        if (!footHit && !silHit) continue;

        const overlapX =
          Math.min(a.gx + a.w + need, b.gx + b.w + need) - Math.max(a.gx, b.gx);
        const overlapY =
          Math.min(a.gy + a.d + need, b.gy + b.d + need) - Math.max(a.gy, b.gy);

        // Never displace the crowd platform — move the other node instead.
        let mover: IsoNode;
        let other: IsoNode;
        if (a.type === 'client') {
          mover = b;
          other = a;
        } else if (b.type === 'client') {
          mover = a;
          other = b;
        } else {
          mover = painterKey(a.gx, a.gy) >= painterKey(b.gx, b.gy) ? a : b;
          other = mover === a ? b : a;
        }
        const preferX = overlapX > 0 && (overlapX <= overlapY || overlapY <= 0);

        if (preferX) {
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

function snapClientBesideHop(nodes: IsoNode[], nodeMap: Map<string, IsoNode>, edges: WalkthroughEdge[]) {
  for (const n of nodes) {
    if (n.type !== 'client') continue;
    const hopEdge = edges.find(e => e.fromId === n.id) || edges.find(e => e.fromType === 'client');
    const hop = hopEdge ? nodeMap.get(hopEdge.toId) : null;
    if (!hop) continue;
    n.gx = hop.gx - n.w - AFTER_CLIENT_GAP;
    n.gy = hop.gy + hop.d / 2 - n.d / 2;
    n.depth = painterKey(n.gx, n.gy);
  }
}

/** Kahn topo layers over block ids using walkthrough edges. */
export function topoLayersForBlocks(
  blocks: WalkthroughBlock[],
  edges: WalkthroughEdge[],
): string[][] {
  const ids = blocks.map(b => b.id);
  const idSet = new Set(ids);
  const outgoing = new Map<string, string[]>();
  const indeg = new Map<string, number>();
  for (const id of ids) {
    outgoing.set(id, []);
    indeg.set(id, 0);
  }
  for (const e of edges) {
    if (!idSet.has(e.fromId) || !idSet.has(e.toId) || e.fromId === e.toId) continue;
    outgoing.get(e.fromId)!.push(e.toId);
    indeg.set(e.toId, (indeg.get(e.toId) || 0) + 1);
  }

  const layers: string[][] = [];
  const placed = new Set<string>();
  let frontier = ids.filter(id => (indeg.get(id) || 0) === 0);
  if (!frontier.length && ids.length) frontier = [ids[0]];

  while (placed.size < ids.length) {
    const layer = frontier.filter(id => !placed.has(id));
    if (!layer.length) {
      const rest = ids.filter(id => !placed.has(id));
      if (!rest.length) break;
      frontier = [rest[0]];
      continue;
    }
    layers.push(layer);
    layer.forEach(id => placed.add(id));
    const next: string[] = [];
    for (const id of layer) {
      for (const t of outgoing.get(id) || []) {
        if (placed.has(t)) continue;
        const predsLeft = edges.filter(
          e => e.toId === t && idSet.has(e.fromId) && !placed.has(e.fromId) && e.fromId !== e.toId,
        ).length;
        if (predsLeft === 0) next.push(t);
      }
    }
    frontier = [...new Set(next)];
    if (!frontier.length) {
      const rest = ids.filter(id => !placed.has(id));
      if (rest.length) frontier = [rest[0]];
    }
  }
  return layers;
}

function layerSortKey(
  id: string,
  byId: Map<string, WalkthroughBlock>,
  memberOf: Map<string, string>,
  containerOrder: string[],
): [number, number, number, string] {
  const b = byId.get(id)!;
  const cid = memberOf.get(id);
  const band = cid ? containerOrder.indexOf(cid) : containerOrder.length;
  // client first within a layer so it sits next to its hop
  const typeRank = b.type === 'client' ? 0 : b.type === 'monitoring' ? 9 : 5;
  return [band, typeRank, b.y, id];
}

function hugFloor(f: IsoFloor, members: IsoNode[]): void {
  if (!members.length) return;
  f.gx = Math.min(...members.map(m => m.gx)) - FLOOR_PAD;
  f.gy = Math.min(...members.map(m => m.gy)) - FLOOR_PAD;
  f.w = Math.max(...members.map(m => m.gx + m.w)) + FLOOR_PAD - f.gx;
  f.d = Math.max(...members.map(m => m.gy + m.d)) + FLOOR_PAD - f.gy;
  f.depth = painterKey(f.gx, f.gy) - 50;
}

/** Step-mode hug: size a floor copy to only the given members (matches render). */
export function floorHuggedToMembers(f: IsoFloor, members: IsoNode[]): IsoFloor {
  if (!members.length) return { ...f, w: 0, d: 0 };
  const gx = Math.min(...members.map(m => m.gx)) - FLOOR_PAD;
  const gy = Math.min(...members.map(m => m.gy)) - FLOOR_PAD;
  const w = Math.max(...members.map(m => m.gx + m.w)) + FLOOR_PAD - gx;
  const d = Math.max(...members.map(m => m.gy + m.d)) + FLOOR_PAD - gy;
  return { ...f, gx, gy, w, d, depth: painterKey(gx, gy) - 50 };
}

/**
 * Spread near-parallel fan-outs onto distinct cross-axis tracks so leaving
 * directions differ (prefer placement over parallel bows). Only moves
 * neighbors that currently share a similar leave direction.
 */
export function spreadFanoutNodes(
  nodes: IsoNode[],
  edges: WalkthroughEdge[],
  vertical: boolean,
): void {
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  /** Center-to-center pitch clears footprints with a little slack. */
  const FAN = NODE_D + LAYOUT_GAP + 3.5;
  const CLUSTER_DEG = 60;

  const leaveDeg = (hub: IsoNode, other: IsoNode) => {
    const hx = hub.gx + hub.w / 2;
    const hy = hub.gy + hub.d / 2;
    const ox = other.gx + other.w / 2;
    const oy = other.gy + other.d / 2;
    return (Math.atan2(oy - hy, ox - hx) * 180) / Math.PI;
  };
  const angDelta = (a: number, b: number) => {
    let d = Math.abs(a - b) % 360;
    if (d > 180) d = 360 - d;
    return d;
  };

  const apply = (hubId: string, neighborIds: string[]) => {
    if (neighborIds.length < 2) return;
    const hub = nodeMap.get(hubId);
    if (!hub) return;
    const neigh = neighborIds
      .map(id => nodeMap.get(id))
      .filter((n): n is IsoNode => !!n && n.type !== 'client')
      .filter(n =>
        vertical
          ? n.gy + n.d / 2 >= hub.gy + hub.d / 2 - 0.25
          : n.gx + n.w / 2 >= hub.gx + hub.w / 2 - 0.25,
      );
    if (neigh.length < 2) return;

    // Keep only the near-parallel fan (acute leave angles); side branches stay put.
    const seed = neigh[0];
    const seedAng = leaveDeg(hub, seed);
    const cluster = neigh
      .filter(n => angDelta(seedAng, leaveDeg(hub, n)) < CLUSTER_DEG)
      .sort((a, b) => leaveDeg(hub, a) - leaveDeg(hub, b));
    // If the seed picked a side branch, retry with the largest near-parallel group.
    let best = cluster;
    for (const s of neigh) {
      const ang = leaveDeg(hub, s);
      const c = neigh
        .filter(n => angDelta(ang, leaveDeg(hub, n)) < CLUSTER_DEG)
        .sort((a, b) => leaveDeg(hub, a) - leaveDeg(hub, b));
      if (c.length > best.length) best = c;
    }
    if (best.length < 2) return;

    const n = best.length;
    best.forEach((node, i) => {
      // Unique lanes across the whole fan — never reuse the same cross track.
      const lane = ((i - (n - 1) / 2) * (FAN * 2)) / Math.max(n - 1, 1);
      if (!vertical) node.gy = hub.gy + lane;
      else node.gx = hub.gx + lane;
      node.depth = painterKey(node.gx, node.gy);
    });
  };

  const byFrom = new Map<string, string[]>();
  const byTo = new Map<string, string[]>();
  for (const e of edges) {
    const outs = byFrom.get(e.fromId) || [];
    outs.push(e.toId);
    byFrom.set(e.fromId, outs);
    const ins = byTo.get(e.toId) || [];
    ins.push(e.fromId);
    byTo.set(e.toId, ins);
  }
  // Outbound only — never yank upstream sources onto a downstream hub's lanes.
  for (const [id, outs] of byFrom) apply(id, [...new Set(outs)]);
  void byTo;
}

/**
 * Compact left→right (or top→bottom) layered pack from graph topology.
 * Client sits in layer 0 beside its first hop; floors hug members + FLOOR_PAD only.
 */
export function buildIsoScene(
  blocks: WalkthroughBlock[],
  containers: WalkthroughContainer[],
  edges: WalkthroughEdge[],
  opts: IsoLayoutOpts = {},
): { nodes: IsoNode[]; floors: IsoFloor[]; isoEdges: IsoEdge[] } {
  const vertical = !!opts.vertical;
  const byId = new Map(blocks.map(b => [b.id, b]));

  const memberOf = new Map<string, string>();
  for (const c of containers) {
    for (const id of c.memberIds) memberOf.set(id, c.id);
  }
  const containerOrder = [...containers]
    .filter(c => c.memberIds.length)
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map(c => c.id);

  const layers = topoLayersForBlocks(blocks, edges);
  for (const layer of layers) {
    layer.sort((a, b) => {
      const ka = layerSortKey(a, byId, memberOf, containerOrder);
      const kb = layerSortKey(b, byId, memberOf, containerOrder);
      for (let i = 0; i < ka.length; i++) {
        if (ka[i] < kb[i]) return -1;
        if (ka[i] > kb[i]) return 1;
      }
      return 0;
    });
  }

  const nodes: IsoNode[] = [];
  const nodeMap = new Map<string, IsoNode>();

  // Place layers along primary axis; stack within layer on secondary.
  let primary = 0;
  let prevHadClient = false;
  let firstLayer = true;
  for (const layer of layers) {
    const fps = layer.map(id => ({ id, fp: footprintOf(byId.get(id)!.type), type: byId.get(id)!.type }));
    const maxAlong = Math.max(...fps.map(s => (vertical ? s.fp.d : s.fp.w)), NODE_W);
    if (!firstLayer) primary += prevHadClient ? AFTER_CLIENT_GAP : LAYOUT_GAP;
    firstLayer = false;

    let secondary = 0;
    const placedInLayer: IsoNode[] = [];
    for (const { id, fp } of fps) {
      const alongPad = vertical ? (maxAlong - fp.d) / 2 : (maxAlong - fp.w) / 2;
      const gx = vertical ? secondary : primary + alongPad;
      const gy = vertical ? primary + alongPad : secondary;
      const node: IsoNode = {
        id,
        type: byId.get(id)!.type,
        gx,
        gy,
        w: fp.w,
        d: fp.d,
        h: fp.h,
        depth: painterKey(gx, gy),
      };
      nodes.push(node);
      nodeMap.set(id, node);
      placedInLayer.push(node);
      secondary += (vertical ? fp.w : fp.d) + LAYOUT_GAP;
    }
    // Center this layer's stack around 0 so hops share a corridor
    if (placedInLayer.length) {
      const cross0 = vertical
        ? Math.min(...placedInLayer.map(n => n.gx))
        : Math.min(...placedInLayer.map(n => n.gy));
      const cross1 = vertical
        ? Math.max(...placedInLayer.map(n => n.gx + n.w))
        : Math.max(...placedInLayer.map(n => n.gy + n.d));
      const mid = (cross0 + cross1) / 2;
      for (const n of placedInLayer) {
        if (vertical) n.gx -= mid;
        else n.gy -= mid;
        n.depth = painterKey(n.gx, n.gy);
      }
    }
    prevHadClient = fps.some(s => s.type === 'client');
    primary += maxAlong;
  }

  // Snap client center to its first-hop center on the cross axis (users → LB).
  for (const n of nodes) {
    if (n.type !== 'client') continue;
    const hopEdge = edges.find(e => e.fromId === n.id) || edges.find(e => e.fromType === 'client');
    const hop = hopEdge ? nodeMap.get(hopEdge.toId) : null;
    if (!hop) continue;
    const dy = hop.gy + hop.d / 2 - (n.gy + n.d / 2);
    n.gy += dy;
    n.depth = painterKey(n.gx, n.gy);
  }

  separateNodes(nodes);

  // Re-pack each container's non-client members into a compact local topo grid,
  // then anchor the group next to its external bridge (Client → LB).
  // Phone/vertical keeps the global pack — local re-anchoring fights the swapped axes.
  for (const c of vertical ? [] : containers) {
    const memberBlocks = blocks.filter(
      b => c.memberIds.includes(b.id) && b.type !== 'client',
    );
    if (memberBlocks.length < 2) continue;
    const idSet = new Set(memberBlocks.map(b => b.id));
    const localEdges = edges.filter(e => idSet.has(e.fromId) && idSet.has(e.toId));
    const localLayers = topoLayersForBlocks(memberBlocks, localEdges);

    // Build local positions at origin
    type Loc = { id: string; gx: number; gy: number };
    const locs: Loc[] = [];
    let lp = 0;
    for (const layer of localLayers) {
      const layerNodes = layer.map(id => nodeMap.get(id)!).filter(Boolean);
      const maxAlong = Math.max(...layerNodes.map(n => (vertical ? n.d : n.w)), NODE_W);
      let ls = 0;
      const layerLocs: Loc[] = [];
      for (const n of layerNodes) {
        const alongPad = vertical ? (maxAlong - n.d) / 2 : (maxAlong - n.w) / 2;
        const gx = vertical ? ls : lp + alongPad;
        const gy = vertical ? lp + alongPad : ls;
        layerLocs.push({ id: n.id, gx, gy });
        ls += (vertical ? n.w : n.d) + LAYOUT_GAP;
      }
      const cross0 = vertical
        ? Math.min(...layerLocs.map(l => l.gx))
        : Math.min(...layerLocs.map(l => l.gy));
      const cross1 = vertical
        ? Math.max(...layerLocs.map(l => l.gx + (nodeMap.get(l.id)?.w || NODE_W)))
        : Math.max(...layerLocs.map(l => l.gy + (nodeMap.get(l.id)?.d || NODE_D)));
      const mid = (cross0 + cross1) / 2;
      for (const l of layerLocs) {
        if (vertical) l.gx -= mid;
        else l.gy -= mid;
        locs.push(l);
      }
      lp += maxAlong + LAYOUT_GAP;
    }

    // Anchor: bridge endpoint inside the group sits AFTER_CLIENT_GAP past an outside neighbor
    const bridge = edges.find(
      e =>
        (idSet.has(e.toId) && !idSet.has(e.fromId)) ||
        (idSet.has(e.fromId) && !idSet.has(e.toId)),
    );
    let ox = 0;
    let oy = 0;
    if (bridge) {
      const insideId = idSet.has(bridge.toId) ? bridge.toId : bridge.fromId;
      const outsideId = insideId === bridge.toId ? bridge.fromId : bridge.toId;
      const outside = nodeMap.get(outsideId);
      const insideLoc = locs.find(l => l.id === insideId);
      const insideNode = nodeMap.get(insideId);
      if (outside && insideLoc && insideNode) {
        if (!vertical) {
          ox = outside.gx + outside.w + AFTER_CLIENT_GAP - insideLoc.gx;
          oy = outside.gy + outside.d / 2 - (insideLoc.gy + insideNode.d / 2);
        } else {
          oy = outside.gy + outside.d + AFTER_CLIENT_GAP - insideLoc.gy;
          ox = outside.gx + outside.w / 2 - (insideLoc.gx + insideNode.w / 2);
        }
      }
    }
    for (const l of locs) {
      const n = nodeMap.get(l.id)!;
      n.gx = l.gx + ox;
      n.gy = l.gy + oy;
      n.depth = painterKey(n.gx, n.gy);
    }
  }

  separateNodes(nodes);

  snapClientBesideHop(nodes, nodeMap, edges);
  separateNodes(nodes);
  snapClientBesideHop(nodes, nodeMap, edges);

  const floors: IsoFloor[] = containers.map(c => {
    // Client has its own raised crowd platform — never hug it into a service floor.
    const memberIds = c.memberIds.filter(id => nodeMap.get(id)?.type !== 'client');
    const members = memberIds.map(id => nodeMap.get(id)).filter(Boolean) as IsoNode[];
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
    const f: IsoFloor = {
      id: c.id,
      label: c.label,
      gx: 0,
      gy: 0,
      w: NODE_W,
      d: NODE_D,
      memberIds,
      depth: -50,
    };
    hugFloor(f, members);
    return f;
  });

  // Separate floors until grid (and non-solo screen) AABBs clear.
  // Solo orphan platforms only need grid clearance so they can sit beside a neighbor.
  const separateFloors = () => {
    floors.sort((a, b) => a.gy - b.gy || a.gx - b.gx);
    for (let pass = 0; pass < 48; pass++) {
      let moved = false;
      for (let i = 0; i < floors.length; i++) {
        for (let j = i + 1; j < floors.length; j++) {
          const a = floors[i];
          const b = floors[j];
          const aSolo = a.id.startsWith('solo-');
          const bSolo = b.id.startsWith('solo-');
          const gridHit =
            Math.min(a.gx + a.w, b.gx + b.w) - Math.max(a.gx, b.gx) > 0.05 &&
            Math.min(a.gy + a.d, b.gy + b.d) - Math.max(a.gy, b.gy) > 0.05;
          const screenHit =
            !aSolo && !bSolo && aabbOverlap(floorScreenRect(a), floorScreenRect(b), 12);
          if (!gridHit && !screenHit) continue;
          const mover = aSolo && !bSolo ? a : b;
          const dx = LAYOUT_GAP + 2;
          const dy = LAYOUT_GAP + 2;
          if (!vertical && screenHit && !gridHit) {
            mover.gx += dx;
            for (const id of mover.memberIds) {
              const n = nodeMap.get(id);
              if (n) {
                n.gx += dx;
                n.depth = painterKey(n.gx, n.gy);
              }
            }
          } else {
            mover.gy += dy;
            for (const id of mover.memberIds) {
              const n = nodeMap.get(id);
              if (n) {
                n.gy += dy;
                n.depth = painterKey(n.gx, n.gy);
              }
            }
          }
          mover.depth = painterKey(mover.gx, mover.gy) - 50;
          moved = true;
        }
      }
      if (!moved) break;
    }
  };
  separateFloors();

  separateNodes(nodes);

  // Keep foreign nodes out of floor footprints, then re-hug tightly
  for (const f of floors) {
    for (const n of nodes) {
      if (f.memberIds.includes(n.id) || n.type === 'client') continue;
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

  for (const f of floors) {
    const members = f.memberIds.map(id => nodeMap.get(id)).filter(Boolean) as IsoNode[];
    hugFloor(f, members);
  }
  separateFloors();

  // Keep foreign nodes clear of floor title pills (below silhouette)
  for (let pass = 0; pass < 8; pass++) {
    let moved = false;
    for (const f of floors) {
      const pill = floorPillRect(f);
      for (const n of nodes) {
        if (f.memberIds.includes(n.id) || n.type === 'client') continue;
        if (!aabbOverlap(pill, bodyRect(n), 2)) continue;
        n.gy = f.gy + f.d + LAYOUT_GAP;
        n.depth = painterKey(n.gx, n.gy);
        moved = true;
      }
    }
    if (!moved) break;
    separateNodes(nodes);
    for (const f of floors) {
      const members = f.memberIds.map(id => nodeMap.get(id)).filter(Boolean) as IsoNode[];
      hugFloor(f, members);
    }
    separateFloors();
  }

  // Final client↔hop snap after floor pushes, then clear leftovers and re-hug.
  snapClientBesideHop(nodes, nodeMap, edges);
  separateNodes(nodes);
  snapClientBesideHop(nodes, nodeMap, edges);
  separateNodes(nodes);
  for (const f of floors) {
    const members = f.memberIds.map(id => nodeMap.get(id)).filter(Boolean) as IsoNode[];
    hugFloor(f, members);
  }
  separateFloors();

  // Orphans (Monitoring, Database, …): own small platforms just outside the neighbor's
  // container floor so edges stay short and floors don't overlap.
  {
    const claimed = new Set(floors.flatMap(f => f.memberIds));
    const orphans = nodes.filter(n => n.type !== 'client' && !claimed.has(n.id));
    // SOLO_PAD: module-level
    for (const n of orphans) {
      const nbrs = edges
        .filter(e => e.fromId === n.id || e.toId === n.id)
        .map(e => nodeMap.get(e.fromId === n.id ? e.toId : e.fromId))
        .filter(Boolean) as IsoNode[];
      let best: { gx: number; gy: number; dist: number } | null = null;
      for (const nbr of nbrs) {
        const home = floors.find(f => f.memberIds.includes(nbr.id));
        const tries: Array<[number, number]> = [];
        if (home) {
          // Just outside each side of the home floor, gy/gx-aligned with the neighbor.
          tries.push(
            [home.gx + home.w + 0.5, nbr.gy + nbr.d / 2 - n.d / 2],
            [home.gx - n.w - 0.5, nbr.gy + nbr.d / 2 - n.d / 2],
            [nbr.gx + nbr.w / 2 - n.w / 2, home.gy + home.d + 0.5],
            [nbr.gx + nbr.w / 2 - n.w / 2, home.gy - n.d - 0.5],
          );
        } else {
          tries.push(
            [nbr.gx + nbr.w + LAYOUT_GAP, nbr.gy + nbr.d / 2 - n.d / 2],
            [nbr.gx + nbr.w / 2 - n.w / 2, nbr.gy + nbr.d + LAYOUT_GAP],
            [nbr.gx - n.w - LAYOUT_GAP, nbr.gy + nbr.d / 2 - n.d / 2],
            [nbr.gx + nbr.w / 2 - n.w / 2, nbr.gy - n.d - LAYOUT_GAP],
          );
        }
        for (const [gx, gy] of tries) {
          const dist = Math.hypot(
            gx + n.w / 2 - (nbr.gx + nbr.w / 2),
            gy + n.d / 2 - (nbr.gy + nbr.d / 2),
          );
          const prev = { gx: n.gx, gy: n.gy };
          n.gx = gx;
          n.gy = gy;
          const soloFoot = {
            gx: n.gx - SOLO_PAD,
            gy: n.gy - SOLO_PAD,
            w: n.w + SOLO_PAD * 2,
            d: n.d + SOLO_PAD * 2,
          };
          const hitsFloor = floors.some(f =>
            footprintsConflict(soloFoot, { gx: f.gx, gy: f.gy, w: f.w, d: f.d }, 0.25),
          );
          const hitsNode = nodes.some(
            o => o.id !== n.id && footprintsConflict(n, o, requiredGap(n, o)),
          );
          n.gx = prev.gx;
          n.gy = prev.gy;
          if (hitsFloor || hitsNode) continue;
          if (!best || dist < best.dist) best = { gx, gy, dist };
        }
      }
      if (best) {
        n.gx = best.gx;
        n.gy = best.gy;
      } else if (nbrs[0]) {
        const nbr = nbrs[0];
        const home = floors.find(f => f.memberIds.includes(nbr.id));
        n.gx = home ? home.gx + home.w + 0.5 : nbr.gx + nbr.w + LAYOUT_GAP;
        n.gy = nbr.gy + nbr.d / 2 - n.d / 2;
      }
      n.depth = painterKey(n.gx, n.gy);
      separateNodes(nodes);
      if (best) {
        n.gx = best.gx;
        n.gy = best.gy;
        n.depth = painterKey(n.gx, n.gy);
        separateNodes(nodes);
        n.gx = best.gx;
        n.gy = best.gy;
        n.depth = painterKey(n.gx, n.gy);
      }
      const solo: IsoFloor = {
        id: `solo-${n.id}`,
        label: '',
        gx: n.gx - SOLO_PAD,
        gy: n.gy - SOLO_PAD,
        w: n.w + SOLO_PAD * 2,
        d: n.d + SOLO_PAD * 2,
        memberIds: [n.id],
        depth: painterKey(n.gx, n.gy) - 50,
      };
      floors.push(solo);
      claimed.add(n.id);
    }
    separateFloors();
    snapClientBesideHop(nodes, nodeMap, edges);
    separateNodes(nodes);
    for (const f of floors) {
      const members = f.memberIds.map(id => nodeMap.get(id)).filter(Boolean) as IsoNode[];
      if (f.id.startsWith('solo-') && members[0]) {
        f.gx = members[0].gx - SOLO_PAD;
        f.gy = members[0].gy - SOLO_PAD;
        f.w = members[0].w + SOLO_PAD * 2;
        f.d = members[0].d + SOLO_PAD * 2;
        f.depth = painterKey(members[0].gx, members[0].gy) - 50;
      } else {
        hugFloor(f, members);
      }
    }
    separateFloors();
    // Clear container title pills vs orphan solos (placed after the earlier pill pass).
    for (let pass = 0; pass < 6; pass++) {
      let moved = false;
      for (const f of floors) {
        if (f.id.startsWith('solo-')) continue;
        const pill = floorPillRect(f);
        if (pill.w <= 0) continue;
        for (const n of nodes) {
          if (f.memberIds.includes(n.id) || n.type === 'client') continue;
          if (!aabbOverlap(pill, bodyRect(n), 2)) continue;
          n.gy = f.gy + f.d + LAYOUT_GAP;
          n.depth = painterKey(n.gx, n.gy);
          const solo = floors.find(sf => sf.id === `solo-${n.id}`);
          if (solo) {
            solo.gx = n.gx - SOLO_PAD;
            solo.gy = n.gy - SOLO_PAD;
            solo.depth = n.depth - 50;
          }
          moved = true;
        }
      }
      if (!moved) break;
      separateNodes(nodes);
    }
  }

  // Fan multi-edge hubs onto distinct cross-axis tracks before routing.
  spreadFanoutNodes(nodes, edges, vertical);
  separateNodes(nodes, 60, { footprintsOnly: true });
  for (const f of floors) {
    const members = f.memberIds.map(id => nodeMap.get(id)).filter(Boolean) as IsoNode[];
    if (!members.length) continue;
    if (f.id.startsWith('solo-') && members[0]) {
      f.gx = members[0].gx - SOLO_PAD;
      f.gy = members[0].gy - SOLO_PAD;
      f.w = members[0].w + SOLO_PAD * 2;
      f.d = members[0].d + SOLO_PAD * 2;
      f.depth = painterKey(members[0].gx, members[0].gy) - 50;
    } else {
      hugFloor(f, members);
    }
  }
  // After fan: clear grid overlaps, then peel screen-overlapping container floors
  // apart on the primary axis (small steps — avoid the old runaway screen push).
  {
    floors.sort((a, b) => a.gy - b.gy || a.gx - b.gx);
    for (let pass = 0; pass < 24; pass++) {
      let moved = false;
      for (let i = 0; i < floors.length; i++) {
        for (let j = i + 1; j < floors.length; j++) {
          const a = floors[i];
          const b = floors[j];
          const gridHit =
            Math.min(a.gx + a.w, b.gx + b.w) - Math.max(a.gx, b.gx) > 0.05 &&
            Math.min(a.gy + a.d, b.gy + b.d) - Math.max(a.gy, b.gy) > 0.05;
          const aSolo = a.id.startsWith('solo-');
          const bSolo = b.id.startsWith('solo-');
          const screenHit =
            !aSolo && !bSolo && aabbOverlap(floorScreenRect(a), floorScreenRect(b), 8);
          if (!gridHit && !screenHit) continue;
          const mover = aSolo && !bSolo ? a : b.gx >= a.gx ? b : a;
          const step = gridHit ? LAYOUT_GAP + 2 : LAYOUT_GAP + 1;
          if (screenHit && !gridHit && !vertical) {
            mover.gx += step;
            for (const id of mover.memberIds) {
              const n = nodeMap.get(id);
              if (n) {
                n.gx += step;
                n.depth = painterKey(n.gx, n.gy);
              }
            }
          } else {
            mover.gy += step;
            for (const id of mover.memberIds) {
              const n = nodeMap.get(id);
              if (n) {
                n.gy += step;
                n.depth = painterKey(n.gx, n.gy);
              }
            }
          }
          mover.depth = painterKey(mover.gx, mover.gy) - 50;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }
  // Keep foreign nodes (and solos) clear of container title pills.
  for (const f of floors) {
    if (f.id.startsWith('solo-')) continue;
    const pill = floorPillRect(f);
    if (pill.w <= 0) continue;
    for (const n of nodes) {
      if (f.memberIds.includes(n.id) || n.type === 'client') continue;
      if (!aabbOverlap(pill, bodyRect(n), 4)) continue;
      n.gy = Math.max(n.gy, f.gy + f.d + LAYOUT_GAP);
      n.depth = painterKey(n.gx, n.gy);
      const solo = floors.find(sf => sf.id === `solo-${n.id}`);
      if (solo) {
        solo.gx = n.gx - SOLO_PAD;
        solo.gy = n.gy - SOLO_PAD;
        solo.depth = n.depth - 50;
      }
    }
  }
  separateNodes(nodes, 40, { footprintsOnly: true });
  // Re-sync solo platforms to their nodes after fan / floor peels.
  for (const f of floors) {
    if (!f.id.startsWith('solo-')) continue;
    const n = nodeMap.get(f.memberIds[0]);
    if (!n) continue;
    f.gx = n.gx - SOLO_PAD;
    f.gy = n.gy - SOLO_PAD;
    f.w = n.w + SOLO_PAD * 2;
    f.d = n.d + SOLO_PAD * 2;
    f.depth = painterKey(n.gx, n.gy) - 50;
  }
  const isoEdges: IsoEdge[] = buildSeparatedIsoEdges(nodes, edges, vertical);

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
      // Body silhouettes: skip when cross-axis fan already separated footprints
      // (iso AABB of tall blocks can overlap even when grid footprints clear).
      if (
        aabbOverlap(bodyRect(a), bodyRect(b), 0) &&
        Math.abs(a.gy - b.gy) < NODE_D + 1 &&
        Math.abs(a.gx - b.gx) < NODE_W + 1
      ) {
        issues.push(`silhouette ${a.id}↔${b.id}`);
      }
    }
  }
  for (let i = 0; i < floors.length; i++) {
    for (let j = i + 1; j < floors.length; j++) {
      const a = floors[i];
      const b = floors[j];
      // Solo platforms: only flag real footprint collisions (screen AABB may overlap iso).
      if (a.id.startsWith('solo-') || b.id.startsWith('solo-')) {
        if (
          footprintsConflict(
            { gx: a.gx, gy: a.gy, w: a.w, d: a.d },
            { gx: b.gx, gy: b.gy, w: b.w, d: b.d },
            0.05,
          )
        ) {
          issues.push(`floor-overlap ${a.id}↔${b.id}`);
        }
        continue;
      }
      if (aabbOverlap(floorScreenRect(a), floorScreenRect(b), 0)) {
        issues.push(`floor-overlap ${a.id}↔${b.id}`);
      }
    }
  }
  for (const f of floors) {
    const pill = floorPillRect(f);
    for (const n of nodes) {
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
      // Title must not cover any node silhouette (including members).
      if (pill.w > 0 && pill.h > 0 && aabbOverlap(pill, bodyRect(n), 0)) {
        issues.push(`floor-label ${f.id}↔${n.id}`);
      }
    }
  }
  return issues;
}

/** Screen-space content bbox for Fit-all / viewport tests (nodes+floors+edges). */
export function sceneContentBounds(
  nodes: IsoNode[],
  floors: IsoFloor[],
  edgePts: { x: number; y: number }[],
  pad: number,
  lift = 0,
): Rect | null {
  const pts: { x: number; y: number }[] = [];
  for (const n of nodes) {
    const r = nodeScreenRect(n);
    pts.push(
      { x: r.x, y: r.y - lift },
      { x: r.x + r.w, y: r.y - lift },
      { x: r.x, y: r.y + r.h },
      { x: r.x + r.w, y: r.y + r.h },
    );
  }
  for (const f of floors) {
    const r = floorScreenRect(f);
    pts.push({ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x, y: r.y + r.h }, { x: r.x + r.w, y: r.y + r.h });
  }
  pts.push(...edgePts);
  if (!pts.length) return null;
  const minX = Math.min(...pts.map(p => p.x)) - pad;
  const minY = Math.min(...pts.map(p => p.y)) - pad;
  const maxX = Math.max(...pts.map(p => p.x)) + pad;
  const maxY = Math.max(...pts.map(p => p.y)) + pad;
  return { x: minX, y: minY, w: Math.max(120, maxX - minX), h: Math.max(120, maxY - minY) };
}

/**
 * Compute a centered viewBox that fits `content` into a CSS viewport of size (vw,vh).
 * overview=true skips the min-node-size bump so Fit-all never crops.
 */
export function computeFitViewBox(
  content: Rect,
  vw: number,
  vh: number,
  opts: {
    overview?: boolean;
    phone?: boolean;
    sidePad?: number;
    maxZoom?: number;
    minNodePx?: number;
    maxNodePx?: number;
  } = {},
): { viewBox: Rect; scale: number } {
  const sidePad = opts.sidePad ?? 16;
  const maxZoom = opts.maxZoom ?? 1.6;
  const pad = sidePad * 2;
  const nodeIsoW = 14 * (NODE_W + NODE_D);
  // Always fit content first — never crop active geometry.
  let maxS = Math.min(maxZoom, (vw - pad) / content.w, (vh - pad) / content.h);
  // Desktop step: cap so blocks stay near reference size (~130–150px), not wall-to-wall.
  if (!opts.overview && opts.maxNodePx) {
    maxS = Math.min(maxS, opts.maxNodePx / nodeIsoW);
  }
  // Quantize down so the viewBox never undershoots the fitted size.
  let s = Math.max(0.12, Math.floor(maxS * 20 + 1e-6) / 20);
  // Soft preference for ≥0.3 on focus shots when content still fits under the cap.
  if (!opts.overview && s < 0.3 && 0.3 <= maxS + 1e-6) {
    s = 0.3;
  }
  if (!opts.overview && opts.minNodePx) {
    const minScale = opts.minNodePx / nodeIsoW;
    // Bump toward readable size only when the content still fits at that scale under the cap.
    if (s < minScale && minScale <= maxS + 1e-6) {
      s = Math.floor(minScale * 20 + 1e-6) / 20;
    }
  }
  // Final safety: never exceed the crop-free fit scale.
  s = Math.min(s, maxS);
  const vbW = vw / s;
  const vbH = vh / s;
  return {
    scale: s,
    viewBox: {
      x: content.x + content.w / 2 - vbW / 2,
      y: content.y + content.h / 2 - vbH / 2,
      w: vbW,
      h: vbH,
    },
  };
}

export function rectContains(outer: Rect, inner: Rect, eps = 0.5): boolean {
  return (
    inner.x >= outer.x - eps &&
    inner.y >= outer.y - eps &&
    inner.x + inner.w <= outer.x + outer.w + eps &&
    inner.y + inner.h <= outer.y + outer.h + eps
  );
}

export { NODE_H };
