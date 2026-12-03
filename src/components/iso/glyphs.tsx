import type { ComponentType } from '../../types';
import { OUTLINE } from './project';

/** Simple dark line glyphs for the top face — not AWS brand icons. */
export function Glyph({ type, size = 22 }: { type: ComponentType; size?: number }) {
  const s = size;
  const stroke = OUTLINE;
  const sw = 2.1;
  const common = { fill: 'none' as const, stroke, strokeWidth: sw, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (type) {
    case 'lb':
      return (
        <g>
          <path d={`M ${s * 0.2} ${s * 0.5} H ${s * 0.8}`} {...common} />
          <path d={`M ${s * 0.55} ${s * 0.28} L ${s * 0.8} ${s * 0.5} L ${s * 0.55} ${s * 0.72}`} {...common} />
          <path d={`M ${s * 0.2} ${s * 0.35} L ${s * 0.2} ${s * 0.65}`} {...common} />
        </g>
      );
    case 'api':
    case 'worker':
    case 'cdn':
      return (
        <g>
          <rect x={s * 0.22} y={s * 0.18} width={s * 0.56} height={s * 0.64} rx={2.5} {...common} />
          <path d={`M ${s * 0.32} ${s * 0.38} H ${s * 0.68}`} {...common} />
          <path d={`M ${s * 0.32} ${s * 0.52} H ${s * 0.68}`} {...common} />
          <path d={`M ${s * 0.32} ${s * 0.66} H ${s * 0.55}`} {...common} />
        </g>
      );
    case 'db':
    case 'replica':
      return (
        <g>
          <ellipse cx={s * 0.5} cy={s * 0.28} rx={s * 0.28} ry={s * 0.12} {...common} />
          <path d={`M ${s * 0.22} ${s * 0.28} V ${s * 0.7} A ${s * 0.28} ${s * 0.12} 0 0 0 ${s * 0.78} ${s * 0.7} V ${s * 0.28}`} {...common} />
          <path d={`M ${s * 0.22} ${s * 0.48} A ${s * 0.28} ${s * 0.12} 0 0 0 ${s * 0.78} ${s * 0.48}`} {...common} />
        </g>
      );
    case 'cache':
    case 'presence':
      return (
        <g>
          <rect x={s * 0.25} y={s * 0.22} width={s * 0.5} height={s * 0.56} rx={3} {...common} />
          <path d={`M ${s * 0.35} ${s * 0.4} H ${s * 0.65}`} {...common} />
          <path d={`M ${s * 0.35} ${s * 0.55} H ${s * 0.65}`} {...common} />
        </g>
      );
    case 'queue':
    case 'dlq':
      return (
        <g>
          <rect x={s * 0.18} y={s * 0.3} width={s * 0.2} height={s * 0.4} rx={2} {...common} />
          <rect x={s * 0.4} y={s * 0.3} width={s * 0.2} height={s * 0.4} rx={2} {...common} />
          <rect x={s * 0.62} y={s * 0.3} width={s * 0.2} height={s * 0.4} rx={2} {...common} />
        </g>
      );
    case 'storage':
      return (
        <g>
          <path d={`M ${s * 0.2} ${s * 0.55} L ${s * 0.5} ${s * 0.2} L ${s * 0.8} ${s * 0.55} Z`} {...common} />
          <path d={`M ${s * 0.28} ${s * 0.55} V ${s * 0.78} H ${s * 0.72} V ${s * 0.55}`} {...common} />
        </g>
      );
    case 'client':
      return (
        <g>
          <circle cx={s * 0.5} cy={s * 0.32} r={s * 0.14} {...common} />
          <path d={`M ${s * 0.28} ${s * 0.78} Q ${s * 0.5} ${s * 0.48} ${s * 0.72} ${s * 0.78}`} {...common} />
        </g>
      );
    case 'monitoring':
      return (
        <g>
          <path d={`M ${s * 0.2} ${s * 0.7} L ${s * 0.4} ${s * 0.45} L ${s * 0.55} ${s * 0.58} L ${s * 0.8} ${s * 0.28}`} {...common} />
          <path d={`M ${s * 0.2} ${s * 0.78} H ${s * 0.8}`} {...common} />
        </g>
      );
    case 'websocket':
    case 'push':
      return (
        <g>
          <path d={`M ${s * 0.25} ${s * 0.5} Q ${s * 0.5} ${s * 0.15} ${s * 0.75} ${s * 0.5}`} {...common} />
          <path d={`M ${s * 0.32} ${s * 0.58} Q ${s * 0.5} ${s * 0.35} ${s * 0.68} ${s * 0.58}`} {...common} />
          <circle cx={s * 0.5} cy={s * 0.72} r={2.2} fill={stroke} stroke="none" />
        </g>
      );
    case 'kgs':
      return (
        <g>
          <circle cx={s * 0.5} cy={s * 0.5} r={s * 0.28} {...common} />
          <path d={`M ${s * 0.5} ${s * 0.28} V ${s * 0.72}`} {...common} />
          <path d={`M ${s * 0.32} ${s * 0.42} H ${s * 0.68}`} {...common} />
        </g>
      );
    case 'router':
      return (
        <g>
          <circle cx={s * 0.5} cy={s * 0.5} r={s * 0.12} {...common} />
          <path d={`M ${s * 0.5} ${s * 0.2} V ${s * 0.38}`} {...common} />
          <path d={`M ${s * 0.5} ${s * 0.62} V ${s * 0.8}`} {...common} />
          <path d={`M ${s * 0.2} ${s * 0.5} H ${s * 0.38}`} {...common} />
          <path d={`M ${s * 0.62} ${s * 0.5} H ${s * 0.8}`} {...common} />
        </g>
      );
    default:
      return <rect x={s * 0.28} y={s * 0.28} width={s * 0.44} height={s * 0.44} rx={3} {...common} />;
  }
}
