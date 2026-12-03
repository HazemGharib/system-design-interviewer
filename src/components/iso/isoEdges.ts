import { iso, NODE_D, NODE_H, NODE_W, type IsoPt } from './project';
import type { IsoNode } from './isoLayout';

/** Clip Manhattan grid path endpoints toward node centers so lines don't pierce footprints. */
export function buildScreenEdgePath(
  from: IsoNode,
  to: IsoNode,
  gridPath: { x: number; y: number }[],
  z = NODE_H * 0.45,
): IsoPt[] {
  if (gridPath.length < 2) {
    const a = iso(from.gx + NODE_W / 2, from.gy + NODE_D / 2, z);
    const b = iso(to.gx + NODE_W / 2, to.gy + NODE_D / 2, z);
    return [a, b];
  }
  const screen = gridPath.map(p => iso(p.x, p.y, z));
  // Inset first/last slightly toward next/prev
  if (screen.length >= 2) {
    screen[0] = insetToward(screen[0], screen[1], 14);
    const last = screen.length - 1;
    screen[last] = insetToward(screen[last], screen[last - 1], 14);
  }
  return screen;
}

function insetToward(from: IsoPt, toward: IsoPt, px: number): IsoPt {
  const dx = toward.x - from.x;
  const dy = toward.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const t = Math.min(0.45, px / len);
  return { x: from.x + dx * t, y: from.y + dy * t };
}

/** SVG path with rounded elbows for iso Manhattan polylines. */
export function roundedPolylinePath(points: IsoPt[], cornerR = 10): string {
  if (points.length < 2) return '';
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)} L ${points[1].x.toFixed(2)} ${points[1].y.toFixed(2)}`;
  }
  const parts: string[] = [`M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    const next = points[i + 1];
    const v1x = prev.x - cur.x;
    const v1y = prev.y - cur.y;
    const v2x = next.x - cur.x;
    const v2y = next.y - cur.y;
    const len1 = Math.hypot(v1x, v1y) || 1;
    const len2 = Math.hypot(v2x, v2y) || 1;
    const r = Math.min(cornerR, len1 * 0.4, len2 * 0.4);
    const p1 = { x: cur.x + (v1x / len1) * r, y: cur.y + (v1y / len1) * r };
    const p2 = { x: cur.x + (v2x / len2) * r, y: cur.y + (v2y / len2) * r };
    parts.push(`L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`);
    parts.push(`Q ${cur.x.toFixed(2)} ${cur.y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`);
  }
  const last = points[points.length - 1];
  parts.push(`L ${last.x.toFixed(2)} ${last.y.toFixed(2)}`);
  return parts.join(' ');
}

export function pathLengthApprox(points: IsoPt[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return len;
}
