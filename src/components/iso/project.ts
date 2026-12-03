/** Hand-built isometric projection (2:1 grid). No WebGL / three.js. */

export type IsoPt = { x: number; y: number };
export type Vec3 = { x: number; y: number; z: number };

/** Screen coords: iso(x,y,z)=[14*(x+y), 7*(x-y)-z] */
export function iso(x: number, y: number, z = 0): IsoPt {
  return {
    x: 14 * (x + y),
    y: 7 * (x - y) - z,
  };
}

export function isoV(v: Vec3): IsoPt {
  return iso(v.x, v.y, v.z);
}

export function pts(list: IsoPt[]): string {
  return list.map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
}

/** Lighten / darken hex color. */
export function shade(hex: string, amount: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return hex;
  const r = Math.min(255, Math.max(0, ((n >> 16) & 255) + amount));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 255) + amount));
  const b = Math.min(255, Math.max(0, (n & 255) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

/** Soften a saturated hex toward cream/white for clay pastels. */
export function pastelize(hex: string, toward = 0.42): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return hex;
  const mix = (c: number) => Math.round(c + (255 - c) * toward);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

/** Projected axis-aligned box corners (bottom + top). */
export function boxCorners(gx: number, gy: number, w: number, d: number, h: number, z0 = 0) {
  const b000 = iso(gx, gy, z0);
  const b100 = iso(gx + w, gy, z0);
  const b010 = iso(gx, gy + d, z0);
  const b110 = iso(gx + w, gy + d, z0);
  const t000 = iso(gx, gy, z0 + h);
  const t100 = iso(gx + w, gy, z0 + h);
  const t010 = iso(gx, gy + d, z0 + h);
  const t110 = iso(gx + w, gy + d, z0 + h);
  return { b000, b100, b010, b110, t000, t100, t010, t110 };
}

/**
 * Rounded silhouette path for a projected box (hexagon outline with soft corners).
 * Corner radius is in screen pixels along each edge.
 */
export function roundedBoxSilhouette(
  gx: number,
  gy: number,
  w: number,
  d: number,
  h: number,
  z0: number,
  r = 5.5,
): string {
  // Clockwise hexagon silhouette: left-bottom → front → right-bottom → right-top → back-top → left-top
  const c = boxCorners(gx, gy, w, d, h, z0);
  const ring: IsoPt[] = [c.b010, c.b000, c.b100, c.t100, c.t110, c.t010];
  return roundedPolygonPath(ring, r);
}

/** Build an SVG path for a closed polygon with quadratic rounded corners. */
export function roundedPolygonPath(points: IsoPt[], radius: number): string {
  const n = points.length;
  if (n < 3) return '';
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const cur = points[i];
    const next = points[(i + 1) % n];
    const v1x = prev.x - cur.x;
    const v1y = prev.y - cur.y;
    const v2x = next.x - cur.x;
    const v2y = next.y - cur.y;
    const len1 = Math.hypot(v1x, v1y) || 1;
    const len2 = Math.hypot(v2x, v2y) || 1;
    const r1 = Math.min(radius, len1 * 0.42);
    const r2 = Math.min(radius, len2 * 0.42);
    const p1 = { x: cur.x + (v1x / len1) * r1, y: cur.y + (v1y / len1) * r1 };
    const p2 = { x: cur.x + (v2x / len2) * r2, y: cur.y + (v2y / len2) * r2 };
    if (i === 0) parts.push(`M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`);
    else parts.push(`L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`);
    parts.push(`Q ${cur.x.toFixed(2)} ${cur.y.toFixed(2)} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

/** Flat art on the top face via approximate skew matrix around a top-face origin. */
export function topFaceMatrix(gx: number, gy: number, zTop: number): string {
  const o = iso(gx, gy, zTop);
  const u = iso(gx + 1, gy, zTop);
  const v = iso(gx, gy + 1, zTop);
  const a = u.x - o.x;
  const b = u.y - o.y;
  const c = v.x - o.x;
  const d = v.y - o.y;
  return `matrix(${a / 14},${b / 14},${c / 14},${d / 14},${o.x},${o.y})`;
}

/** Front-face matrix (left+right vertical plane approx) for monospace labels on the “wall”. */
export function frontFaceMatrix(gx: number, gy: number, z0: number, h: number): string {
  // Place text on the front-left vertical face midpoint, skewed to match iso
  const o = iso(gx, gy + 0.15, z0 + h * 0.35);
  const u = iso(gx + 1, gy + 0.15, z0 + h * 0.35); // +x along front
  const v = iso(gx, gy + 0.15, z0 + h * 0.35 + 1); // +z up (screen -y)
  const a = u.x - o.x;
  const b = u.y - o.y;
  const c = v.x - o.x;
  const d = v.y - o.y;
  return `matrix(${a / 14},${b / 14},${c / 14},${d / 14},${o.x},${o.y})`;
}

export function painterKey(gx: number, gy: number, z = 0): number {
  return gx - gy + z * 0.01;
}

export const CELL = 1;
export const NODE_W = 2.45;
export const NODE_D = 2.45;
export const NODE_H = 2.15;
export const ACTIVE_LIFT = 0.7;
export const OUTLINE = '#2A2622';
export const OUTLINE_W = 2.45;
export const SCENE_BG = '#F7F3EC';
export const GRID_STROKE = '#E4DDD1';
