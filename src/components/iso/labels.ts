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

/**
 * Place edge-label pills with collision resolution against node boxes and each other.
 */
export function placeLabels(
  candidates: { id: string; text: string; prefer: IsoPt; kind?: IsoLabel['kind'] }[],
  obstacles: { x: number; y: number; w: number; h: number }[],
): IsoLabel[] {
  const placed: IsoLabel[] = [];
  const h = PILL_H;

  for (const c of candidates) {
    if (!c.text) continue;
    const w = measurePillWidth(c.text);
    const hits = (lx: number, ly: number) => {
      const box = { x: lx, y: ly, w, h };
      return obstacles.some(o => overlaps(box, o)) || placed.some(p => overlaps(box, p));
    };

    // Stay close to the edge midpoint — prefer small offsets over floating away.
    let x = c.prefer.x - w / 2;
    let y = c.prefer.y - h / 2 - 10;
    if (hits(x, y)) {
      let found = false;
      const pushes = [8, 14, 20, 28, 36, 46];
      const dirs = [
        [0, -1],
        [0, 1],
        [1, 0],
        [-1, 0],
        [1, -1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ];
      outer: for (const push of pushes) {
        for (const [dx, dy] of dirs) {
          const tx = c.prefer.x - w / 2 + dx * push;
          const ty = c.prefer.y - h / 2 - 10 + dy * push;
          if (!hits(tx, ty)) {
            x = tx;
            y = ty;
            found = true;
            break outer;
          }
        }
      }
      if (!found) {
        // Last resort: keep near prefer, nudge slightly rather than flying off
        x = c.prefer.x - w / 2;
        y = c.prefer.y - h / 2 - 10;
      }
    }
    placed.push({ id: c.id, text: c.text, x, y, w, h, kind: c.kind });
  }
  return placed;
}

/** Hard shadow y+2, rx=10.5 — reference pill geometry. */
export function pillProps(label: IsoLabel) {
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
    textY: label.y + label.h / 2 + PILL_FONT * 0.36,
  };
}
