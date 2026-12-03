import type { ReactNode } from 'react';
import type { ComponentType } from '../../types';
import { paletteIconUrl, paletteShort } from '../../interactive/palette';
import {
  ACTIVE_LIFT,
  NODE_D,
  NODE_H,
  NODE_W,
  OUTLINE,
  OUTLINE_W,
  boxCorners,
  iso,
  pastelize,
  pts,
  roundedBoxSilhouette,
  roundedPolygonPath,
  shade,
  topFaceMatrix,
} from './project';

export type IsoShapeKind = 'block' | 'cylinder' | 'queue' | 'client' | 'device' | 'monitor';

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

/** Clay pastel accents — soft, tactile, matching designed-to-scale feel (own palette). */
export function isoColor(type: ComponentType): string {
  switch (type) {
    case 'lb':
      return '#F0B57A';
    case 'client':
      return '#7DC8B8';
    case 'api':
    case 'worker':
    case 'cdn':
      return '#8FB8D6';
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
      return '#9AA7B5';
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
      return pastelize('#5B8FA8', 0.35);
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
      opacity={0.26}
      filter="url(#iso-blur)"
    />
  );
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
    iconUrl?: string;
    short?: string;
    sheen?: boolean;
    label?: string;
  },
) {
  const w = opts.w ?? NODE_W;
  const d = opts.d ?? NODE_D;
  const h = opts.h ?? NODE_H;
  const z0 = opts.z0 ?? 0;
  const c = boxCorners(gx, gy, w, d, h, z0);
  const topFill = shade(color, 48);
  const leftFill = shade(color, -4);
  const rightFill = shade(color, -34);
  const mid = iso(gx + w / 2, gy + d / 2, z0);
  const sil = roundedBoxSilhouette(gx, gy, w, d, h, z0, 7.2);
  const topPath = roundedPolygonPath([c.t000, c.t100, c.t110, c.t010], 6);
  const leftPath = roundedPolygonPath([c.b000, c.b010, c.t010, c.t000], 5.2);
  const rightPath = roundedPolygonPath([c.b000, c.b100, c.t100, c.t000], 5.2);
  const gid = `g-${uid}`;

  return (
    <g key={uid} className="iso-node-shape">
      {contactShadow(mid.x, mid.y + 8, 30, 13, uid)}
      <defs>
        <linearGradient id={`${gid}-left`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={shade(leftFill, 18)} />
          <stop offset="100%" stopColor={shade(leftFill, -6)} />
        </linearGradient>
        <linearGradient id={`${gid}-right`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={shade(rightFill, 14)} />
          <stop offset="100%" stopColor={shade(rightFill, -10)} />
        </linearGradient>
        <linearGradient id={`${gid}-top`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={shade(topFill, 28)} />
          <stop offset="45%" stopColor={topFill} />
          <stop offset="100%" stopColor={shade(topFill, -12)} />
        </linearGradient>
      </defs>
      {/* Silhouette underpaint for thick clay outline */}
      <path d={sil} fill={rightFill} stroke={OUTLINE} strokeWidth={OUTLINE_W} strokeLinejoin="round" />
      <path d={leftPath} fill={`url(#${gid}-left)`} stroke={OUTLINE} strokeWidth={1.55} strokeLinejoin="round" />
      <path d={rightPath} fill={`url(#${gid}-right)`} stroke={OUTLINE} strokeWidth={1.55} strokeLinejoin="round" />
      <path d={topPath} fill={`url(#${gid}-top)`} stroke={OUTLINE} strokeWidth={1.75} strokeLinejoin="round" />
      {opts.sheen !== false && (
        <path
          d={roundedPolygonPath(
            [
              c.t000,
              iso(gx + w * 0.42, gy, z0 + h),
              iso(gx + w * 0.42, gy + d * 0.52, z0 + h),
              iso(gx, gy + d * 0.52, z0 + h),
            ],
            4,
          )}
          fill="#ffffff"
          opacity={0.32}
        />
      )}
      {/* Bevel highlight on leading top edges */}
      <polyline
        points={pts([iso(gx + 0.14, gy, z0 + h), c.t100])}
        fill="none"
        stroke="#fff"
        strokeOpacity={0.55}
        strokeWidth={1.7}
        strokeLinecap="round"
      />
      <polyline
        points={pts([c.t000, iso(gx, gy + d - 0.14, z0 + h)])}
        fill="none"
        stroke="#fff"
        strokeOpacity={0.35}
        strokeWidth={1.35}
        strokeLinecap="round"
      />
      {opts.iconUrl && (
        <g transform={topFaceMatrix(gx + 0.45, gy + 0.45, z0 + h)}>
          <image href={opts.iconUrl} x={0} y={0} width={18} height={18} opacity={0.95} />
        </g>
      )}
      {!opts.iconUrl && opts.short && (
        <g transform={topFaceMatrix(gx + 0.55, gy + 0.65, z0 + h)}>
          <text
            x={0}
            y={11}
            fontSize={10}
            fontWeight={800}
            fontFamily='ui-monospace, "SF Mono", Menlo, monospace'
            fill="#2A2622"
            style={{ pointerEvents: 'none' }}
          >
            {opts.short}
          </text>
        </g>
      )}
    </g>
  );
}

function cylinderShape(uid: string, gx: number, gy: number, color: string, z0: number, iconUrl?: string) {
  const w = NODE_W * 0.95;
  const d = NODE_D * 0.78;
  const h = NODE_H * 1.2;
  const midB = iso(gx + w / 2, gy + d / 2, z0);
  const midT = iso(gx + w / 2, gy + d / 2, z0 + h);
  const midBand = iso(gx + w / 2, gy + d / 2, z0 + h * 0.42);
  const rx = 20;
  const ry = 9.5;
  const topColor = shade(color, 28);
  const bodyTop = shade(color, -6);
  const bodyBot = '#8FCB9B'; // mint lower band (sharding-style clay cylinders)
  const gid = `cyl-${uid}`;

  return (
    <g key={uid} className="iso-node-shape">
      {contactShadow(midB.x, midB.y + 9, 28, 12, uid)}
      <defs>
        <linearGradient id={`${gid}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={bodyTop} />
          <stop offset="45%" stopColor={bodyTop} />
          <stop offset="45%" stopColor={bodyBot} />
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
      {/* Band seam */}
      <ellipse cx={midBand.x} cy={midBand.y} rx={rx} ry={ry} fill="none" stroke={OUTLINE} strokeWidth={1.1} opacity={0.35} />
      <ellipse cx={midT.x} cy={midT.y} rx={rx} ry={ry} fill={topColor} stroke={OUTLINE} strokeWidth={OUTLINE_W} />
      <ellipse cx={midT.x} cy={midT.y} rx={rx * 0.55} ry={ry * 0.55} fill="#fff" opacity={0.22} />
      {iconUrl && (
        <image href={iconUrl} x={midT.x - 9} y={midT.y - 9} width={18} height={18} opacity={0.92} />
      )}
    </g>
  );
}

function queueShape(uid: string, gx: number, gy: number, color: string, z0: number, danger: boolean) {
  const w = NODE_W * 1.2;
  const d = NODE_D * 0.72;
  const h = NODE_H * 0.62;
  const base = blockShape(uid, gx, gy, color, { w, d, h, z0, sheen: true });
  const chips = [0.4, 0.9, 1.4].map((ox, i) => {
    const p = iso(gx + ox, gy + d * 0.32, z0 + h + 0.18);
    return (
      <rect
        key={`${uid}-chip-${i}`}
        x={p.x - 7}
        y={p.y - 4.5}
        width={14}
        height={8}
        rx={2.5}
        fill={danger ? '#F5D0D0' : '#F8E4C8'}
        stroke={OUTLINE}
        strokeWidth={1.35}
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

function clientShape(uid: string, gx: number, gy: number, _color: string, z0: number) {
  const w = NODE_W * 1.15;
  const d = NODE_D * 0.95;
  const slab = boxCorners(gx, gy, w, d, 0.18, z0);
  const mid = iso(gx + w / 2, gy + d / 2, z0);
  const people = [
    { ox: 0.45, oy: 0.55, c: '#C9A0DC' },
    { ox: 0.95, oy: 0.4, c: '#F0B57A' },
    { ox: 1.45, oy: 0.55, c: '#8FCB9B' },
    { ox: 0.7, oy: 1.05, c: '#8FB8D6' },
    { ox: 1.25, oy: 1.1, c: '#E8C96A' },
  ];
  return (
    <g key={uid} className="iso-node-shape">
      {contactShadow(mid.x, mid.y + 6, 30, 12, uid)}
      <path
        d={roundedPolygonPath([slab.b000, slab.b100, slab.b110, slab.b010], 6)}
        fill="#EDE6DA"
        stroke={OUTLINE}
        strokeWidth={OUTLINE_W}
      />
      <path
        d={roundedPolygonPath([slab.t000, slab.t100, slab.t110, slab.t010], 5)}
        fill="#F8F4EC"
        stroke={OUTLINE}
        strokeWidth={1.5}
      />
      {people.map((p, i) => {
        const feet = iso(gx + p.ox, gy + p.oy, z0 + 0.18);
        const head = iso(gx + p.ox, gy + p.oy, z0 + 1.45);
        return (
          <g key={`${uid}-p${i}`}>
            <line
              x1={feet.x}
              y1={feet.y}
              x2={head.x}
              y2={head.y + 5}
              stroke={shade(p.c, -20)}
              strokeWidth={5}
              strokeLinecap="round"
            />
            <circle cx={head.x} cy={head.y} r={5.2} fill={p.c} stroke={OUTLINE} strokeWidth={1.5} />
          </g>
        );
      })}
    </g>
  );
}

function monitorShape(uid: string, gx: number, gy: number, color: string, z0: number, iconUrl?: string) {
  const g = blockShape(uid, gx, gy, color, { h: NODE_H * 1.05, z0, iconUrl, sheen: true });
  const a = iso(gx + 0.45, gy + 0.95, z0 + NODE_H + 0.22);
  const b = iso(gx + 1.0, gy + 1.25, z0 + NODE_H + 0.55);
  const c = iso(gx + 1.55, gy + 0.75, z0 + NODE_H + 0.38);
  const d = iso(gx + 2.0, gy + 1.15, z0 + NODE_H + 0.72);
  return (
    <g key={uid}>
      {g}
      <polyline
        points={pts([a, b, c, d])}
        fill="none"
        stroke="#3D9B6E"
        strokeWidth={2.2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </g>
  );
}

export function renderIsoNode(opts: {
  id: string;
  type: ComponentType;
  gx: number;
  gy: number;
  active: boolean;
  dimmed: boolean;
}): ReactNode {
  const { id, type, gx, gy, active, dimmed } = opts;
  const z0 = active ? ACTIVE_LIFT : 0;
  const color = isoColor(type);
  const kind = KIND[type];
  const iconUrl = paletteIconUrl(type);
  const short = paletteShort(type);
  const opacity = dimmed ? 0.34 : 1;

  let body: ReactNode;
  switch (kind) {
    case 'cylinder':
      body = cylinderShape(id, gx, gy, color, z0, iconUrl);
      break;
    case 'queue':
      body = queueShape(id, gx, gy, color, z0, type === 'dlq');
      break;
    case 'client':
      body = clientShape(id, gx, gy, color, z0);
      break;
    case 'monitor':
      body = monitorShape(id, gx, gy, color, z0, iconUrl);
      break;
    default:
      body = blockShape(id, gx, gy, color, { z0, iconUrl, short });
  }

  return (
    <g key={id} className={`iso-node${active ? ' is-active' : ''}`} opacity={opacity} data-node-id={id}>
      {body}
    </g>
  );
}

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
  const c = boxCorners(gx, gy, w, d, 0.14, 0);
  const top = roundedPolygonPath([c.t000, c.t100, c.t110, c.t010], 8);
  const labelAnchor = iso(gx + w / 2, gy + 0.35, 0.2);
  return (
    <g key={id} className="iso-floor" data-floor-id={id}>
      <path
        d={top}
        fill="#E8F2EE"
        stroke="#1A7A6D"
        strokeWidth={1.7}
        strokeDasharray="8 5"
        opacity={0.88}
      />
      {/* Floor title — kept on plane, readable, not overlapping other floors */}
      <text
        x={labelAnchor.x}
        y={labelAnchor.y}
        textAnchor="middle"
        fontSize={11}
        fontWeight={800}
        fontFamily='ui-monospace, "SF Mono", Menlo, "Noto Sans Arabic", monospace'
        fill="#0C2E36"
        direction={rtl ? 'rtl' : 'ltr'}
        unicodeBidi="isolate"
        style={{ pointerEvents: 'none' }}
      >
        {label}
      </text>
    </g>
  );
}

export { KIND };
