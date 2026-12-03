/** Animation timings / easings matching designed-to-scale (see docs/iso-reference-notes.md). */

export const PACKET_SPEED = 155;
export const PACKET_SPEED_KIND: Record<string, number> = {
  heavy: 0.7,
  ping: 0.85,
  slow: 0.32,
  fail: 1,
  request: 1,
  response: 0.85,
  message: 1,
  write: 1,
};

export const MAX_DT = 0.05; // 50 ms clamp
export const HOP_DWELL = 0.16;
export const ARROW_INSET = 16;
export const FLOW_SETTLE_ACC = 0.6;

/** Step transition durations (ms). */
export const TWEEN = {
  exit: 420,
  move: 820,
  enter: 680,
  stagger: 130,
  draw: 560,
} as const;

export const ease = {
  inOut: (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  out: (t: number) => 1 - (1 - t) ** 3,
  back: (t: number) => 1 + 2.35 * (t - 1) ** 3 + 1.35 * (t - 1) ** 2,
};

export function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

export function clamp01(t: number) {
  return Math.max(0, Math.min(1, t));
}

/** Heat glow filter σ and fill (overload / queued). */
export const HEAT_GLOW_BLUR = 9;
export const HEAT_FILL = '#f0552f';
