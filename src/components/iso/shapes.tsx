import type { ReactNode } from 'react';
import type { ComponentType, Lang } from '../../types';
import { paletteLabel } from '../../interactive/palette';
import { measureTextWidth } from '../../interactive/drawingGeom';
import { Glyph } from './glyphs';
import {
  A,
  ACTIVE_LIFT,
  CLAY,
  CLIENT_D,
  CLIENT_H,
  CLIENT_W,
  type ClayColor,
  NODE_D,
  NODE_H,
  NODE_W,
  OUTLINE,
  OUTLINE_HARD,
  OUTLINE_W,
  PILL_FONT,
  PILL_H,
  PILL_RX,
  PILL_SHADOW_DY,
  PILL_STROKE_W,
  SHADOW_OPACITY,
  clayGeom,
  iso,
  roundedPolygonPath,
  shadowOffsetY,
  shadowOpacity,
  silhouetteScreenAABB,
} from './project';

export type IsoShapeKind = 'block' | 'cylinder' | 'queue' | 'client' | 'monitor';

const KIND: Record<ComponentType, IsoShapeKind> = {
  client: 'client',
  lb: 'block',
  cdn: 'block',
  websocket: 'block',
  api: 'block',
  worker: 'block',
  kgs: 'block',
  storage: 'block',
  db: 'cylinder',
  replica: 'cylinder',
  cache: 'block',
  presence: 'block',
  queue: 'queue',
  dlq: 'queue',
  push: 'block',
  router: 'block',
  monitoring: 'monitor',
};

export function clayKey(type: ComponentType): ClayColor {
  switch (type) {
    case 'lb':
    case 'queue':
      return 'orange';
    case 'client':
      return 'green';
    case 'api':
    case 'cdn':
    case 'websocket':
    case 'push':
    case 'router':
      return 'blue';
    case 'worker':
    case 'cache':
    case 'presence':
      return 'green';
    case 'db':
    case 'replica':
      return 'purple';
    case 'storage':
    case 'kgs':
      return 'store';
    case 'dlq':
      return 'orange';
    case 'monitoring':
      return 'slab';
    default:
      return 'blue';
  }
}

/** @deprecated solid fallback — prefer clayKey + CLAY gradients */
export function isoColor(type: ComponentType): string {
  return CLAY[clayKey(type)].side[1];
}

/**
 * Wrap to at most 2 lines; never truncates characters.
 */
export function fitNameLines(
  name: string,
  maxW: number,
  maxSize = 13.5,
  minSize = 10,
): { lines: string[]; fontSize: number } {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return { lines: [''], fontSize: maxSize };

  const tryWrap = (fontSize: number): string[] | null => {
    if (measureTextWidth(name, fontSize, 800) <= maxW) return [name];
    if (words.length === 1) {
      return measureTextWidth(words[0], fontSize, 800) <= maxW ? [words[0]] : null;
    }
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' ');
      const b = words.slice(i).join(' ');
      if (measureTextWidth(a, fontSize, 800) <= maxW && measureTextWidth(b, fontSize, 800) <= maxW) {
        return [a, b];
      }
    }
    return null;
  };

  for (let fs = maxSize; fs >= minSize; fs -= 0.5) {
    const lines = tryWrap(fs);
    if (lines) return { lines, fontSize: fs };
  }
  if (words.length === 1) return { lines: [words[0]], fontSize: minSize };
  const mid = Math.ceil(words.length / 2);
  return {
    lines: [words.slice(0, mid).join(' '), words.slice(mid).join(' ')],
    fontSize: minSize,
  };
}

function contactShadow(sil: string, h: number, lift: number, opacity = SHADOW_OPACITY) {
  const dy = shadowOffsetY(h, lift);
  const op = shadowOpacity(opacity, lift);
  return (
    <path
      d={sil}
      transform={`translate(0 ${A(dy)})`}
      fill="#6b5236"
      opacity={op}
      filter="url(#iso-blur-lg)"
    />
  );
}

