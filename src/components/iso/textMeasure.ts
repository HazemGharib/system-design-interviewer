/** Canvas-free-safe text width (no palette/loadContent dependency). */

let measureCtx: CanvasRenderingContext2D | null = null;

function getMeasureCtx() {
  if (measureCtx) return measureCtx;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  measureCtx = c.getContext('2d');
  return measureCtx;
}

export function measureTextWidth(text: string, fontSize: number, weight = 600): number {
  const ctx = getMeasureCtx();
  if (!ctx) return text.length * fontSize * 0.55;
  ctx.font = `${weight} ${fontSize}px system-ui, "Noto Sans Arabic", sans-serif`;
  return ctx.measureText(text).width;
}
