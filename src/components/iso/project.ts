/** Hand-built isometric projection matching designed-to-scale measurements. No WebGL. */

export type IsoPt = { x: number; y: number };
export type Vec3 = { x: number; y: number; z: number };

/** Round like the reference: Math.round(v * 100) / 100 */
export function A(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Screen coords: [14*(x+y), 7*(x-y) − z]
 * z is screen pixels (not scaled by 14).
 */
export function iso(x: number, y: number, z = 0): IsoPt {
  return {
    x: A(14 * (x + y)),
    y: A(7 * (x - y) - z),
  };
}

export function isoV(v: Vec3): IsoPt {
  return iso(v.x, v.y, v.z);
}

export function pts(list: IsoPt[]): string {
  return list.map(p => `${A(p.x)},${A(p.y)}`).join(' ');
}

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

/** Palette keys + exact gradient stop pairs from the reference. */
export type ClayColor =
  | 'orange'
  | 'green'
  | 'blue'
  | 'yellow'
  | 'purple'
  | 'slab'
  | 'store';

export const CLAY: Record<ClayColor, { top: [string, string]; side: [string, string] }> = {
  orange: { top: ['#fee6cc', '#fcd4ad'], side: ['#f9c697', '#f3b47f'] },
  green: { top: ['#e2f2d7', '#d1e9c2'], side: ['#c3e1b2', '#b3d79f'] },
  blue: { top: ['#dfebf9', '#cde0f5'], side: ['#bcd3ef', '#a9c5e8'] },
  yellow: { top: ['#fff3d6', '#fee7b8'], side: ['#fcdb9c', '#f6cd82'] },
  purple: { top: ['#f2eaf9', '#e6dbf4'], side: ['#d9cbef', '#cbbae6'] },
  slab: { top: ['#f7f0e7', '#f0e7dc'], side: ['#ece2d5', '#e3d7c8'] },
  store: { top: ['#f6f1fa', '#ece4f4'], side: ['#e2d8ee', '#d6c9e6'] },
};

export const CELL = 1;
/** Default footprint s=4, height h=46 screen px. */
export const NODE_W = 4;
export const NODE_D = 4;
export const NODE_H = 46;
/** Active lift in screen px (translate −Y). */
export const ACTIVE_LIFT = 10;
export const OUTLINE = '#211e1b';
export const OUTLINE_HARD = '#1c1a17';
export const OUTLINE_W = 1.9;
export const SCENE_BG = '#F7F3EC';
export const GRID_STROKE = '#a8916f';
export const GRID_STROKE_OPACITY = 0.3;
export const GRID_STROKE_W = 0.8;

/** Center stride 7 (LB lesson: servers at −7, 0, 7 with s=4 → edge gap 3). */
export const COL_STRIDE = 7;
export const ROW_STRIDE = 7;

/** Desktop: keep Fit-All from shrinking a block below ~90px iso width. */
export const MIN_NODE_SCREEN_W = 90;

export const CORNER_RADIUS = 9;
export const EDGE_CORNER_R = 9;
export const EDGE_STROKE_W = 1.9;
export const PACKET_SPEED = 155;
export const SHADOW_BLUR = 6.5;
export const SHADOW_OPACITY = 0.26;
export const PILL_RX = 10.5;
export const PILL_H = 21;
export const PILL_STROKE_W = 1.3;
export const PILL_SHADOW_DY = 2;
export const PILL_FONT = 10.5;
export const FIT_SIDE_PAD = 16;
export const MAX_ZOOM = 1.6;
export const ARROW_INSET = 16;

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
 * Quadratic corner rounding matching reference Sr():
 * inset each side by min(r, edgeLen/2), Q through the vertex.
 * `radius` may be a scalar or per-corner array.
 */
export function roundedPolygonPath(
  points: IsoPt[],
  radius: number | number[],
): string {
  const n = points.length;
  if (n < 3) return '';
  const rAt = (i: number) => (Array.isArray(radius) ? radius[i] : radius);
  const inset = (from: IsoPt, to: IsoPt, r: number): IsoPt => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    const t = Math.min(r, len / 2) / len;
    return { x: from.x + dx * t, y: from.y + dy * t };
  };
  let d = '';
  for (let i = 0; i < n; i++) {
    const prev = points[(i - 1 + n) % n];
    const cur = points[i];
    const next = points[(i + 1) % n];
    const ri = rAt(i);
    const p1 = inset(cur, prev, ri);
    const p2 = inset(cur, next, ri);
    d += `${i === 0 ? 'M' : 'L'}${A(p1.x)},${A(p1.y)} Q${A(cur.x)},${A(cur.y)} ${A(p2.x)},${A(p2.y)} `;
  }
  return d + 'Z';
}

