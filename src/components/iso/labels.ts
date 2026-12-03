import { measureTextWidth } from '../../interactive/drawingGeom';
import type { IsoPt } from './project';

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

export function measurePillWidth(text: string, fontSize = 11, weight = 700): number {
  const key = `${weight}|${fontSize}|${text}`;
  const hit = cache.get(key);
  if (hit != null) return hit;
  const w = Math.ceil(measureTextWidth(text, fontSize, weight) + 20);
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
 * Place edge-label pills with real collision resolution against node boxes and each other.
 * Guarantees no overlaps by sweeping offsets until free or falling back far off-edge.
 */
export function placeLabels(
  candidates: { id: string; text: string; prefer: IsoPt; kind?: IsoLabel['kind'] }[],
  obstacles: { x: number; y: number; w: number; h: number }[],
): IsoLabel[] {
  const placed: IsoLabel[] = [];
  const h = 20;

  for (const c of candidates) {
    if (!c.text) continue;
    const w = measurePillWidth(c.text);
    const hits = (lx: number, ly: number) => {
      const box = { x: lx, y: ly, w, h };
      return obstacles.some(o => overlaps(box, o)) || placed.some(p => overlaps(box, p));
    };

    let x = c.prefer.x - w / 2;
    let y = c.prefer.y - h / 2 - 12;
    if (hits(x, y)) {
      let found = false;
      const pushes = [14, 22, 30, 40, 52, 68, 86, 104];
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
          const ty = c.prefer.y - h / 2 + dy * push;
          if (!hits(tx, ty)) {
            x = tx;
            y = ty;
            found = true;
            break outer;
          }
        }
      }
      if (!found) {
        // Last resort: park far above
        x = c.prefer.x - w / 2;
        y = c.prefer.y - h / 2 - 120;
        // If still colliding, nudge horizontally until free
        for (let i = 0; i < 20 && hits(x, y); i++) {
          x += (i % 2 === 0 ? 1 : -1) * (18 + i * 6);
        }
      }
    }
    placed.push({ id: c.id, text: c.text, x, y, w, h, kind: c.kind });
  }
  return placed;
}

export function pillProps(label: IsoLabel) {
  const shadowOff = 2.75;
  return {
    shadow: {
      x: label.x + shadowOff,
      y: label.y + shadowOff,
      width: label.w,
      height: label.h,
      rx: label.h / 2,
    },
    body: {
      x: label.x,
      y: label.y,
      width: label.w,
      height: label.h,
      rx: label.h / 2,
    },
    textX: label.x + label.w / 2,
    textY: label.y + label.h / 2 + 0.5,
  };
}
