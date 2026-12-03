import { measureTextWidth } from '../../interactive/drawingGeom';
import {
  OUTLINE_HARD,
  PILL_FONT,
  PILL_H,
  PILL_RX,
  PILL_SHADOW_DY,
  type IsoPt,
} from './project';

export type IsoLabel = {
  id: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind?: 'edge' | 'floor' | 'alert';
  fontSize?: number;
};

const cache = new Map<string, number>();

/** Width = textWidth + 18 (+15 icon) — matches reference pill padding. */
export function measurePillWidth(text: string, fontSize = PILL_FONT, weight = 700): number {
  const key = `${weight}|${fontSize}|${text}`;
  const hit = cache.get(key);
  if (hit != null) return hit;
  const w = Math.ceil(measureTextWidth(text, fontSize, weight) + 18);
  cache.set(key, w);
  return w;
}

function overlaps(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  pad = 4,
) {
  return !(
    a.x + a.w + pad < b.x ||
    a.x > b.x + b.w + pad ||
    a.y + a.h + pad < b.y ||
    a.y > b.y + b.h + pad
  );
}

function samplePath(pts: IsoPt[], count = 14): IsoPt[] {
  if (!pts.length) return [];
  if (pts.length === 1) return [pts[0]];
  const lens: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    lens.push(lens[i - 1] + Math.hypot(dx, dy));
  }
  const total = lens[lens.length - 1] || 1;
  const out: IsoPt[] = [];
  for (let i = 0; i < count; i++) {
    // Prefer the open middle of the edge — skip the near-endpoint thirds by default.
    const along = (i + 1) / (count + 1);
    const t = 0.28 + along * 0.44; // stay in central ~44% of the stroke
    const target = total * t;
    let j = 1;
    while (j < lens.length && lens[j] < target) j++;
    const a = pts[j - 1];
    const b = pts[Math.min(j, pts.length - 1)];
    const seg = lens[j] - lens[j - 1] || 1;
    const segU = (target - lens[j - 1]) / seg;
    out.push({ x: a.x + (b.x - a.x) * segU, y: a.y + (b.y - a.y) * segU });
  }
  return out;
}

/**
 * Place edge-label pills on the edge segment, colliding with block silhouettes,
 * on-block name text, floors, and each other — never covering a block name.
 */
export function placeLabels(
  candidates: {
    id: string;
    text: string;
    prefer?: IsoPt;
    path?: IsoPt[];
    kind?: IsoLabel['kind'];
  }[],
  obstacles: { x: number; y: number; w: number; h: number }[],
): IsoLabel[] {
  const placed: IsoLabel[] = [];
  const h = PILL_H;

  for (const c of candidates) {
    if (!c.text) continue;
    const w = measurePillWidth(c.text);
    const hits = (lx: number, ly: number) => {
      const box = { x: lx, y: ly, w, h };
      return obstacles.some(o => overlaps(box, o, 6)) || placed.some(p => overlaps(box, p, 4));
    };

    const anchors = c.path?.length
      ? samplePath(c.path, 16)
      : c.prefer
        ? [c.prefer]
        : [];
    if (!anchors.length) continue;

    // Prefer below the stroke (screen +Y) — above lands on block top faces / names.
    const offsets: [number, number][] = [
      [0, 16],
      [0, 24],
      [0, 32],
      [14, 18],
      [-14, 18],
      [0, -18],
      [0, -26],
      [18, 0],
      [-18, 0],
      [22, 22],
      [-22, 22],
      [0, 40],
      [0, -40],
    ];

    let best: { x: number; y: number; score: number } | null = null;
    // Score: prefer mid-path anchors + below-edge offsets.
    for (let ai = 0; ai < anchors.length; ai++) {
      const a = anchors[ai];
      const midBias = 1 - Math.abs(ai / (anchors.length - 1 || 1) - 0.5) * 2;
      for (const [ox, oy] of offsets) {
        const x = a.x - w / 2 + ox;
        const y = a.y - h / 2 + oy;
        if (hits(x, y)) continue;
        const belowBonus = oy > 0 ? 3 : 0;
        const score = midBias * 10 + belowBonus - Math.hypot(ox, oy) * 0.04;
        if (!best || score > best.score) best = { x, y, score };
      }
    }

    if (!best) {
      // Last resort: walk further off the path mid without landing on obstacles.
      const mid = anchors[Math.floor(anchors.length / 2)];
      for (let push = 8; push <= 80 && !best; push += 8) {
        for (const [dx, dy] of [
          [0, -1],
          [0, 1],
          [1, 0],
          [-1, 0],
          [1, -1],
          [-1, -1],
          [1, 1],
          [-1, 1],
        ] as const) {
          const x = mid.x - w / 2 + dx * push;
          const y = mid.y - h / 2 + dy * push;
          if (!hits(x, y)) {
            best = { x, y, score: -push };
            break;
          }
        }
      }
      if (!best) {
        best = { x: mid.x - w / 2, y: mid.y - h / 2 - 36, score: -999 };
      }
    }

    placed.push({ id: c.id, text: c.text, x: best.x, y: best.y, w, h, kind: c.kind });
  }
  return placed;
}

/** Hard shadow y+2, rx=10.5 — reference pill geometry. */
export function pillProps(label: IsoLabel, fontSize = PILL_FONT) {
  const fs = label.fontSize ?? fontSize;
  return {
    shadow: {
      x: label.x,
      y: label.y + PILL_SHADOW_DY,
      width: label.w,
      height: label.h,
      rx: PILL_RX,
      fill: OUTLINE_HARD,
    },
    body: {
      x: label.x,
      y: label.y,
      width: label.w,
      height: label.h,
      rx: PILL_RX,
    },
    textX: label.x + label.w / 2,
    textY: label.y + label.h / 2 + fs * 0.36,
    fontSize: fs,
  };
}
