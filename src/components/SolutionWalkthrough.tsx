import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { Lang } from '../types';
import { getScenarioJson } from '../content/loadContent';
import { localizedText, t } from '../i18n';
import {
  GAP,
  ICON,
  LABEL_SIZE,
  PAD_X,
  PAD_Y,
  SUB_SIZE,
  edgePoint,
  fittedBlockSize,
  measureTextWidth,
  midpoint,
} from '../interactive/drawingGeom';
import { paletteColor, paletteIconUrl } from '../interactive/palette';
import {
  flowsForScenario,
  layoutToWalkthroughGraph,
  normalizeFlowStep,
  pointAlongPath,
  resolveContainerLabel,
  routeWalkthroughEdge,
  type Pt,
} from '../interactive/solutionFlows';

const IsoSolutionScene = lazy(() =>
  import('./iso/IsoSolutionScene').then(m => ({ default: m.IsoSolutionScene })),
);

interface Props {
  scenarioId: string;
  lang: Lang;
}

const SPEEDS = [0.5, 1, 1.5, 2] as const;
const DEFAULT_STEP_MS = 2400;
const FIT_PAD = 48;
const VIEW_PREF_KEY = 'sysdesign-walkthrough-view';

type ViewMode = '3d' | '2d';

function readViewPref(): ViewMode {
  try {
    const v = localStorage.getItem(VIEW_PREF_KEY);
    if (v === '2d' || v === '3d') return v;
  } catch {
    /* ignore */
  }
  return '3d';
}

function writeViewPref(mode: ViewMode) {
  try {
    localStorage.setItem(VIEW_PREF_KEY, mode);
  } catch {
    /* ignore */
  }
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => setReduced(mq.matches);
    apply();
    mq.addEventListener?.('change', apply);
    return () => mq.removeEventListener?.('change', apply);
  }, []);
  return reduced;
}

function useIsNarrow(breakpoint = 900) {
  const [narrow, setNarrow] = useState(
    typeof window !== 'undefined' ? window.innerWidth < breakpoint : true,
  );
  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < breakpoint);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [breakpoint]);
  return narrow;
}

