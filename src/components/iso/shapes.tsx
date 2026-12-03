import type { ReactNode } from 'react';
import type { ComponentType, Lang } from '../../types';
import { paletteLabel } from '../../interactive/palette';
import { measureTextWidth } from '../../interactive/drawingGeom';
import { Glyph } from './glyphs';
import {
  ACTIVE_LIFT,
  NODE_D,
  NODE_H,
  NODE_W,
  OUTLINE,
  OUTLINE_W,
  boxCorners,
  iso,
  pts,
  roundedBoxSilhouette,
  roundedPolygonPath,
  shade,
  topFaceMatrix,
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

/** Soft clay pastels — own palette, designed-to-scale feel. */
export function isoColor(type: ComponentType): string {
  switch (type) {
    case 'lb':
      return '#F0B57A';
    case 'client':
      return '#7DC8B8';
    case 'api':
    case 'cdn':
      return '#9EC4E0';
    case 'worker':
      return '#9DD4B0';
    case 'cache':
    case 'presence':
      return '#8FCB9B';
    case 'db':
    case 'replica':
      return '#B5A0D0';
    case 'queue':
      return '#E8A86A';
    case 'dlq':
      return '#D98989';
    case 'storage':
      return '#A8B4C4';
    case 'monitoring':
      return '#8A9BAA';
    case 'websocket':
    case 'push':
      return '#7EB6C9';
    case 'kgs':
      return '#C4A882';
    case 'router':
      return '#A8B4C4';
    default:
      return '#9EC4E0';
  }
}

function contactShadow(cx: number, cy: number, rx: number, ry: number, uid: string) {
  return (
    <ellipse
      key={`${uid}-sh`}
      cx={cx}
      cy={cy}
      rx={rx}
      ry={ry}
      fill="#1A1814"
      opacity={0.28}
      filter="url(#iso-blur)"
    />
  );
}

function wrapName(name: string, maxW: number, fontSize: number): string[] {
  if (measureTextWidth(name, fontSize, 800) <= maxW) return [name];
  const words = name.split(/\s+/);
  if (words.length === 1) {
    let cut = name;
    while (cut.length > 2 && measureTextWidth(`${cut}…`, fontSize, 800) > maxW) cut = cut.slice(0, -1);
    return [`${cut}…`];
  }
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const trial = cur ? `${cur} ${w}` : w;
    if (measureTextWidth(trial, fontSize, 800) <= maxW) cur = trial;
    else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= 1) break;
    }
  }
  if (lines.length < 2 && cur) lines.push(cur);
  return lines.slice(0, 2);
}