/** Reference Gr(): clay block silhouette + face paths. */
export type ClayGeom = {
  outline: IsoPt[];
  sil: string;
  top: string;
  right: string;
  sheen: string;
  bevel: string;
  ty: number;
  /** Top-front-ish apex (NW top in their naming). */
  T: IsoPt;
  Bd: IsoPt;
};

export function clayGeom(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  h: number,
  radius = CORNER_RADIUS,
): ClayGeom {
  const T = iso(x0, y1, h); // NW top (their o)
  const R = iso(x1, y1, h); // NE top
  const B = iso(x1, y0, h); // SE top
  const L = iso(x0, y0, h); // SW top
  const Rd = iso(x1, y1, 0); // NE base
  const Bd = iso(x1, y0, 0); // SE base
  const Ld = iso(x0, y0, 0); // SW base
  const p = Math.max(1, Math.min(radius, h / 2 - 0.5));
  const ty = iso((x0 + x1) / 2, (y0 + y1) / 2, h).y;
  const outline = [T, R, Rd, Bd, Ld, L];
  const sil = roundedPolygonPath(outline, [radius + 1, p, p, radius + 3, p, p]);
  const top = roundedPolygonPath([T, R, B, L], [radius + 1, p, 6, p]);
  const right = roundedPolygonPath([B, R, Rd, Bd], [6, p, p, radius + 3]);
  const sheenPts = [T, R, B, L].map(pt => ({
    x: pt.x,
    y: pt.y - 3 + (pt.y - ty) * -0.25,
  }));
  const sheen = roundedPolygonPath(sheenPts, [radius + 1, p, 6, p]);
  const bevel = roundedPolyline([L, B, R], 8);
  return { outline, sil, top, right, sheen, bevel, ty, T, Bd };
}

/** Open polyline with quadratic fillets (reference Cr). */
export function roundedPolyline(points: IsoPt[], cornerR = EDGE_CORNER_R): string {
  if (points.length < 2) return '';
  let d = `M${A(points[0].x)},${A(points[0].y)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    const next = points[i + 1];
    const len1 = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    const len2 = Math.hypot(next.x - cur.x, next.y - cur.y);
    if (len1 < 0.01 || len2 < 0.01) continue;
    const f = Math.min(cornerR, len1 / 2, len2 / 2);
    const p1 = {
      x: cur.x + ((prev.x - cur.x) / len1) * f,
      y: cur.y + ((prev.y - cur.y) / len1) * f,
    };
    const p2 = {
      x: cur.x + ((next.x - cur.x) / len2) * f,
      y: cur.y + ((next.y - cur.y) / len2) * f,
    };
    d += ` L${A(p1.x)},${A(p1.y)} Q${A(cur.x)},${A(cur.y)} ${A(p2.x)},${A(p2.y)}`;
  }
  const last = points[points.length - 1];
  return d + ` L${A(last.x)},${A(last.y)}`;
}

/** Fat rounded hexagon of a projected box (legacy helper). */
export function roundedBoxSilhouette(
  gx: number,
  gy: number,
  w: number,
  d: number,
  h: number,
  z0: number,
  r = CORNER_RADIUS,
): string {
  return clayGeom(gx, gx + w, gy, gy + d, h + z0, r).sil;
}

/** Flat art on the top face via skew matrix (local units ≈ screen px / 14). */
export function topFaceMatrix(gx: number, gy: number, zTop: number): string {
  const o = iso(gx, gy, zTop);
  return `matrix(1 -0.5 1 0.5 ${o.x} ${o.y})`;
}

/** Contact-shadow vertical offset: min(9, 3 + h*0.15) + lift */
export function shadowOffsetY(h: number, lift = 0): number {
  return Math.min(9, 3 + h * 0.15) + lift;
}

export function shadowOpacity(base: number, lift = 0): number {
  return base * (1 - Math.min(1, lift / 140) * 0.85);
}

/** Painter's depth: draw far (high gx − gy) first. */
export function painterKey(gx: number, gy: number, z = 0): number {
  return gx - gy + z * 0.0001;
}