function blockShape(
  uid: string,
  gx: number,
  gy: number,
  color: ClayColor,
  opts: {
    w?: number;
    d?: number;
    h?: number;
    lift?: number;
    name?: string;
    type?: ComponentType;
    rtl?: boolean;
    heat?: number;
  },
) {
  const w = opts.w ?? NODE_W;
  const d = opts.d ?? NODE_D;
  const h = opts.h ?? NODE_H;
  const lift = opts.lift ?? 0;
  const heat = opts.heat ?? 0;
  const geom = clayGeom(gx, gx + w, gy, gy + d, h);
  const gid = `g-${uid}`;
  const pal = CLAY[color];
  const cx = geom.T.x;
  const labelY = geom.ty + (w * 14 * 0.5 + h) * 0.4;
  const glyphScale = w >= 6 ? 1.15 : w < 3.5 ? 0.8 : 1;
  const { lines, fontSize } = opts.name
    ? fitNameLines(opts.name, Math.max(48, w * 14 * 0.85), 13.5, 10)
    : { lines: [] as string[], fontSize: 13.5 };

  return (
    <g key={uid} className="iso-node-shape">
      {contactShadow(geom.sil, h, lift)}
      <g transform={lift ? `translate(0 ${A(-lift)})` : undefined}>
        <defs>
          <linearGradient id={`${gid}-top`} x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0" stopColor={pal.top[0]} />
            <stop offset="1" stopColor={pal.top[1]} />
          </linearGradient>
          <linearGradient id={`${gid}-side`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={pal.side[0]} />
            <stop offset="1" stopColor={pal.side[1]} />
          </linearGradient>
        </defs>
        {heat > 0.01 && (
          <g className="iso-pulse">
            <path d={geom.sil} fill="#f0552f" opacity={heat * 0.7} filter="url(#iso-glow)" />
          </g>
        )}
        <path d={geom.sil} fill={`url(#${gid}-side)`} />
        <path d={geom.right} fill="#3a2a14" opacity={0.05} />
        <path d={geom.top} fill={`url(#${gid}-top)`} />
        <path d={geom.sheen} fill="#fff" opacity={0.22} filter="url(#iso-blur-sm)" />
        <path
          d={geom.bevel}
          transform="translate(0 1.4)"
          fill="none"
          stroke="#fff"
          strokeOpacity={0.75}
          strokeWidth={1.6}
          strokeLinecap="round"
        />
        <path
          d={geom.bevel}
          transform="translate(0 3.4)"
          fill="none"
          stroke="#5a4123"
          strokeOpacity={0.07}
          strokeWidth={2.4}
          strokeLinecap="round"
        />
        {heat > 0.01 && <path d={geom.sil} fill="#f0552f" opacity={heat * 0.3} />}
        <path d={geom.sil} fill="none" stroke={OUTLINE} strokeWidth={OUTLINE_W} strokeLinejoin="round" />
        {opts.type && (
          <g transform={`translate(${A(cx)} ${A(geom.ty - (lines.length ? 1 : -2))}) scale(${glyphScale})`}>
            <g transform="translate(-12, -12)">
              <Glyph type={opts.type} size={24} />
            </g>
          </g>
        )}
        {lines.length === 1 && (
          <text
            x={cx}
            y={labelY + 4.5}
            textAnchor="middle"
            fontSize={fontSize}
            fontWeight={800}
            fontFamily='ui-sans-serif, system-ui, "Segoe UI", "Noto Sans Arabic", sans-serif'
            fill={OUTLINE}
            direction={opts.rtl ? 'rtl' : 'ltr'}
            unicodeBidi="isolate"
            style={{ pointerEvents: 'none' }}
          >
            {lines[0]}
          </text>
        )}
        {lines.length >= 2 &&
          lines.map((line, i) => (
            <text
              key={i}
              x={cx}
              y={labelY + (i === 0 ? -3.5 : 12)}
              textAnchor="middle"
              fontSize={Math.min(fontSize, 13)}
              fontWeight={800}
              fontFamily='ui-sans-serif, system-ui, "Segoe UI", "Noto Sans Arabic", sans-serif'
              fill={OUTLINE}
              direction={opts.rtl ? 'rtl' : 'ltr'}
              unicodeBidi="isolate"
              style={{ pointerEvents: 'none' }}
            >
              {line}
            </text>
          ))}
      </g>
    </g>
  );
}

function cylinderShape(
  uid: string,
  gx: number,
  gy: number,
  color: ClayColor,
  lift: number,
  name: string,
  type: ComponentType,
  rtl: boolean,
) {
  const w = NODE_W;
  const d = NODE_D;
  const h = NODE_H * 1.05;
  const midB = iso(gx + w / 2, gy + d / 2, 0);
  const midT = iso(gx + w / 2, gy + d / 2, h);
  const midBand = iso(gx + w / 2, gy + d / 2, h * 0.4);
  const rx = (w * 14) / 2;
  const ry = rx * 0.42;
  const pal = CLAY[color];
  const gid = `cyl-${uid}`;
  const { lines, fontSize } = fitNameLines(name, 60, 13.5, 10);
  const sil = `M ${midB.x - rx} ${midB.y}
    L ${midB.x - rx} ${midT.y}
    A ${rx} ${ry} 0 0 0 ${midB.x + rx} ${midT.y}
    L ${midB.x + rx} ${midB.y}
    A ${rx} ${ry} 0 0 1 ${midB.x - rx} ${midB.y} Z`;

  return (
    <g key={uid} className="iso-node-shape">
      {contactShadow(
        roundedPolygonPath(
          [
            iso(gx, gy + d, 0),
            iso(gx + w, gy + d, 0),
            iso(gx + w, gy, 0),
            iso(gx, gy, 0),
          ],
          9,
        ),
        h,
        lift,
      )}
      <g transform={lift ? `translate(0 ${A(-lift)})` : undefined}>
        <defs>
          <linearGradient id={`${gid}-body`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff" stopOpacity={0} />
            <stop offset="0.3" stopColor="#fff" stopOpacity={0.35} />
            <stop offset="0.55" stopColor="#fff" stopOpacity={0.05} />
            <stop offset="1" stopColor="#4b2f6b" stopOpacity={0.08} />
          </linearGradient>
          <linearGradient id={`${gid}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={pal.side[0]} />
            <stop offset="1" stopColor={pal.side[1]} />
          </linearGradient>
        </defs>
        <path d={sil} fill={`url(#${gid}-fill)`} stroke={OUTLINE} strokeWidth={OUTLINE_W} />
        <path d={sil} fill={`url(#${gid}-body)`} />
        <ellipse cx={midBand.x} cy={midBand.y} rx={rx} ry={ry} fill="none" stroke={OUTLINE} strokeWidth={1.2} opacity={0.35} />
        <ellipse cx={midT.x} cy={midT.y} rx={rx} ry={ry} fill={pal.top[0]} stroke={OUTLINE} strokeWidth={OUTLINE_W} />
        <ellipse cx={midT.x} cy={midT.y} rx={rx * 0.5} ry={ry * 0.5} fill="#fff" opacity={0.22} />
        <g transform={`translate(${midT.x - 12}, ${midT.y - 12})`}>
          <Glyph type={type} size={24} />
        </g>
        {lines.map((line, i) => (
          <text
            key={i}
            x={midB.x}
            y={(midB.y + midT.y) / 2 - ((lines.length - 1) * (fontSize + 2)) / 2 + i * (fontSize + 2)}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={fontSize}
            fontWeight={800}
            fontFamily='ui-sans-serif, system-ui, "Segoe UI", "Noto Sans Arabic", sans-serif'
            fill={OUTLINE}
            direction={rtl ? 'rtl' : 'ltr'}
            unicodeBidi="isolate"
            style={{ pointerEvents: 'none' }}
          >
            {line}
          </text>
        ))}
      </g>
    </g>
  );
}

function queueShape(
  uid: string,
  gx: number,
  gy: number,
  color: ClayColor,
  lift: number,
  danger: boolean,
  name: string,
  type: ComponentType,
  rtl: boolean,
) {
  const h = NODE_H * 0.75;
  const base = blockShape(uid, gx, gy, color, { h, lift, name, type, rtl });
  const chips = [0.8, 1.8, 2.8].map((ox, i) => {
    const p = iso(gx + ox, gy + NODE_D * 0.35, h + 4);
    return (
      <rect
        key={`${uid}-chip-${i}`}
        x={p.x - 9}
        y={p.y - 5 - lift}
        width={18}
        height={10}
        rx={2.5}
        fill={danger ? '#f8d5cf' : '#fbe5bd'}
        stroke={OUTLINE}
        strokeWidth={1.4}
      />
    );
  });
  return (
    <g key={uid}>
      {base}
      {chips}
    </g>
  );
}

/** Reference crowd palette + iso spacing (ei=1.75). */
const CROWD_COLORS = ['#F3B47F', '#A9C5E8', '#B3D79F', '#CBBAE6', '#F6CD82'] as const;
const CROWD_STEP = 1.75;
const CROWD_COUNT = 15;

function crowdHash(i: number, j: number) {
  const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function clientShape(uid: string, gx: number, gy: number, lift: number, name: string, rtl: boolean) {
  // Raised users platform = reference We (9×6, h=10, radius 8)
  const w = CLIENT_W;
  const d = CLIENT_D;
  const slabH = CLIENT_H;
  const geom = clayGeom(gx, gx + w, gy, gy + d, slabH, 8);

  // Iso grid of people: half-extents inset 0.85, step 1.75 → ~5×3 = 15 figures
  const cx = gx + w / 2;
  const cy = gy + d / 2;
  // (extent/2 − 0.85) / 1.75 → floor → half-count along each iso axis
  const oi = Math.floor((w / 2 - 0.85) / CROWD_STEP);
  const oj = Math.floor((d / 2 - 0.85) / CROWD_STEP);
  type Person = { i: number; j: number; key: number; a: number; color: string };
  const slots: Person[] = [];
  for (let i = -oi; i <= oi; i++) {
    for (let j = -oj; j <= oj; j++) {
      slots.push({
        i,
        j,
        key: Math.abs(i) + crowdHash(i, j) * 1.6,
        a: 1,
        color: CROWD_COLORS[Math.abs(i * 3 + j * 7) % CROWD_COLORS.length],
      });
    }
  }
  slots.sort((a, b) => a.key - b.key);
  const visible = slots
    .map((s, n) => ({ ...s, a: Math.max(0, Math.min(1, CROWD_COUNT - n)) }))
    .filter(s => s.a > 0.01)
    // Painter order: back rows first (i − j descending → far first)
    .sort((a, b) => a.i - a.j - (b.i - b.j));

  const { lines, fontSize } = fitNameLines(name || 'Users', 90, 10.5, 10);
  // Label just below the platform silhouette — never floating away or over figures
  const sil = silhouetteScreenAABB(gx, gy, w, d, slabH);
  const tw = Math.max(...lines.map(l => measureTextWidth(l, fontSize, 700))) + 18 + 15;
  const labelAt = { x: sil.x + sil.w / 2, y: sil.y + sil.h + 8 };
  const pillY = labelAt.y;

  return (
    <g key={uid} className="iso-node-shape">
      {contactShadow(geom.sil, slabH, lift, 0.2)}
      <g transform={lift ? `translate(0 ${A(-lift)})` : undefined}>
        <defs>
          <linearGradient id={`slab-${uid}-top`} x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0" stopColor={CLAY.slab.top[0]} />
            <stop offset="1" stopColor={CLAY.slab.top[1]} />
          </linearGradient>
          <linearGradient id={`slab-${uid}-side`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={CLAY.slab.side[0]} />
            <stop offset="1" stopColor={CLAY.slab.side[1]} />
          </linearGradient>
        </defs>
        <path d={geom.sil} fill={`url(#slab-${uid}-side)`} />
        <path d={geom.right} fill="#3a2a14" opacity={0.05} />
        <path d={geom.top} fill={`url(#slab-${uid}-top)`} />
        <path d={geom.sil} fill="none" stroke="#3b3631" strokeWidth={1.5} strokeLinejoin="round" />
        {visible.map((p, idx) => {
          const feet = iso(cx + p.i * CROWD_STEP, cy + p.j * CROWD_STEP, slabH);
          // scale = (0.35 + 0.65*a) * 1.3 — full opacity → 1.3
          const s = (0.35 + 0.65 * p.a) * 1.3;
          const dy = (1 - p.a) * 10;
          return (
            <g
              key={`${uid}-p${idx}`}
              opacity={p.a}
              transform={`translate(${A(feet.x)} ${A(feet.y - dy)}) scale(${A(s)})`}
            >
              <ellipse cx={0} cy={0} rx={5.6} ry={2.8} fill="#6b5236" opacity={0.18} />
              <path
                d="M-5.2,0 V-9 A5.2,5.2 0 0 1 5.2,-9 V0 A5.2,2.4 0 0 1 -5.2,0 Z"
                fill={p.color}
                stroke={OUTLINE}
                strokeWidth={1.25}
              />
              <circle cx={0} cy={-17.6} r={4.3} fill="#fdf6ec" stroke={OUTLINE} strokeWidth={1.25} />
            </g>
          );
        })}
        <g className="pill">
          <rect
            x={labelAt.x - tw / 2}
            y={pillY - PILL_H / 2 + PILL_SHADOW_DY}
            width={tw}
            height={PILL_H}
            rx={PILL_RX}
            fill={OUTLINE_HARD}
          />
          <rect
            x={labelAt.x - tw / 2}
            y={pillY - PILL_H / 2}
            width={tw}
            height={PILL_H}
            rx={PILL_RX}
            fill="#fbf6ef"
            stroke={OUTLINE}
            strokeWidth={PILL_STROKE_W}
          />
          {lines.map((line, i) => (
            <text
              key={i}
              x={labelAt.x}
              y={pillY + fontSize * 0.36 + (i - (lines.length - 1) / 2) * Math.round(fontSize * 1.3)}
              textAnchor="middle"
              fontSize={fontSize}
              fontWeight={700}
              fontFamily='ui-sans-serif, system-ui, "Segoe UI", "Noto Sans Arabic", sans-serif'
              fill={OUTLINE}
              direction={rtl ? 'rtl' : 'ltr'}
              unicodeBidi="isolate"
            >
              {line}
            </text>
          ))}
        </g>
      </g>
    </g>
  );
}

function monitorShape(
  uid: string,
  gx: number,
  gy: number,
  color: ClayColor,
  lift: number,
  name: string,
  type: ComponentType,
  rtl: boolean,
) {
  return blockShape(uid, gx, gy, color, { lift, name, type, rtl });
}

export function renderIsoNode(opts: {
  id: string;
  type: ComponentType;
  gx: number;
  gy: number;
  active: boolean;
  dimmed: boolean;
  lang: Lang;
  /** Overload / queued glow 0..1 (reference heat). */
  heat?: number;
  /** Extra enter/exit lift in screen px (reference enter back-ease). */
  enterLift?: number;
  /** Override opacity (step reveal / dim). */
  opacity?: number;
}): ReactNode {
  const { id, type, gx, gy, active, dimmed, lang } = opts;
  const lift = (active ? ACTIVE_LIFT : 0) + (opts.enterLift ?? 0);
  const heat = opts.heat ?? (active ? 0.35 : 0);
  const color = clayKey(type);
  const kind = KIND[type];
  const name = paletteLabel(type, lang);
  const opacity = opts.opacity ?? (dimmed ? 0.32 : 1);
  const rtl = lang === 'ar';

  let body: ReactNode;
  switch (kind) {
    case 'cylinder':
      body = cylinderShape(id, gx, gy, color, lift, name, type, rtl);
      break;
    case 'queue':
      body = queueShape(id, gx, gy, color, lift, type === 'dlq', name, type, rtl);
      break;
    case 'client':
      body = clientShape(id, gx, gy, lift, name, rtl);
      break;
    case 'monitor':
      body = monitorShape(id, gx, gy, color, lift, name, type, rtl);
      break;
    default:
      body = blockShape(id, gx, gy, color, { lift, name, type, rtl, heat });
  }

  return (
    <g key={id} className={`iso-node${active ? ' is-active' : ''}`} opacity={opacity} data-node-id={id}>
      {body}
    </g>
  );
}

/** Raised container platform — slab palette, h≈10. */
export function renderFloorSlab(opts: {
  id: string;
  gx: number;
  gy: number;
  w: number;
  d: number;
  label: string;
  rtl: boolean;
  fontScale?: number;
}): ReactNode {
  const { id, gx, gy, w, d, label, rtl } = opts;
  const fontScale = opts.fontScale ?? 1;
  const fontSize = PILL_FONT * fontScale;
  const pillH = PILL_H * fontScale;
  const h = 10;
  const geom = clayGeom(gx, gx + w, gy, gy + d, h, 8);
  // Title just below the platform silhouette so it never covers a member block
  const sil = silhouetteScreenAABB(gx, gy, w, d, h);
  const title = { x: sil.x + sil.w / 2, y: sil.y + sil.h + 8 };
  const tw = label ? Math.min(220 * fontScale, measureTextWidth(label, fontSize, 700) + 18 * fontScale) : 0;
  const pillY = title.y;
  return (
    <g key={id} className="iso-floor" data-floor-id={id}>
      {contactShadow(geom.sil, h, 0, 0.2)}
      <defs>
        <linearGradient id={`floor-${id}-top`} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor={CLAY.slab.top[0]} />
          <stop offset="1" stopColor={CLAY.slab.top[1]} />
        </linearGradient>
        <linearGradient id={`floor-${id}-side`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={CLAY.slab.side[0]} />
          <stop offset="1" stopColor={CLAY.slab.side[1]} />
        </linearGradient>
      </defs>
      <path d={geom.sil} fill={`url(#floor-${id}-side)`} />
      <path d={geom.right} fill="#3a2a14" opacity={0.05} />
      <path d={geom.top} fill={`url(#floor-${id}-top)`} />
      <path d={geom.sil} fill="none" stroke="#3b3631" strokeWidth={1.5} strokeLinejoin="round" />
      {label ? (
        <g className="pill">
          <rect
            x={title.x - tw / 2}
            y={pillY + PILL_SHADOW_DY}
            width={tw}
            height={pillH}
            rx={PILL_RX * fontScale}
            fill={OUTLINE_HARD}
          />
          <rect
            x={title.x - tw / 2}
            y={pillY}
            width={tw}
            height={pillH}
            rx={PILL_RX * fontScale}
            fill="#fbf6ef"
            stroke={OUTLINE}
            strokeWidth={PILL_STROKE_W}
          />
          <text
            x={title.x}
            y={pillY + pillH / 2 + fontSize * 0.36}
            textAnchor="middle"
            fontSize={fontSize}
            fontWeight={700}
            fontFamily='ui-sans-serif, system-ui, "Segoe UI", "Noto Sans Arabic", sans-serif'
            fill={OUTLINE}
            direction={rtl ? 'rtl' : 'ltr'}
            unicodeBidi="isolate"
            style={{ pointerEvents: 'none' }}
          >
            {label}
          </text>
        </g>
      ) : null}
    </g>
  );
}

export { KIND };
export { shade } from './project';