function blockShape(
  uid: string,
  gx: number,
  gy: number,
  color: string,
  opts: {
    w?: number;
    d?: number;
    h?: number;
    z0?: number;
    name?: string;
    type?: ComponentType;
    sheen?: boolean;
    rtl?: boolean;
  },
) {
  const w = opts.w ?? NODE_W;
  const d = opts.d ?? NODE_D;
  const h = opts.h ?? NODE_H;
  const z0 = opts.z0 ?? 0;
  const c = boxCorners(gx, gy, w, d, h, z0);
  const topFill = shade(color, 46);
  const leftFill = shade(color, -2);
  const rightFill = shade(color, -32);
  const mid = iso(gx + w / 2, gy + d / 2, z0);
  const sil = roundedBoxSilhouette(gx, gy, w, d, h, z0, 8);
  const topPath = roundedPolygonPath([c.t000, c.t100, c.t110, c.t010], 7);
  const leftPath = roundedPolygonPath([c.b000, c.b010, c.t010, c.t000], 6);
  const rightPath = roundedPolygonPath([c.b000, c.b100, c.t100, c.t000], 6);
  const gid = `g-${uid}`;
  const name = opts.name || '';
  const lines = name ? wrapName(name, 44, 12) : [];

  return (
    <g key={uid} className="iso-node-shape">
      {contactShadow(mid.x, mid.y + 12, 38, 16, uid)}
      <defs>
        <linearGradient id={`${gid}-left`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={shade(leftFill, 16)} />
          <stop offset="100%" stopColor={shade(leftFill, -8)} />
        </linearGradient>
        <linearGradient id={`${gid}-right`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={shade(rightFill, 12)} />
          <stop offset="100%" stopColor={shade(rightFill, -12)} />
        </linearGradient>
        <linearGradient id={`${gid}-top`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={shade(topFill, 26)} />
          <stop offset="50%" stopColor={topFill} />
          <stop offset="100%" stopColor={shade(topFill, -10)} />
        </linearGradient>
      </defs>
      <path d={sil} fill={rightFill} stroke={OUTLINE} strokeWidth={OUTLINE_W} strokeLinejoin="round" />
      <path d={leftPath} fill={`url(#${gid}-left)`} stroke={OUTLINE} strokeWidth={1.7} strokeLinejoin="round" />
      <path d={rightPath} fill={`url(#${gid}-right)`} stroke={OUTLINE} strokeWidth={1.7} strokeLinejoin="round" />
      <path d={topPath} fill={`url(#${gid}-top)`} stroke={OUTLINE} strokeWidth={1.9} strokeLinejoin="round" />
      {opts.sheen !== false && (
        <path
          d={roundedPolygonPath(
            [
              c.t000,
              iso(gx + w * 0.4, gy, z0 + h),
              iso(gx + w * 0.4, gy + d * 0.5, z0 + h),
              iso(gx, gy + d * 0.5, z0 + h),
            ],
            4.5,
          )}
          fill="#ffffff"
          opacity={0.34}
        />
      )}
      <polyline
        points={pts([iso(gx + 0.15, gy, z0 + h), c.t100])}
        fill="none"
        stroke="#fff"
        strokeOpacity={0.55}
        strokeWidth={1.8}
        strokeLinecap="round"
      />
      <polyline
        points={pts([c.t000, iso(gx, gy + d - 0.15, z0 + h)])}
        fill="none"
        stroke="#fff"
        strokeOpacity={0.32}
        strokeWidth={1.4}
        strokeLinecap="round"
      />
      {/* Glyph on top face (skewed); name upright on front face for legibility */}
      {opts.type && (
        <g transform={topFaceMatrix(gx + 1.05, gy + 0.9, z0 + h)}>
          <Glyph type={opts.type} size={26} />
        </g>
      )}
      {lines.length > 0 && (() => {
        const fx = (c.b000.x + c.b100.x + c.t000.x + c.t100.x) / 4;
        const fy = (c.b000.y + c.b100.y + c.t000.y + c.t100.y) / 4 + 2;
        return lines.map((line, i) => (
          <text
            key={i}
            x={fx}
            y={fy - ((lines.length - 1) * 8) + i * 15}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={13}
            fontWeight={800}
            fontFamily='ui-monospace, "SF Mono", Menlo, "Noto Sans Arabic", monospace'
            fill={OUTLINE}
            direction={opts.rtl ? 'rtl' : 'ltr'}
            unicodeBidi="isolate"
            style={{ pointerEvents: 'none' }}
          >
            {line}
          </text>
        ));
      })()}
    </g>
  );
}

function cylinderShape(
  uid: string,
  gx: number,
  gy: number,
  color: string,
  z0: number,
  name: string,
  type: ComponentType,
  rtl: boolean,
) {
  const w = NODE_W * 0.95;
  const d = NODE_D * 0.82;
  const h = NODE_H * 1.15;
  const midB = iso(gx + w / 2, gy + d / 2, z0);
  const midT = iso(gx + w / 2, gy + d / 2, z0 + h);
  const midBand = iso(gx + w / 2, gy + d / 2, z0 + h * 0.4);
  const rx = 30;
  const ry = 14;
  const topColor = shade(color, 28);
  const bodyTop = shade(color, -4);
  const bodyBot = '#8FCB9B';
  const gid = `cyl-${uid}`;
  const lines = wrapName(name, 56, 13);

  return (
    <g key={uid} className="iso-node-shape">
      {contactShadow(midB.x, midB.y + 12, 36, 16, uid)}
      <defs>
        <linearGradient id={`${gid}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={bodyTop} />
          <stop offset="42%" stopColor={bodyTop} />
          <stop offset="42%" stopColor={bodyBot} />
          <stop offset="100%" stopColor={shade(bodyBot, -18)} />
        </linearGradient>
      </defs>
      <path
        d={`M ${midB.x - rx} ${midB.y}
            L ${midB.x - rx} ${midT.y}
            A ${rx} ${ry} 0 0 0 ${midB.x + rx} ${midT.y}
            L ${midB.x + rx} ${midB.y}
            A ${rx} ${ry} 0 0 1 ${midB.x - rx} ${midB.y} Z`}
        fill={`url(#${gid}-body)`}
        stroke={OUTLINE}
        strokeWidth={OUTLINE_W}
      />
      <ellipse cx={midBand.x} cy={midBand.y} rx={rx} ry={ry} fill="none" stroke={OUTLINE} strokeWidth={1.2} opacity={0.35} />
      <ellipse cx={midT.x} cy={midT.y} rx={rx} ry={ry} fill={topColor} stroke={OUTLINE} strokeWidth={OUTLINE_W} />
      <ellipse cx={midT.x} cy={midT.y} rx={rx * 0.5} ry={ry * 0.5} fill="#fff" opacity={0.22} />
      <g transform={`translate(${midT.x - 11}, ${midT.y - 11})`}>
        <Glyph type={type} size={22} />
      </g>
      {/* Name across cylinder body */}
      {lines.map((line, i) => (
        <text
          key={i}
          x={midB.x}
          y={(midB.y + midT.y) / 2 + i * 15}
          textAnchor="middle"
          fontSize={13}
          fontWeight={800}
          fontFamily='ui-monospace, "SF Mono", Menlo, "Noto Sans Arabic", monospace'
          fill={OUTLINE}
          direction={rtl ? 'rtl' : 'ltr'}
          unicodeBidi="isolate"
          style={{ pointerEvents: 'none' }}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

function queueShape(
  uid: string,
  gx: number,
  gy: number,
  color: string,
  z0: number,
  danger: boolean,
  name: string,
  type: ComponentType,
  rtl: boolean,
) {
  const w = NODE_W * 1.15;
  const d = NODE_D * 0.78;
  const h = NODE_H * 0.72;
  const base = blockShape(uid, gx, gy, color, { w, d, h, z0, name, type, sheen: true, rtl });
  const chips = [0.55, 1.15, 1.75].map((ox, i) => {
    const p = iso(gx + ox, gy + d * 0.35, z0 + h + 0.2);
    return (
      <rect
        key={`${uid}-chip-${i}`}
        x={p.x - 8}
        y={p.y - 5}
        width={16}
        height={9}
        rx={2.5}
        fill={danger ? '#F5D0D0' : '#F8E4C8'}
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

function clientShape(uid: string, gx: number, gy: number, z0: number, name: string, rtl: boolean) {
  const w = NODE_W * 1.2;
  const d = NODE_D * 1.05;
  const slabH = 0.28;
  const slab = boxCorners(gx, gy, w, d, slabH, z0);
  const mid = iso(gx + w / 2, gy + d / 2, z0);
  const people = [
    { ox: 0.55, oy: 0.55, c: '#C9A0DC' },
    { ox: 1.15, oy: 0.4, c: '#F0B57A' },
    { ox: 1.85, oy: 0.55, c: '#8FCB9B' },
    { ox: 0.85, oy: 1.2, c: '#8FB8D6' },
    { ox: 1.55, oy: 1.25, c: '#E8C96A' },
  ];
  const lines = wrapName(name || 'Users', 48, 11);
  const labelAt = iso(gx + w / 2, gy + d + 0.15, z0);
  return (
    <g key={uid} className="iso-node-shape">
      {contactShadow(mid.x, mid.y + 8, 38, 16, uid)}
      <path
        d={roundedPolygonPath([slab.b000, slab.b100, slab.b110, slab.b010], 8)}
        fill="#E8E0D4"
        stroke={OUTLINE}
        strokeWidth={OUTLINE_W}
      />
      <path
        d={roundedPolygonPath([slab.t000, slab.t100, slab.t110, slab.t010], 7)}
        fill="#F8F4EC"
        stroke={OUTLINE}
        strokeWidth={1.7}
      />
      {people.map((p, i) => {
        const feet = iso(gx + p.ox, gy + p.oy, z0 + slabH);
        const head = iso(gx + p.ox, gy + p.oy, z0 + 1.55);
        return (
          <g key={`${uid}-p${i}`}>
            <line
              x1={feet.x}
              y1={feet.y}
              x2={head.x}
              y2={head.y + 6}
              stroke={shade(p.c, -22)}
              strokeWidth={5.5}
              strokeLinecap="round"
            />
            <circle cx={head.x} cy={head.y} r={5.8} fill={p.c} stroke={OUTLINE} strokeWidth={1.6} />
          </g>
        );
      })}
      {/* Name pill under platform — only for clients (platform label) */}
      <g>
        <rect
          x={labelAt.x - 28}
          y={labelAt.y + 4}
          width={56}
          height={18}
          rx={9}
          fill="#2A2622"
        />
        <rect
          x={labelAt.x - 30}
          y={labelAt.y + 2}
          width={56}
          height={18}
          rx={9}
          fill="#FFFCFA"
          stroke={OUTLINE}
          strokeWidth={1.8}
        />
        <text
          x={labelAt.x - 2}
          y={labelAt.y + 12}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={11}
          fontWeight={800}
          fontFamily='ui-monospace, "SF Mono", Menlo, "Noto Sans Arabic", monospace'
          fill={OUTLINE}
          direction={rtl ? 'rtl' : 'ltr'}
          unicodeBidi="isolate"
        >
          {lines[0]}
        </text>
      </g>
    </g>
  );
}

function monitorShape(
  uid: string,
  gx: number,
  gy: number,
  color: string,
  z0: number,
  name: string,
  type: ComponentType,
  rtl: boolean,
) {
  return blockShape(uid, gx, gy, color, { h: NODE_H * 1.05, z0, name, type, sheen: true, rtl });
}

export function renderIsoNode(opts: {
  id: string;
  type: ComponentType;
  gx: number;
  gy: number;
  active: boolean;
  dimmed: boolean;
  lang: Lang;
}): ReactNode {
  const { id, type, gx, gy, active, dimmed, lang } = opts;
  const z0 = active ? ACTIVE_LIFT : 0;
  const color = isoColor(type);
  const kind = KIND[type];
  const name = paletteLabel(type, lang);
  // Keep clay readable when inactive — only mild fade (heavy dim looked "flat")
  const opacity = dimmed ? 0.72 : 1;
  const rtl = lang === 'ar';

  let body: ReactNode;
  switch (kind) {
    case 'cylinder':
      body = cylinderShape(id, gx, gy, color, z0, name, type, rtl);
      break;
    case 'queue':
      body = queueShape(id, gx, gy, color, z0, type === 'dlq', name, type, rtl);
      break;
    case 'client':
      body = clientShape(id, gx, gy, z0, name, rtl);
      break;
    case 'monitor':
      body = monitorShape(id, gx, gy, color, z0, name, type, rtl);
      break;
    default:
      body = blockShape(id, gx, gy, color, { z0, name, type, rtl });
  }

  return (
    <g key={id} className={`iso-node${active ? ' is-active' : ''}`} opacity={opacity} data-node-id={id}>
      {body}
    </g>
  );
}

/** Thin raised platform under a group (like their users slab) — not a huge dashed diamond. */
export function renderFloorSlab(opts: {
  id: string;
  gx: number;
  gy: number;
  w: number;
  d: number;
  label: string;
  rtl: boolean;
}): ReactNode {
  const { id, gx, gy, w, d, label, rtl } = opts;
  const h = 0.28;
  const c = boxCorners(gx, gy, w, d, h, -0.02);
  const top = roundedPolygonPath([c.t000, c.t100, c.t110, c.t010], 10);
  const sideR = roundedPolygonPath([c.b000, c.b100, c.t100, c.t000], 6);
  const sideL = roundedPolygonPath([c.b000, c.b010, c.t010, c.t000], 6);
  // Title outside the far-left corner of the platform — never over nodes
  const title = iso(gx + 0.2, gy + d + 0.55, h + 0.15);
  const tw = Math.min(170, measureTextWidth(label, 11, 800) + 22);
  return (
    <g key={id} className="iso-floor" data-floor-id={id}>
      <path d={sideL} fill="#D5E4DE" stroke={OUTLINE} strokeWidth={1.6} />
      <path d={sideR} fill="#C0D4CC" stroke={OUTLINE} strokeWidth={1.6} />
      <path d={top} fill="#F2F7F4" stroke={OUTLINE} strokeWidth={OUTLINE_W} />
      <g>
        <rect x={title.x - tw / 2 + 2.5} y={title.y - 9 + 2.5} width={tw} height={18} rx={9} fill={OUTLINE} />
        <rect
          x={title.x - tw / 2}
          y={title.y - 9}
          width={tw}
          height={18}
          rx={9}
          fill="#FFFCFA"
          stroke={OUTLINE}
          strokeWidth={1.8}
        />
        <text
          x={title.x}
          y={title.y + 1}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={11}
          fontWeight={800}
          fontFamily='ui-monospace, "SF Mono", Menlo, "Noto Sans Arabic", monospace'
          fill={OUTLINE}
          direction={rtl ? 'rtl' : 'ltr'}
          unicodeBidi="isolate"
          style={{ pointerEvents: 'none' }}
        >
          {label}
        </text>
      </g>
    </g>
  );
}

export { KIND };
