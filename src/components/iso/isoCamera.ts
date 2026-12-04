/**
 * Step camera: focus bounds + settled viewBox after the tween.
 * Shared by IsoSolutionScene and viewport tests so they cannot drift.
 */
import {
  FLOOR_PAD,
  floorScreenRect,
  nodeScreenRect,
  computeFitViewBox,
  type IsoFloor,
  type IsoNode,
  type Rect,
} from './isoLayout';
import {
  ACTIVE_LIFT,
  FIT_SIDE_PAD,
  MAX_NODE_SCREEN_W,
  MAX_ZOOM,
  MIN_NODE_SCREEN_W,
  MIN_NODE_SCREEN_W_PHONE,
} from './project';

export type CamPoint = { x: number; y: number };

/** Screen AABB of a node including the active lift used in step focus. */
export function activeNodeScreenBox(n: IsoNode): Rect {
  const r = nodeScreenRect(n);
  return { x: r.x, y: r.y - ACTIVE_LIFT, w: r.w, h: r.h + ACTIVE_LIFT };
}

/**
 * Content bounds the step camera must frame: active nodes + active edge polylines
 * + hugged floors of those nodes. Prefer this over cumulative reveal so Queue (etc.)
 * stays in frame when it is the step's focus.
 */
export function computeStepFocusBounds(opts: {
  nodes: IsoNode[];
  floors: IsoFloor[];
  activeNodeTypes: Set<string> | string[];
  activeEdgePts: CamPoint[];
  extraPts?: CamPoint[];
  pad?: number;
}): Rect | null {
  const activeTypes =
    opts.activeNodeTypes instanceof Set
      ? opts.activeNodeTypes
      : new Set(opts.activeNodeTypes);
  const useList = opts.nodes.filter(n => activeTypes.has(n.type));
  if (!useList.length && !opts.activeEdgePts.length) return null;

  const pad = opts.pad ?? FIT_SIDE_PAD + 36;
  const pts: CamPoint[] = [];
  for (const n of useList) {
    const r = nodeScreenRect(n);
    pts.push(
      { x: r.x, y: r.y - ACTIVE_LIFT - 6 },
      { x: r.x + r.w, y: r.y - ACTIVE_LIFT - 6 },
      { x: r.x, y: r.y + r.h },
      { x: r.x + r.w, y: r.y + r.h },
    );
  }
  for (const f of opts.floors) {
    const visible = f.memberIds
      .map(id => opts.nodes.find(n => n.id === id))
      .filter((n): n is IsoNode => !!n && useList.some(u => u.id === n.id));
    if (!visible.length) continue;
    const gx = Math.min(...visible.map(m => m.gx)) - FLOOR_PAD;
    const gy = Math.min(...visible.map(m => m.gy)) - FLOOR_PAD;
    const w = Math.max(...visible.map(m => m.gx + m.w)) + FLOOR_PAD - gx;
    const d = Math.max(...visible.map(m => m.gy + m.d)) + FLOOR_PAD - gy;
    const r = floorScreenRect({ ...f, gx, gy, w, d });
    pts.push({ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y + r.h });
  }
  pts.push(...opts.activeEdgePts);
  if (opts.extraPts) pts.push(...opts.extraPts);
  if (!pts.length) return null;
  const minX = Math.min(...pts.map(p => p.x)) - pad;
  const minY = Math.min(...pts.map(p => p.y)) - pad;
  const maxX = Math.max(...pts.map(p => p.x)) + pad;
  const maxY = Math.max(...pts.map(p => p.y)) + pad;
  return {
    x: minX,
    y: minY,
    w: Math.max(120, maxX - minX),
    h: Math.max(120, maxY - minY),
  };
}

/**
 * Settled step viewBox after the camera tween — mirrors IsoSolutionScene.applyCamera
 * for non-overview focus (height choice + max-node cap + fit).
 */
export function settleStepViewBox(
  content: Rect,
  vw: number,
  frameH: number,
  opts: { phone?: boolean } = {},
): { viewBox: Rect; scale: number; usedH: number } {
  const phone = !!opts.phone;
  const minPx = phone ? MIN_NODE_SCREEN_W_PHONE : MIN_NODE_SCREEN_W;
  const maxPx = phone ? undefined : MAX_NODE_SCREEN_W;
  const sidePad = FIT_SIDE_PAD + 10;
  let maxH = phone
    ? Math.min(520, frameH)
    : Math.min(1100, Math.max(520, frameH));
  const minH = phone ? 320 : 460;
  const nodeIsoW = 14 * 8;
  const wantPx = maxPx ? Math.min(maxPx, Math.max(minPx, 120)) : minPx;
  const want = wantPx / nodeIsoW;
  const heightForReadable = Math.ceil(content.h * want + sidePad * 2) + 24;
  if (content.w * want <= vw - sidePad * 2) {
    maxH = Math.max(maxH, Math.min(1100, heightForReadable));
  }
  const usedH = Math.ceil(
    Math.max(
      minH,
      Math.min(
        maxH,
        content.h *
          Math.min(
            MAX_ZOOM,
            maxPx ? maxPx / nodeIsoW : MAX_ZOOM,
            (vw - sidePad * 2) / content.w,
            (maxH - sidePad * 2) / content.h,
          ) +
          sidePad * 2,
      ),
    ),
  );
  const refit = computeFitViewBox(content, vw, usedH, {
    overview: false,
    phone,
    sidePad,
    maxZoom: MAX_ZOOM,
    minNodePx: minPx,
    maxNodePx: maxPx,
  });
  return { viewBox: refit.viewBox, scale: refit.scale, usedH };
}

/** True when `inner` is fully inside `outer` with padding (screen px in viewBox space). */
export function viewBoxContainsRect(outer: Rect, inner: Rect, pad = 8): boolean {
  return (
    inner.x >= outer.x + pad &&
    inner.y >= outer.y + pad &&
    inner.x + inner.w <= outer.x + outer.w - pad &&
    inner.y + inner.h <= outer.y + outer.h - pad
  );
}

export function viewBoxContainsPoint(outer: Rect, p: CamPoint, pad = 8): boolean {
  return (
    p.x >= outer.x + pad &&
    p.y >= outer.y + pad &&
    p.x <= outer.x + outer.w - pad &&
    p.y <= outer.y + outer.h - pad
  );
}
