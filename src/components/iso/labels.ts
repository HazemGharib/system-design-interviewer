import { measureTextWidth } from '../../interactive/drawingGeom';
import type { IsoPt } from './project';

export type IsoLabel = {
  id: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind?: 'node' | 'edge' | 'floor' | 'alert';
};

const cache = new Map<string, number>();

export function measurePillWidth(text: string, fontSize = 11, weight = 700): number {
  const key = `${weight}|${fontSize}|${text}`;
  const hit = cache.get(key);
  if (hit != null) return hit;
  const w = Math.ceil(measureTextWidth(text, fontSize, weight) + 18);
  cache.set(key, w);
  return w;
}

/** Simple collision avoidance: nudge labels that overlap boxes or each other. */
export function placeLabels(
  candidates: { id: string; text: string; prefer: IsoPt; kind?: IsoLabel['kind'] }[],
  obstacles: { x: number; y: number; w: number; h: number }[],
): IsoLabel[] {
  const placed: IsoLabel[] = [];
  const h = 20;

  for (const c of candidates) {
    if (!c.text) continue;
    const w = measurePillWidth(c.text);
    let x = c.prefer.x - w / 2;
    let y = c.prefer.y - h / 2;
    const hits = (lx: number, ly: number) => {
      const box = { x: lx, y: ly, w, h };
      const collide = (o: { x: number; y: number; w: number; h: number }) =>
        !(box.x + box.w < o.x || box.x > o.x + o.w || box.y + box.h < o.y || box.y > o.y + o.h);
      return obstacles.some(collide) || placed.some(p => collide(p));
    };
    if (hits(x, y)) {
      let found = false;
      for (const push of [16, 28, 40, 56, 72]) {
        const tries = [
          { x: c.prefer.x - w / 2, y: c.prefer.y - h / 2 - push },
          { x: c.prefer.x - w / 2, y: c.prefer.y - h / 2 + push },
          { x: c.prefer.x - w / 2 + push, y: c.prefer.y - h / 2 },
          { x: c.prefer.x - w / 2 - push, y: c.prefer.y - h / 2 },
        ];
        const free = tries.find(t => !hits(t.x, t.y));
        if (free) {
          x = free.x;
          y = free.y;
          found = true;
          break;
        }
      }
      if (!found) {
        y -= 64;
      }
    }
    placed.push({ id: c.id, text: c.text, x, y, w, h, kind: c.kind });
  }
  return placed;
}

/** Hard-offset shadow pill (white fill, dark outline, solid shadow copy). */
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
