import { EDGE_CORNER_R, NODE_D, NODE_H, NODE_W, iso, roundedPolyline, type IsoPt } from './project';
import type { IsoNode } from './isoLayout';

/**
 * Clip Manhattan grid path endpoints to the facing sides of cube footprints
 * so arrows land on the target face, not through the center.
 * Edge travel height ≈ mid-block (h/2 screen px).
 */
export function buildScreenEdgePath(
  from: IsoNode,
  to: IsoNode,
  gridPath: { x: number; y: number }[],
  z = NODE_H * 0.5,
): IsoPt[] {
  if (gridPath.length < 2) {
    return faceToFace(from, to, z);
  }

  const path = gridPath.map(p => ({ ...p }));
  const n = path.length;

  const d0x = path[1].x - path[0].x;
  const d0y = path[1].y - path[0].y;
  path[0] = exitPoint(from, d0x, d0y);

  const dNx = path[n - 1].x - path[n - 2].x;
  const dNy = path[n - 1].y - path[n - 2].y;
  path[n - 1] = enterPoint(to, dNx, dNy);

  return path.map(p => iso(p.x, p.y, z));
}

function exitPoint(node: IsoNode, dx: number, dy: number) {
  const cx = node.gx + NODE_W / 2;
  const cy = node.gy + NODE_D / 2;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { x: cx + Math.sign(dx || 1) * (NODE_W / 2), y: cy };
  }
  return { x: cx, y: cy + Math.sign(dy || 1) * (NODE_D / 2) };
}

function enterPoint(node: IsoNode, dx: number, dy: number) {
  const cx = node.gx + NODE_W / 2;
  const cy = node.gy + NODE_D / 2;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return { x: cx - Math.sign(dx || 1) * (NODE_W / 2), y: cy };
  }
  return { x: cx, y: cy - Math.sign(dy || 1) * (NODE_D / 2) };
}

function faceToFace(from: IsoNode, to: IsoNode, z: number): IsoPt[] {
  const dx = to.gx - from.gx;
  const dy = to.gy - from.gy;
  const a = exitPoint(from, dx, dy);
  const b = enterPoint(to, dx, dy);
  return [iso(a.x, a.y, z), iso(b.x, b.y, z)];
}

/** SVG path with rounded elbows — reference corner radius 9. */
export function roundedPolylinePath(points: IsoPt[], cornerR = EDGE_CORNER_R): string {
  return roundedPolyline(points, cornerR);
}

export function pathLengthApprox(points: IsoPt[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return len;
}