function useIsPhone(breakpoint = 500) {
  const [phone, setPhone] = useState(
    typeof window !== 'undefined' ? window.innerWidth < breakpoint : true,
  );
  useEffect(() => {
    const onResize = () => setPhone(window.innerWidth < breakpoint);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [breakpoint]);
  return phone;
}

export function SolutionWalkthrough({ scenarioId, lang }: Props) {
  const scenario = getScenarioJson(scenarioId);
  const drawing = scenario?.drawing;
  const rtl = lang === 'ar';
  const reducedMotion = usePrefersReducedMotion();
  const narrow = useIsNarrow(900);
  const phone = useIsPhone(500);

  const flows = useMemo(() => flowsForScenario(scenario), [scenario]);
  const [flowId, setFlowId] = useState(flows[0]?.id || '');
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [packetT, setPacketT] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    typeof window !== 'undefined' ? readViewPref() : '3d',
  );
  const [fitToken, setFitToken] = useState(0);

  // 2D camera state
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 16, y: 16 });
  const [viewport, setViewport] = useState({ w: 640, h: 360 });
  const [wrapHeight, setWrapHeight] = useState<number | null>(null);

  const wrapRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const lastTs = useRef(0);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; scale: number } | null>(null);
  const panDrag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  useEffect(() => {
    setFlowId(flows[0]?.id || '');
    setStepIndex(0);
    setPlaying(false);
    setPacketT(0);
  }, [scenarioId, flows]);

  const setMode = (mode: ViewMode) => {
    setViewMode(mode);
    writeViewPref(mode);
  };

  const flow = flows.find(f => f.id === flowId) || flows[0];
  const steps = flow?.steps || [];
  const step = steps[stepIndex] ? normalizeFlowStep(steps[stepIndex]) : null;

  const graph = useMemo(() => {
    if (!drawing) return null;
    return layoutToWalkthroughGraph(drawing, narrow ? 'vertical' : 'horizontal', type => {
      const fit = fittedBlockSize(type, lang);
      return { w: fit.w, h: fit.h };
    });
  }, [drawing, lang, narrow]);

  const activeEdgeKeys = useMemo(() => new Set(step?.edgeKeys || []), [step]);
  const activeNodes = useMemo(() => new Set(step?.nodes || []), [step]);

  /** Cumulative reveal through the current step (scene building). */
  const revealedNodes = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i <= stepIndex && i < steps.length; i++) {
      const s = normalizeFlowStep(steps[i]);
      for (const n of s.nodes) set.add(n);
    }
    if (!steps.length && graph) {
      for (const b of graph.blocks) set.add(b.type);
    }
    return set;
  }, [steps, stepIndex, graph]);

  const revealedEdgeKeys = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i <= stepIndex && i < steps.length; i++) {
      for (const k of steps[i].edgeKeys || []) set.add(k);
    }
    return set;
  }, [steps, stepIndex]);

  const blockById = useMemo(() => {
    const m = new Map<string, { id: string; type: string; x: number; y: number; w: number; h: number }>();
    if (!graph) return m;
    for (const b of graph.blocks) m.set(b.id, b);
    return m;
  }, [graph]);

  const worldBounds = useMemo(() => {
    if (!graph) return null;
    const boxes = [
      ...graph.blocks.map(b => ({ x: b.x, y: b.y, w: b.w, h: b.h })),
      ...graph.containers.map(c => ({ x: c.x, y: c.y, w: c.w, h: c.h })),
    ];
    for (const e of graph.edges) {
      const ba = graph.blocks.find(b => b.id === e.fromId);
      const bb = graph.blocks.find(b => b.id === e.toId);
      if (!ba || !bb) continue;
      const mx = (ba.x + ba.w / 2 + bb.x + bb.w / 2) / 2;
      const my = (ba.y + ba.h / 2 + bb.y + bb.h / 2) / 2;
      boxes.push({ x: mx - 80, y: my - 56, w: 160, h: 48 });
    }
    if (!boxes.length) return null;
    const minX = Math.min(...boxes.map(b => b.x)) - FIT_PAD;
    const minY = Math.min(...boxes.map(b => b.y)) - FIT_PAD;
    const maxX = Math.max(...boxes.map(b => b.x + b.w)) + FIT_PAD;
    const maxY = Math.max(...boxes.map(b => b.y + b.h)) + FIT_PAD;
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }, [graph]);

  const fitView = useCallback(() => {
    if (viewMode === '3d') {
      setFitToken(n => n + 1);
      window.dispatchEvent(new Event('iso-fit-all'));
      return;
    }
    if (!worldBounds || !wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    const vw = Math.max(200, rect.width);
    const maxH = narrow
      ? Math.min(420, typeof window !== 'undefined' ? window.innerHeight * 0.48 : 380)
      : Math.min(520, typeof window !== 'undefined' ? window.innerHeight * 0.55 : 480);
    const minH = narrow ? 220 : 240;
    const scaleW = (vw - 4) / worldBounds.w;
    const scaleH = (maxH - 4) / worldBounds.h;
    const nextScale = Math.min(1.35, scaleW, scaleH);
    const contentH = worldBounds.h * nextScale + 4;
    const usedH = Math.ceil(Math.min(maxH, Math.max(minH, contentH)));
    setWrapHeight(usedH);
    setScale(nextScale);
    setPan({
      x: (vw - worldBounds.w * nextScale) / 2 - worldBounds.minX * nextScale,
      y: (usedH - worldBounds.h * nextScale) / 2 - worldBounds.minY * nextScale,
    });
    setViewport({ w: Math.round(vw), h: usedH });
  }, [narrow, worldBounds, viewMode]);

  useEffect(() => {
    if (viewMode !== '2d') return;
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      requestAnimationFrame(() => fitView());
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitView, viewMode]);

  useEffect(() => {
    if (viewMode !== '2d') return;
    const id = requestAnimationFrame(() => fitView());
    return () => cancelAnimationFrame(id);
  }, [fitView, scenarioId, narrow, lang, graph, viewMode]);

  // Autoplay
  useEffect(() => {
    if (!playing || !steps.length) return;
    const ms = (steps[stepIndex]?.durationMs || DEFAULT_STEP_MS) / speed;
    const timer = window.setTimeout(() => {
      setStepIndex(i => {
        if (i >= steps.length - 1) {
          setPlaying(false);
          return i;
        }
        return i + 1;
      });
      setPacketT(0);
    }, ms);
    return () => window.clearTimeout(timer);
  }, [playing, stepIndex, steps, speed]);

  // 2D packet motion (3D owns its rAF)
  useEffect(() => {
    if (viewMode !== '2d') return;
    if (reducedMotion || !step?.packet) {
      setPacketT(0);
      return;
    }
    lastTs.current = 0;
    const loop = (ts: number) => {
      if (!lastTs.current) lastTs.current = ts;
      const dt = (ts - lastTs.current) / 1000;
      lastTs.current = ts;
      setPacketT(prev => {
        const rate = playing ? 0.7 * speed : 0.45 * speed;
        const next = prev + dt * rate;
        return next >= 1 ? next - Math.floor(next) : next;
      });
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, reducedMotion, step, speed, stepIndex, viewMode]);

  const onPointerDown = (e: ReactPointerEvent) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const pts = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), scale };
      panDrag.current = null;
      return;
    }
    panDrag.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    if (pointers.current.has(e.pointerId)) {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pointers.current.size === 2 && pinch.current) {
      const pts = [...pointers.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const ratio = dist / (pinch.current.dist || 1);
      setScale(Math.max(0.35, Math.min(2.2, pinch.current.scale * ratio)));
      return;
    }
    if (panDrag.current && pointers.current.size === 1) {
      setPan({
        x: panDrag.current.panX + (e.clientX - panDrag.current.x),
        y: panDrag.current.panY + (e.clientY - panDrag.current.y),
      });
    }
  };
  const onPointerUp = (e: ReactPointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) panDrag.current = null;
  };

  const goPrev = () => {
    setPlaying(false);
    setStepIndex(i => Math.max(0, i - 1));
    setPacketT(0);
  };
  const goNext = () => {
    setPlaying(false);
    setStepIndex(i => Math.min(steps.length - 1, i + 1));
    setPacketT(0);
  };

  const maxStep = Math.max(0, steps.length - 1);

  const edgePaths = useMemo(() => {
    const m = new Map<string, Pt[]>();
    if (!graph) return m;
    for (const edge of graph.edges) {
      const ba = blockById.get(edge.fromId);
      const bb = blockById.get(edge.toId);
      if (!ba || !bb) continue;
      m.set(edge.id, routeWalkthroughEdge(ba, bb, graph.blocks, edgePoint));
    }
    return m;
  }, [graph, blockById]);

  if (!drawing || !graph) {
    return (
      <div className="walkthrough walkthrough--empty" dir={rtl ? 'rtl' : 'ltr'}>
        <p>{t('walkthroughNoDrawing', lang)}</p>
      </div>
    );
  }

  const packetEdge = (() => {
    if (viewMode !== '2d' || !step?.packet || reducedMotion) return null;
    const fromType = step.packet.from;
    const toType = step.packet.to;
    const edge =
      graph.edges.find(e => e.fromType === fromType && e.toType === toType) ||
      graph.edges.find(e => activeEdgeKeys.has(e.key));
    if (!edge) return null;
    const path = edgePaths.get(edge.id);
    if (!path?.length) return null;
    return pointAlongPath(path, packetT);
  })();

  return (
    <div className="walkthrough" dir={rtl ? 'rtl' : 'ltr'}>
      {viewMode === '3d' ? (
        <Suspense
          fallback={
            <div className="walkthrough__canvas-wrap walkthrough__canvas-wrap--iso-loading">
              <p className="walkthrough__loading">{t('walkthroughLoading3d', lang)}</p>
            </div>
          }
        >
          <IsoSolutionScene
            lang={lang}
            blocks={graph.blocks}
            containers={graph.containers}
            edges={graph.edges}
            activeEdgeKeys={activeEdgeKeys}
            activeNodes={activeNodes}
            revealedNodes={revealedNodes}
            revealedEdgeKeys={revealedEdgeKeys}
            packet={step?.packet || null}
            reducedMotion={reducedMotion}
            playing={playing}
            speed={speed}
            focusFollow={phone}
            fitToken={fitToken}
            onSwipeStep={dir => {
              if (dir < 0) goPrev();
              else goNext();
            }}
            ariaLabel={t('architectureDiagram', lang)}
          />
        </Suspense>
      ) : (
        <div
          ref={wrapRef}
          className="walkthrough__canvas-wrap"
          style={wrapHeight ? { height: wrapHeight, minHeight: wrapHeight } : undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <svg
            className="walkthrough__svg"
            viewBox={`0 0 ${viewport.w} ${viewport.h}`}
            width="100%"
            height="100%"
            preserveAspectRatio="xMidYMid meet"
            role="img"
            aria-label={t('architectureDiagram', lang)}
          >
            <defs>
              <marker id="wt-arrow-fwd" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                <polygon points="0 0, 8 3, 0 6" fill="var(--accent)" />
              </marker>
              <marker id="wt-arrow-active" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
                <polygon points="0 0, 8 3, 0 6" fill="var(--color-gold)" />
              </marker>
            </defs>
            <g transform={`translate(${pan.x} ${pan.y}) scale(${scale})`}>
              {[...graph.containers].sort((a, b) => b.w * b.h - a.w * a.h).map(c => {
                const label = resolveContainerLabel(c.label, lang);
                const labelX = c.x + 14;
                return (
                  <g key={c.id} className="walkthrough-container">
                    <rect
                      x={c.x}
                      y={c.y}
                      width={c.w}
                      height={c.h}
                      rx={10}
                      fill="var(--accent-soft)"
                      stroke="var(--accent)"
                      strokeWidth={1.5}
                      strokeDasharray="6 4"
                      opacity={0.55}
                    />
                    <text
                      x={labelX}
                      y={c.y + 20}
                      textAnchor="start"
                      direction="ltr"
                      unicodeBidi="isolate"
                      fontSize={12}
                      fontWeight={700}
                      fill="var(--text-primary)"
                      style={{ pointerEvents: 'none' }}
                    >
                      {label}
                    </text>
                  </g>
                );
              })}

              {graph.edges.map(edge => {
                const ba = blockById.get(edge.fromId);
                const bb = blockById.get(edge.toId);
                if (!ba || !bb) return null;
                const path = edgePaths.get(edge.id) || [];
                if (path.length < 2) return null;
                let segI = 0;
                let segLen = -1;
                for (let i = 0; i < path.length - 1; i++) {
                  const len = Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y);
                  if (len > segLen) {
                    segLen = len;
                    segI = i;
                  }
                }
                const sa = path[segI];
                const sb = path[segI + 1];
                const mid = midpoint(sa, sb);
                const active =
                  activeEdgeKeys.has(edge.key) ||
                  (step?.packet && edge.fromType === step.packet.from && edge.toType === step.packet.to);
                const dx = sb.x - sa.x;
                const dy = sb.y - sa.y;
                const len = Math.hypot(dx, dy) || 1;
                const label = edge.label ? localizedText(edge.label, lang) : '';
                const labelW = label ? measureTextWidth(label, 10, 600) + 14 : 0;
                const labelH = 18;
                const pillHits = (lx: number, ly: number) => {
                  const left = lx - labelW / 2;
                  const top = ly - labelH / 2;
                  return graph.blocks.some(
                    b => !(left + labelW < b.x || left > b.x + b.w || top + labelH < b.y || top > b.y + b.h),
                  );
                };
                let lx = mid.x;
                let ly = mid.y;
                if (label && pillHits(lx, ly)) {
                  let placed = false;
                  for (const push of [18, 28, 40, 56]) {
                    const ox = (-dy / len) * push;
                    const oy = (dx / len) * push;
                    const candidates = [
                      { x: mid.x + ox, y: mid.y + oy },
                      { x: mid.x - ox, y: mid.y - oy },
                    ];
                    const free = candidates.find(c => !pillHits(c.x, c.y));
                    if (free) {
                      lx = free.x;
                      ly = free.y;
                      placed = true;
                      break;
                    }
                  }
                  if (!placed) {
                    lx = mid.x + (-dy / len) * 48;
                    ly = mid.y + (dx / len) * 48;
                  }
                }
                const points = path.map(p => `${p.x},${p.y}`).join(' ');
                return (
                  <g key={edge.id}>
                    <polyline
                      points={points}
                      fill="none"
                      stroke={active ? 'var(--color-gold)' : 'var(--accent)'}
                      strokeWidth={active ? 3.5 : 2}
                      opacity={active ? 1 : 0.22}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      markerEnd={active ? 'url(#wt-arrow-active)' : 'url(#wt-arrow-fwd)'}
                    />
                    {label && active && (
                      <g transform={`translate(${lx}, ${ly})`}>
                        <rect
                          x={-labelW / 2}
                          y={-11}
                          width={labelW}
                          height={18}
                          rx={9}
                          fill="var(--bg-elevated)"
                          stroke="var(--border-default)"
                          strokeWidth={1}
                          opacity={0.96}
                        />
                        <text
                          textAnchor="middle"
                          dominantBaseline="central"
                          direction="ltr"
                          unicodeBidi="isolate"
                          y={0}
                          fontSize={10}
                          fontWeight={600}
                          fill="var(--text-primary)"
                        >
                          {label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {graph.blocks.map(block => {
                const fit = fittedBlockSize(block.type, lang);
                const active = !step || activeNodes.has(block.type);
                const highlighted = activeNodes.has(block.type);
                const icon = paletteIconUrl(block.type);
                const iconX = block.x + PAD_X;
                const textDrawX = iconX + ICON + GAP;
                const lineY0 = block.y + PAD_Y + LABEL_SIZE;
                return (
                  <g
                    key={block.id}
                    className={highlighted ? 'walkthrough-node is-active' : 'walkthrough-node'}
                    opacity={active ? 1 : 0.28}
                  >
                    <rect
                      x={block.x}
                      y={block.y}
                      width={block.w}
                      height={block.h}
                      rx={10}
                      fill={paletteColor(block.type)}
                      stroke={highlighted ? 'var(--color-gold)' : 'transparent'}
                      strokeWidth={highlighted ? 3 : 0}
                    />
                    {icon && (
                      <>
                        <rect
                          x={iconX - 2}
                          y={block.y + (block.h - ICON) / 2 - 2}
                          width={ICON + 4}
                          height={ICON + 4}
                          rx={4}
                          fill="#ffffff"
                        />
                        <image
                          href={icon}
                          x={iconX}
                          y={block.y + (block.h - ICON) / 2}
                          width={ICON}
                          height={ICON}
                          preserveAspectRatio="xMidYMid meet"
                        />
                      </>
                    )}
                    {fit.lines.map((line, i) => (
                      <text
                        key={i}
                        x={textDrawX}
                        y={lineY0 + i * (LABEL_SIZE + 3)}
                        textAnchor="start"
                        direction="ltr"
                        unicodeBidi="isolate"
                        fill="#fff"
                        fontSize={LABEL_SIZE}
                        fontWeight={700}
                        style={{ pointerEvents: 'none' }}
                      >
                        {line}
                      </text>
                    ))}
                    <text
                      x={textDrawX}
                      y={lineY0 + fit.lines.length * (LABEL_SIZE + 3) + 2}
                      textAnchor="start"
                      direction="ltr"
                      unicodeBidi="isolate"
                      fill="rgba(255,255,255,0.9)"
                      fontSize={SUB_SIZE}
                      style={{ pointerEvents: 'none' }}
                    >
                      {fit.sub}
                    </text>
                  </g>
                );
              })}

              {packetEdge && (
                <g className="walkthrough-packet" style={{ pointerEvents: 'none' }}>
                  <circle cx={packetEdge.x} cy={packetEdge.y} r={10} fill="var(--color-gold)" opacity={0.35} />
                  <circle
                    cx={packetEdge.x}
                    cy={packetEdge.y}
                    r={6}
                    fill="var(--color-gold)"
                    stroke="#fff"
                    strokeWidth={2.5}
                  />
                </g>
              )}
            </g>
          </svg>
        </div>
      )}

      <div className="walkthrough__panel">
        <p className="walkthrough__step-meta">
          {t('walkthroughStep', lang)} {steps.length ? stepIndex + 1 : 0} / {steps.length}
          {flow ? ` · ${localizedText(flow.title, lang)}` : ''}
        </p>
        <p className="walkthrough__caption">{step ? localizedText(step.caption, lang) : '—'}</p>

        <div
          className="walkthrough__panel-row walkthrough__panel-row--controls"
          role="group"
          aria-label={t('walkthroughControls', lang)}
        >
          <button type="button" className="walkthrough__btn" onClick={goPrev} aria-label={t('walkthroughPrev', lang)} disabled={stepIndex <= 0}>
            {rtl ? '▶' : '◀'}
          </button>
          <button
            type="button"
            className="walkthrough__btn walkthrough__btn--primary"
            onClick={() => setPlaying(p => !p)}
            aria-label={playing ? t('walkthroughPause', lang) : t('walkthroughPlay', lang)}
          >
            {playing ? '❚❚' : '▶'}
          </button>
          <button type="button" className="walkthrough__btn" onClick={goNext} aria-label={t('walkthroughNext', lang)} disabled={stepIndex >= maxStep}>
            {rtl ? '◀' : '▶'}
          </button>
          <button type="button" className="walkthrough__btn" onClick={() => fitView()} aria-label={t('walkthroughFitAll', lang)}>
            {t('walkthroughFitAll', lang)}
          </button>
          <div className="walkthrough__view-toggle" role="group" aria-label={t('walkthroughViewMode', lang)}>
            <button
              type="button"
              className={`walkthrough__btn walkthrough__btn--toggle${viewMode === '3d' ? ' is-on' : ''}`}
              onClick={() => setMode('3d')}
              aria-pressed={viewMode === '3d'}
            >
              {t('walkthroughView3d', lang)}
            </button>
            <button
              type="button"
              className={`walkthrough__btn walkthrough__btn--toggle${viewMode === '2d' ? ' is-on' : ''}`}
              onClick={() => setMode('2d')}
              aria-pressed={viewMode === '2d'}
            >
              {t('walkthroughView2d', lang)}
            </button>
          </div>
        </div>

        <div className="walkthrough__panel-row walkthrough__panel-row--selects">
          <label className="walkthrough__flow">
            <span>{t('walkthroughFlow', lang)}</span>
            <select
              value={flow?.id || ''}
              onChange={e => {
                setFlowId(e.target.value);
                setStepIndex(0);
                setPlaying(false);
                setPacketT(0);
              }}
              aria-label={t('walkthroughFlow', lang)}
            >
              {flows.map(f => (
                <option key={f.id} value={f.id}>
                  {localizedText(f.title, lang)}
                </option>
              ))}
            </select>
          </label>
          <label className="walkthrough__speed">
            <span>{t('walkthroughSpeed', lang)}</span>
            <select
              value={speed}
              onChange={e => setSpeed(Number(e.target.value) as (typeof SPEEDS)[number])}
              aria-label={t('walkthroughSpeed', lang)}
            >
              {SPEEDS.map(s => (
                <option key={s} value={s}>
                  {s}x
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="walkthrough__scrubber" dir="ltr">
          <span className="visually-hidden">{t('walkthroughScrubber', lang)}</span>
          <input
            type="range"
            min={0}
            max={maxStep}
            step={1}
            value={stepIndex}
            onChange={e => {
              setPlaying(false);
              setStepIndex(Number(e.target.value));
              setPacketT(0);
            }}
            aria-valuemin={0}
            aria-valuemax={maxStep}
            aria-valuenow={stepIndex}
            aria-label={t('walkthroughScrubber', lang)}
          />
        </label>
      </div>
    </div>
  );
}

export default SolutionWalkthrough;
