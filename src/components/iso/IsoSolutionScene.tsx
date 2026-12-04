import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { Lang } from '../../types';
import { localizedText, t } from '../../i18n';
import {
  resolveContainerLabel,
  type WalkthroughBlock,
  type WalkthroughContainer,
  type WalkthroughEdge,
} from '../../interactive/solutionFlows';
import {
  buildIsoScene,
  computeFitViewBox,
  FLOOR_PAD,
  floorPillRect,
  floorScreenRect,
  namePlateRect,
  nodeScreenRect,
  sceneContentBounds,
  type IsoFloor,
  type IsoNode,
  type Rect,
} from './isoLayout';
import { buildScreenEdgePath, pathLengthApprox, roundedPolylinePath } from './isoEdges';
import { measurePillWidth, placeLabels, pillProps, type IsoLabel } from './labels';
import {
  ACTIVE_LIFT,
  EDGE_STROKE_W,
  FIT_SIDE_PAD,
  GRID_STROKE,
  GRID_STROKE_OPACITY,
  GRID_STROKE_W,
  MAX_NODE_SCREEN_W,
  MAX_ZOOM,
  MIN_NODE_SCREEN_W,
  MIN_NODE_SCREEN_W_PHONE,
  MIN_OVERVIEW_PILL_PX,
  NODE_H,
  OUTLINE,
  PILL_FONT,
  PILL_H,
  PILL_STROKE_W,
  SCENE_BG,
  SHADOW_BLUR,
} from './project';
import {
  ARROW_INSET,
  HEAT_GLOW_BLUR,
  HOP_DWELL,
  MAX_DT,
  PACKET_SPEED,
  PACKET_SPEED_KIND,
  TWEEN,
  clamp01,
  ease,
  lerp,
} from './isoAnim';
import { renderFloorSlab, renderIsoNode } from './shapes';

export type IsoSceneProps = {
  lang: Lang;
  blocks: WalkthroughBlock[];
  containers: WalkthroughContainer[];
  edges: WalkthroughEdge[];
  activeEdgeKeys: Set<string>;
  activeNodes: Set<string>;
  /** Cumulative types/edges revealed through the current step. */
  revealedNodes?: Set<string>;
  revealedEdgeKeys?: Set<string>;
  packet?: { from: string; to: string } | null;
  reducedMotion: boolean;
  playing: boolean;
  speed: number;
  /** Phone (<500): vertical layout + focus-follow default. */
  focusFollow: boolean;
  fitToken: number;
  onSwipeStep?: (dir: -1 | 1) => void;
  ariaLabel: string;
};

type ViewBox = { x: number; y: number; w: number; h: number };

function lerpVb(a: ViewBox, b: ViewBox, t: number): ViewBox {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    w: lerp(a.w, b.w, t),
    h: lerp(a.h, b.h, t),
  };
}

function nodeScreenPts(n: IsoNode, lift = 0) {
  const r = nodeScreenRect(n);
  return [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x, y: r.y + r.h },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x + r.w / 2, y: r.y - lift },
  ];
}

const ENTER_LIFT_DEFAULT = 120;
const ENTER_LIFT_CLIENT = 26;

type PacketKind = 'request' | 'response' | 'message' | 'write' | 'fail';

function packetKindFor(fromType: string, toType: string): PacketKind {
  if (fromType === 'dlq' || toType === 'dlq') return 'fail';
  if (fromType === 'db' || fromType === 'replica' || fromType === 'cache') return 'response';
  if (fromType === 'queue' || toType === 'queue' || toType === 'worker') return 'message';
  if (toType === 'db' || toType === 'storage') return 'write';
  return 'request';
}

export function IsoSolutionScene(props: IsoSceneProps) {
  const {
    lang,
    blocks,
    containers,
    edges,
    activeEdgeKeys,
    activeNodes,
    revealedNodes: revealedNodesProp,
    revealedEdgeKeys: revealedEdgeKeysProp,
    packet,
    reducedMotion,
    playing,
    speed,
    focusFollow,
    fitToken,
    onSwipeStep,
    ariaLabel,
  } = props;
  const rtl = lang === 'ar';
  const phone = focusFollow;
  const revealedNodes = revealedNodesProp ?? activeNodes;
  const revealedEdgeKeys = revealedEdgeKeysProp ?? activeEdgeKeys;

  // Always pack left→right; phone uses step/focus camera rather than a vertical re-pack
  // (vertical packing shoved the crowd into floors and blew out 390 focus bounds).
  const scene = useMemo(
    () => buildIsoScene(blocks, containers, edges, { vertical: false }),
    [blocks, containers, edges],
  );

  const nodeById = useMemo(() => {
    const m = new Map<string, IsoNode>();
    for (const n of scene.nodes) m.set(n.id, n);
    return m;
  }, [scene.nodes]);

  const edgeScreen = useMemo(() => {
    const m = new Map<
      string,
      { d: string; pts: { x: number; y: number }[]; len: number; edge: (typeof scene.isoEdges)[0] }
    >();
    for (const e of scene.isoEdges) {
      const a = nodeById.get(e.fromId);
      const b = nodeById.get(e.toId);
      if (!a || !b || e.gridPath.length < 2) continue;
      const pts =
        e.screenPath && e.screenPath.length >= 2
          ? e.screenPath.map(p => ({ ...p }))
          : buildScreenEdgePath(a, b, e.gridPath, NODE_H * 0.5);
      const d = roundedPolylinePath(pts);
      m.set(e.id, { d, pts, len: pathLengthApprox(pts), edge: e });
    }
    return m;
  }, [scene.isoEdges, nodeById]);

  const wrapRef = useRef<HTMLDivElement>(null);
  const pathRefs = useRef(new Map<string, SVGPathElement>());
  const packetLayerRef = useRef<SVGGElement>(null);
  const lengthCache = useRef(new Map<string, number>());

  const [vb, setVb] = useState<ViewBox>({ x: -40, y: -40, w: 800, h: 480 });
  const vbTarget = useRef<ViewBox>(vb);
  const vbFrom = useRef<ViewBox>(vb);
  const vbTween = useRef<{ t0: number; dur: number; delay: number } | null>(null);
  const [wrapH, setWrapH] = useState(phone ? 340 : 520);

  const userCam = useRef<{ panX: number; panY: number; zoom: number }>({ panX: 0, panY: 0, zoom: 1 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const lastTap = useRef(0);
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null);
  /** Fit-all overview locks camera to whole graph until the next step. */
  const forceFitAll = useRef(false);
  const prevRevealed = useRef<Set<string>>(new Set());
  const [enterAt, setEnterAt] = useState<Map<string, number>>(() => new Map());
  const [nowMs, setNowMs] = useState(0);
  /** Desktop may start overview; phone (390) always starts step/focus. */
  const [overviewMode, setOverviewMode] = useState(() => !phone);
  /** SVG font multiplier so overview pills stay ≥ MIN_OVERVIEW_PILL_PX on screen. */
  const [labelScale, setLabelScale] = useState(1);

  const allBounds = useMemo(() => {
    const edgePts: { x: number; y: number }[] = [];
    for (const e of edgeScreen.values()) edgePts.push(...e.pts);
    return sceneContentBounds(scene.nodes, scene.floors, edgePts, FIT_SIDE_PAD, ACTIVE_LIFT);
  }, [scene, edgeScreen]);

  // Edge labels first so focusBounds can keep them inside the frame.
  const labels: IsoLabel[] = useMemo(() => {
    const obstacles: { x: number; y: number; w: number; h: number }[] = [];
    const hard: { x: number; y: number; w: number; h: number }[] = [];
    for (const n of scene.nodes) {
      const r = nodeScreenRect(n);
      obstacles.push({ x: r.x - 10, y: r.y - 10, w: r.w + 20, h: r.h + 20 });
      const name = namePlateRect(n);
      obstacles.push({ x: name.x - 10, y: name.y - 8, w: name.w + 20, h: name.h + 16 });
      hard.push({ x: name.x - 8, y: name.y - 6, w: name.w + 16, h: name.h + 12 });
    }
    for (const f of scene.floors) {
      // Match render: step mode hugs only revealed members so title sits on the visible slab.
      const visible = f.memberIds
        .map(id => nodeById.get(id))
        .filter((n): n is NonNullable<typeof n> => !!n && (overviewMode || revealedNodes.has(n.type)));
      if (!visible.length) continue;
      const hugged = overviewMode
        ? f
        : {
            ...f,
            gx: Math.min(...visible.map(m => m.gx)) - FLOOR_PAD,
            gy: Math.min(...visible.map(m => m.gy)) - FLOOR_PAD,
            w: Math.max(...visible.map(m => m.gx + m.w)) + FLOOR_PAD - (Math.min(...visible.map(m => m.gx)) - FLOOR_PAD),
            d: Math.max(...visible.map(m => m.gy + m.d)) + FLOOR_PAD - (Math.min(...visible.map(m => m.gy)) - FLOOR_PAD),
          };
      const r = floorScreenRect(hugged);
      obstacles.push({ x: r.x - 12, y: r.y - 12, w: r.w + 24, h: r.h + 24 });
      const title = localizedText(
        typeof hugged.label === 'string' ? { en: hugged.label, ar: hugged.label } : hugged.label,
        lang,
      );
      if (title) {
        const tw = measurePillWidth(title, overviewMode ? PILL_FONT * labelScale : PILL_FONT);
        const pill = floorPillRect(hugged, tw);
        hard.push({ x: pill.x - 10, y: pill.y - 10, w: pill.w + 20, h: pill.h + 20 });
        obstacles.push({ x: pill.x - 10, y: pill.y - 10, w: pill.w + 20, h: pill.h + 20 });
      }
    }
    const candidates: {
      id: string;
      text: string;
      prefer?: { x: number; y: number };
      path?: { x: number; y: number }[];
      kind?: IsoLabel['kind'];
    }[] = [];
    for (const e of scene.isoEdges) {
      const active =
        activeEdgeKeys.has(e.key) ||
        (packet && e.fromType === packet.from && e.toType === packet.to);
      if (!active || !e.label) continue;
      const sc = edgeScreen.get(e.id);
      if (!sc?.pts.length) continue;
      const mid = sc.pts[Math.floor((sc.pts.length - 1) / 2)];
      candidates.push({
        id: `e-${e.id}`,
        text: localizedText(e.label, lang),
        prefer: { x: mid.x, y: mid.y },
        path: sc.pts,
        kind: 'edge',
      });
    }
    return placeLabels(candidates, obstacles, hard);
  }, [scene, lang, activeEdgeKeys, packet, edgeScreen, overviewMode, revealedNodes, nodeById, labelScale]);

  const focusBounds = useMemo(() => {
    // Frame active + already-revealed neighbors so dimmed crowd/blocks aren't sliced.
    const revealed = scene.nodes.filter(n => revealedNodes.has(n.type));
    const useList = revealed.length
      ? revealed
      : scene.nodes.filter(n => activeNodes.has(n.type)).length
        ? scene.nodes.filter(n => activeNodes.has(n.type))
        : scene.nodes;
    const pts: { x: number; y: number }[] = [];
    const pad = FIT_SIDE_PAD + 36;
    for (const n of useList) pts.push(...nodeScreenPts(n, ACTIVE_LIFT + 6));
    for (const f of scene.floors) {
      const visible = f.memberIds
        .map(id => nodeById.get(id))
        .filter((n): n is IsoNode => !!n && useList.some(u => u.id === n.id));
      if (!visible.length) continue;
      // Hug visible members only — don't let the full authored floor pull the camera out.
      const gx = Math.min(...visible.map(m => m.gx)) - FLOOR_PAD;
      const gy = Math.min(...visible.map(m => m.gy)) - FLOOR_PAD;
      const w = Math.max(...visible.map(m => m.gx + m.w)) + FLOOR_PAD - gx;
      const d = Math.max(...visible.map(m => m.gy + m.d)) + FLOOR_PAD - gy;
      const r = floorScreenRect({ ...f, gx, gy, w, d });
      pts.push({ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y + r.h });
    }
    for (const e of scene.isoEdges) {
      if (!activeEdgeKeys.has(e.key) && !revealedEdgeKeys.has(e.key)) continue;
      const sc = edgeScreen.get(e.id);
      if (sc) pts.push(...sc.pts);
    }
    for (const lab of labels) {
      pts.push(
        { x: lab.x - 8, y: lab.y - 8 },
        { x: lab.x + lab.w + 8, y: lab.y + lab.h + 8 },
      );
    }
    if (!pts.length) return allBounds;
    const minX = Math.min(...pts.map(p => p.x)) - pad;
    const minY = Math.min(...pts.map(p => p.y)) - pad;
    const maxX = Math.max(...pts.map(p => p.x)) + pad;
    const maxY = Math.max(...pts.map(p => p.y)) + pad;
    return {
      x: minX,
      y: minY,
      w: Math.max(120, maxX - minX),
      h: Math.max(120, maxY - minY),
    } satisfies Rect;
  }, [
    scene,
    activeNodes,
    activeEdgeKeys,
    revealedNodes,
    revealedEdgeKeys,
    edgeScreen,
    allBounds,
    nodeById,
    labels,
  ]);

  const applyCamera = useCallback(
    (target: ViewBox | null, animate: boolean, overview = false, camDelay = 0) => {
      if (!target || !wrapRef.current) return;
      const rect = wrapRef.current.getBoundingClientRect();
      const vw = Math.max(220, rect.width);
      let maxH = phone
        ? Math.min(520, window.innerHeight * 0.58)
        : Math.min(1100, Math.max(520, window.innerHeight * 0.78));
      const minH = phone ? 320 : 460;
      const isOverview = overview || forceFitAll.current;
      const minPx = phone ? MIN_NODE_SCREEN_W_PHONE : MIN_NODE_SCREEN_W;
      const maxPx = phone ? undefined : MAX_NODE_SCREEN_W;
      const sidePad = isOverview ? FIT_SIDE_PAD : FIT_SIDE_PAD + 10;

      // Prefer a wrap height that lets focus targets hit readable size without cropping.
      if (!isOverview) {
        const nodeIsoW = 14 * 8;
        // Aim near the mid of [minPx, maxPx] without exceeding the max-node cap.
        const wantPx = maxPx ? Math.min(maxPx, Math.max(minPx, 120)) : minPx;
        const want = wantPx / nodeIsoW;
        const heightForReadable = Math.ceil(target.h * want + sidePad * 2) + 24;
        if (target.w * want <= vw - sidePad * 2) {
          maxH = Math.max(maxH, Math.min(1100, heightForReadable));
        }
      } else {
        // Dense overview: grow canvas height so scale (and pills) stay readable when height-bound.
        const needScale = MIN_OVERVIEW_PILL_PX / PILL_FONT;
        const heightForPills = Math.ceil(target.h * needScale + sidePad * 2) + 32;
        maxH = Math.max(maxH, Math.min(1100, heightForPills));
      }

      const usedH = Math.ceil(
        Math.max(
          minH,
          Math.min(
            maxH,
            target.h *
              Math.min(
                MAX_ZOOM,
                maxPx ? maxPx / (14 * 8) : MAX_ZOOM,
                (vw - sidePad * 2) / target.w,
                (maxH - sidePad * 2) / target.h,
              ) +
              sidePad * 2,
          ),
        ),
      );
      setWrapH(usedH);

      const refit = computeFitViewBox(target, vw, usedH, {
        overview: isOverview,
        phone,
        sidePad,
        maxZoom: MAX_ZOOM,
        minNodePx: isOverview ? undefined : minPx,
        maxNodePx: isOverview ? undefined : maxPx,
      });
      const zoom = userCam.current.zoom;
      const next: ViewBox = {
        x: refit.viewBox.x + userCam.current.panX - (refit.viewBox.w / zoom - refit.viewBox.w) / 2,
        y: refit.viewBox.y + userCam.current.panY - (refit.viewBox.h / zoom - refit.viewBox.h) / 2,
        w: refit.viewBox.w / zoom,
        h: refit.viewBox.h / zoom,
      };
      // Overview: if width-bound keeps pills tiny, enlarge SVG font to hit the floor.
      const screenScale = vw / next.w;
      const pillPx = PILL_FONT * screenScale;
      if (isOverview && pillPx < MIN_OVERVIEW_PILL_PX - 0.1) {
        setLabelScale(MIN_OVERVIEW_PILL_PX / Math.max(0.01, pillPx));
      } else {
        setLabelScale(1);
      }
      vbTarget.current = next;
      if (!animate || reducedMotion) {
        vbFrom.current = next;
        vbTween.current = null;
        setVb(next);
      } else {
        vbFrom.current = vb;
        vbTween.current = {
          t0: performance.now(),
          dur: TWEEN.move,
          delay: camDelay,
        };
      }
    },
    [phone, reducedMotion, vb],
  );

  const fitAll = useCallback(() => {
    userCam.current = { panX: 0, panY: 0, zoom: 1 };
    forceFitAll.current = true;
    setOverviewMode(true);
    applyCamera(allBounds, true, true, 0);
  }, [allBounds, applyCamera]);

  const didInitStep = useRef(false);
  const prevStepKey = useRef('');
  const stepKey = useMemo(() => {
    return `${[...activeNodes].sort().join(',')}|${[...activeEdgeKeys].sort().join(',')}`;
  }, [activeNodes, activeEdgeKeys]);

  // Step change → leave overview and frame active nodes.
  useEffect(() => {
    if (!didInitStep.current) {
      didInitStep.current = true;
      prevStepKey.current = stepKey;
      // Phone: step/focus from the first frame. Desktop: Fit-all overview.
      if (phone) {
        forceFitAll.current = false;
        setOverviewMode(false);
        applyCamera(focusBounds, false, false, 0);
      } else {
        forceFitAll.current = true;
        setOverviewMode(true);
        applyCamera(allBounds, false, true, 0);
      }
      return;
    }
    if (prevStepKey.current !== stepKey) {
      prevStepKey.current = stepKey;
      forceFitAll.current = false;
      setOverviewMode(false);
      applyCamera(focusBounds, true, false, 0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepKey, allBounds, focusBounds, phone]);

  // Fit-all token / layout changes while overview is locked.
  useEffect(() => {
    if (!forceFitAll.current) return;
    applyCamera(allBounds, true, true, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitToken, allBounds]);

  // Initial + resize.
  useEffect(() => {
    if (phone) {
      forceFitAll.current = false;
      setOverviewMode(false);
      applyCamera(focusBounds, false, false, 0);
    } else {
      forceFitAll.current = true;
      setOverviewMode(true);
      applyCamera(allBounds, false, true, 0);
    }
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      applyCamera(
        forceFitAll.current ? allBounds : focusBounds,
        false,
        forceFitAll.current,
        0,
      );
    });
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene.nodes, scene.floors, phone]);

  // Enter tweens for newly revealed nodes
  useEffect(() => {
    const prev = prevRevealed.current;
    const newly: string[] = [];
    for (const t of revealedNodes) {
      if (!prev.has(t)) newly.push(t);
    }
    prevRevealed.current = new Set(revealedNodes);
    if (!newly.length) return;
    const t0 = performance.now();
    setEnterAt(m => {
      const next = new Map(m);
      newly.forEach((type, i) => next.set(type, t0 + i * TWEEN.stagger));
      return next;
    });
    if (!reducedMotion) {
      const end = t0 + newly.length * TWEEN.stagger + TWEEN.enter + 32;
      const tick = () => {
        setNowMs(performance.now());
        if (performance.now() < end) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }, [revealedNodes, reducedMotion]);

  const grid = useMemo(() => {
    if (!allBounds) return null;
    // Tile iso-grid pattern (28×14 diamond) across content bounds
    return (
      <rect
        className="iso-grid"
        x={allBounds.x - 40}
        y={allBounds.y - 40}
        width={allBounds.w + 80}
        height={allBounds.h + 80}
        fill="url(#iso-grid)"
      />
    );
  }, [allBounds]);

  // rAF packets
  useEffect(() => {
    let raf = 0;
    let last = 0;
    let builtKey = '';
    const packetEls: {
      el: SVGGElement;
      pathId: string;
      offset: number;
      dist: number;
      kind: PacketKind;
      reverse: boolean;
      failAt?: number;
    }[] = [];
    const layer = packetLayerRef.current;

    const makePacketEl = (kind: PacketKind) => {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', `iso-packet iso-packet--${kind}`);
      if (kind === 'request') {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('r', '4.3');
        c.setAttribute('fill', '#E67E22');
        c.setAttribute('stroke', OUTLINE);
        c.setAttribute('stroke-width', '1.5');
        g.appendChild(c);
      } else if (kind === 'response') {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('r', '3.6');
        c.setAttribute('fill', 'none');
        c.setAttribute('stroke', '#2f8a43');
        c.setAttribute('stroke-width', '2.1');
        g.appendChild(c);
      } else if (kind === 'message') {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        r.setAttribute('x', '-4.8');
        r.setAttribute('y', '-4.8');
        r.setAttribute('width', '9.6');
        r.setAttribute('height', '9.6');
        r.setAttribute('rx', '2.4');
        r.setAttribute('fill', '#F1C40F');
        r.setAttribute('stroke', OUTLINE);
        r.setAttribute('stroke-width', '1.5');
        g.appendChild(r);
      } else if (kind === 'write') {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        r.setAttribute('x', '-4.2');
        r.setAttribute('y', '-4.2');
        r.setAttribute('width', '8.4');
        r.setAttribute('height', '8.4');
        r.setAttribute('rx', '2');
        r.setAttribute('fill', OUTLINE);
        r.setAttribute('stroke', OUTLINE);
        r.setAttribute('stroke-width', '1.5');
        g.appendChild(r);
      } else {
        // fail / kill look
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('r', '3.6');
        c.setAttribute('fill', 'none');
        c.setAttribute('stroke', '#c0392b');
        c.setAttribute('stroke-width', '2.1');
        g.appendChild(c);
      }
      return g;
    };

    const burstAt = (x: number, y: number, kind: 'fail' | 'ok') => {
      if (!layer) return;
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', `iso-fx iso-fx--${kind}`);
      g.setAttribute('transform', `translate(${x} ${y})`);
      if (kind === 'fail') {
        const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        ring.setAttribute('r', '5');
        ring.setAttribute('class', 'iso-fx-ring');
        ring.setAttribute('fill', '#e5534b');
        ring.setAttribute('stroke', '#8f2a22');
        ring.setAttribute('stroke-width', '1.4');
        g.appendChild(ring);
        const xPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        xPath.setAttribute('d', 'M-3.6,-3.6 L3.6,3.6 M3.6,-3.6 L-3.6,3.6');
        xPath.setAttribute('class', 'iso-fx-x');
        xPath.setAttribute('fill', 'none');
        xPath.setAttribute('stroke', '#fff');
        xPath.setAttribute('stroke-width', '1.9');
        xPath.setAttribute('stroke-linecap', 'round');
        g.appendChild(xPath);
      } else {
        const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        ring.setAttribute('r', '4.3');
        ring.setAttribute('class', 'iso-fx-ring');
        ring.setAttribute('fill', 'none');
        ring.setAttribute('stroke', '#3fa456');
        ring.setAttribute('stroke-width', '1.6');
        g.appendChild(ring);
      }
      layer.appendChild(g);
      setTimeout(() => g.remove(), kind === 'fail' ? 700 : 500);
    };

    const rebuildPackets = () => {
      if (!layer || reducedMotion) return false;
      const active = [...edgeScreen.entries()].filter(([, v]) => {
        const e = v.edge;
        return (
          activeEdgeKeys.has(e.key) ||
          (packet && e.fromType === packet.from && e.toType === packet.to)
        );
      });
      if (active.some(([id]) => !pathRefs.current.get(id))) return false;
      const key = active.map(([id]) => id).join('|') + `:${packet?.from}->${packet?.to}`;
      if (key === builtKey) return true;
      builtKey = key;
      packetEls.length = 0;
      layer.replaceChildren();
      for (const [id] of active) {
        const pathEl = pathRefs.current.get(id)!;
        const total = pathEl.getTotalLength();
        lengthCache.current.set(id, total);
        if (!total || total < 8) continue;
        const v = edgeScreen.get(id)!;
        const kind = packetKindFor(v.edge.fromType, v.edge.toType);
        const reverse = kind === 'response';
        const count = kind === 'message' ? 4 : 3;
        for (let i = 0; i < count; i++) {
          const g = makePacketEl(kind);
          layer.appendChild(g);
          packetEls.push({
            el: g,
            pathId: id,
            offset: (i / count) * total,
            dist: 0,
            kind,
            reverse,
            failAt: kind === 'fail' ? 0.72 : undefined,
          });
        }
      }
      return true;
    };

    const tick = (ts: number) => {
      if (!last) last = ts;
      const dt = Math.min(MAX_DT, (ts - last) / 1000);
      last = ts;

      if (vbTween.current) {
        const { t0, dur, delay } = vbTween.current;
        const u = clamp01((ts - t0 - (delay || 0)) / dur);
        if (ts >= t0 + (delay || 0)) {
          setVb(lerpVb(vbFrom.current, vbTarget.current, ease.inOut(u)));
        }
        if (u >= 1) vbTween.current = null;
      }

      rebuildPackets();
      if (!reducedMotion && packetEls.length) {
        for (const p of packetEls) {
          const pathEl = pathRefs.current.get(p.pathId);
          if (!pathEl) continue;
          let total = lengthCache.current.get(p.pathId);
          if (total == null) {
            total = pathEl.getTotalLength();
            lengthCache.current.set(p.pathId, total);
          }
          if (!total) continue;
          const kindMul = PACKET_SPEED_KIND[p.kind] ?? 1;
          const rate = PACKET_SPEED * kindMul * (playing ? speed : speed * 0.55);
          const travelEnd = Math.max(8, total - ARROW_INSET);
          const travelStart = p.reverse ? ARROW_INSET : 0;
          p.dist += dt * rate;
          const span = Math.max(1, travelEnd - travelStart);
          let along = (p.offset + p.dist) % (span + HOP_DWELL * rate);
          if (along > span) {
            // hop dwell
            p.el.style.opacity = '0';
            continue;
          }
          p.el.style.opacity = '1';
          let pos = travelStart + along;
          if (p.reverse) pos = total - (travelStart + along);
          if (p.failAt != null && along / span > p.failAt) {
            const pt = pathEl.getPointAtLength(Math.max(0, Math.min(total, pos)));
            burstAt(pt.x, pt.y, 'fail');
            p.dist = 0;
            p.offset = Math.random() * span;
            continue;
          }
          const pt = pathEl.getPointAtLength(Math.max(0, Math.min(total, pos)));
          p.el.setAttribute('transform', `translate(${pt.x} ${pt.y})`);
          if (p.reverse) p.el.classList.add('iso-packet--back');
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (layer) layer.replaceChildren();
    };
  }, [activeEdgeKeys, packet, reducedMotion, playing, speed, edgeScreen, fitToken]);

  useEffect(() => {
    if (reducedMotion) return;
    for (const [id, v] of edgeScreen) {
      const el = pathRefs.current.get(id);
      if (!el) continue;
      const active =
        activeEdgeKeys.has(v.edge.key) ||
        (packet && v.edge.fromType === packet.from && v.edge.toType === packet.to);
      const len = lengthCache.current.get(id) ?? el.getTotalLength();
      lengthCache.current.set(id, len);
      if (active) {
        el.style.strokeDasharray = `${len}`;
        el.style.strokeDashoffset = `${len}`;
        el.getBoundingClientRect();
        // Reference draw-in: yf.draw = 560ms, ease roughly cubic
        el.style.transition = `stroke-dashoffset ${TWEEN.draw}ms cubic-bezier(0.65,0,0.35,1)`;
        el.style.strokeDashoffset = '0';
      } else {
        el.style.transition = 'none';
        el.style.strokeDasharray = '';
        el.style.strokeDashoffset = '';
      }
    }
  }, [activeEdgeKeys, packet, edgeScreen, reducedMotion, fitToken]);

  const onWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.92 : 1.08;
    userCam.current.zoom = Math.max(0.45, Math.min(2.6, userCam.current.zoom * factor));
    applyCamera(forceFitAll.current || !phone ? allBounds : focusBounds, false);
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    swipe.current = { x: e.clientX, y: e.clientY, t: performance.now() };
    const now = performance.now();
    if (now - lastTap.current < 280 && pointers.current.size === 1) {
      userCam.current.zoom = userCam.current.zoom > 1.2 ? 1 : 1.55;
      applyCamera(forceFitAll.current || !phone ? allBounds : focusBounds, true);
      lastTap.current = 0;
    } else {
      lastTap.current = now;
    }
    if (pointers.current.size === 2) {
      const pts = [...pointers.current.values()];
      pinch.current = {
        dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
        zoom: userCam.current.zoom,
      };
      drag.current = null;
      return;
    }
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      panX: userCam.current.panX,
      panY: userCam.current.panY,
    };
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    if (pointers.current.has(e.pointerId)) {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pointers.current.size === 2 && pinch.current) {
      const pts = [...pointers.current.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      userCam.current.zoom = Math.max(
        0.45,
        Math.min(2.6, pinch.current.zoom * (dist / (pinch.current.dist || 1))),
      );
      applyCamera(forceFitAll.current || !phone ? allBounds : focusBounds, false);
      return;
    }
    if (drag.current && pointers.current.size === 1) {
      const scale = vb.w / Math.max(1, wrapRef.current?.clientWidth || 1);
      userCam.current.panX = drag.current.panX - (e.clientX - drag.current.x) * scale;
      userCam.current.panY = drag.current.panY - (e.clientY - drag.current.y) * scale;
      applyCamera(forceFitAll.current || !phone ? allBounds : focusBounds, false);
    }
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    if (swipe.current && onSwipeStep && pointers.current.size <= 1) {
      const dx = e.clientX - swipe.current.x;
      const dy = e.clientY - swipe.current.y;
      const dt = performance.now() - swipe.current.t;
      if (dt < 420 && Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        forceFitAll.current = false;
        onSwipeStep(rtl ? (dx > 0 ? 1 : -1) : dx < 0 ? 1 : -1);
      }
    }
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) drag.current = null;
    swipe.current = null;
  };

  useEffect(() => {
    const handler = () => fitAll();
    window.addEventListener('iso-fit-all', handler);
    return () => window.removeEventListener('iso-fit-all', handler);
  }, [fitAll]);

  const sortedPaint = useMemo(() => {
    type Item =
      | { kind: 'floor'; id: string; depth: number; floor: (typeof scene.floors)[0] }
      | { kind: 'node'; id: string; depth: number; node: IsoNode };
    const items: Item[] = [
      ...scene.floors.map(f => ({ kind: 'floor' as const, id: f.id, depth: f.depth, floor: f })),
      ...scene.nodes.map(n => ({ kind: 'node' as const, id: n.id, depth: n.depth, node: n })),
    ];
    items.sort((a, b) => a.depth - b.depth);
    return items;
  }, [scene]);

  // Legend anchor in viewBox bottom-left of current camera
  const legendX = vb.x + 12;
  const legendY = vb.y + vb.h - 28;

  return (
    <div
      ref={wrapRef}
      className="walkthrough__canvas-wrap walkthrough__canvas-wrap--iso"
      style={{ height: wrapH, minHeight: wrapH, background: SCENE_BG }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
    >
      <svg
        className="walkthrough__svg walkthrough__svg--iso"
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={ariaLabel}
        direction="ltr"
      >
        <defs>
          <filter id="iso-blur-sm" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.2" />
          </filter>
          <filter id="iso-blur-lg" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation={SHADOW_BLUR} />
          </filter>
          <filter id="iso-glow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation={HEAT_GLOW_BLUR} />
          </filter>
          <marker
            id="iso-arrow"
            viewBox="0 0 10 10"
            refX="8.6"
            refY="5"
            markerWidth="5.2"
            markerHeight="5.2"
            orient="auto-start-reverse"
            markerUnits="strokeWidth"
          >
            <path d="M1,1.2 L9,5 L1,8.8 Z" fill={OUTLINE} stroke={OUTLINE} strokeWidth={1} strokeLinejoin="round" />
          </marker>
          <marker
            id="iso-arrow-active"
            viewBox="0 0 10 10"
            refX="8.6"
            refY="5"
            markerWidth="5.2"
            markerHeight="5.2"
            orient="auto-start-reverse"
            markerUnits="strokeWidth"
          >
            <path d="M1,1.2 L9,5 L1,8.8 Z" fill="#C47A2C" stroke="#C47A2C" strokeWidth={1} strokeLinejoin="round" />
          </marker>
          <pattern id="iso-grid" patternUnits="userSpaceOnUse" x="0" y="-7" width="28" height="14">
            <path
              d="M0 7 L14 0 L28 7 L14 14 Z"
              fill="none"
              stroke={GRID_STROKE}
              strokeOpacity={GRID_STROKE_OPACITY}
              strokeWidth={GRID_STROKE_W}
            />
          </pattern>
        </defs>

        {grid}

        {/* Floors under edges (reference layer order: floor → links → ents) */}
        {sortedPaint
          .filter(item => item.kind === 'floor')
          .map(item => {
            const f = item.floor as IsoFloor;
            const visibleMembers = f.memberIds
              .map(id => nodeById.get(id))
              .filter((n): n is IsoNode => !!n && (overviewMode || revealedNodes.has(n.type)));
            if (!visibleMembers.length) return null;
            // Step mode: hug only currently-visible members so empty slab doesn't dominate.
            let gx = f.gx;
            let gy = f.gy;
            let w = f.w;
            let d = f.d;
            if (!overviewMode) {
              gx = Math.min(...visibleMembers.map(m => m.gx)) - FLOOR_PAD;
              gy = Math.min(...visibleMembers.map(m => m.gy)) - FLOOR_PAD;
              w = Math.max(...visibleMembers.map(m => m.gx + m.w)) + FLOOR_PAD - gx;
              d = Math.max(...visibleMembers.map(m => m.gy + m.d)) + FLOOR_PAD - gy;
            }
            return renderFloorSlab({
              id: f.id,
              gx,
              gy,
              w,
              d,
              label: resolveContainerLabel(f.label, lang),
              rtl,
              fontScale: overviewMode ? labelScale : 1,
            });
          })}

        <g className="iso-edges">
          {[...edgeScreen.entries()].map(([id, v]) => {
            // Step mode: only revealed edges. Overview: every edge, full ink + arrows.
            const revealed =
              overviewMode ||
              revealedEdgeKeys.has(v.edge.key) ||
              (packet && v.edge.fromType === packet.from && v.edge.toType === packet.to);
            if (!revealed) return null;
            const active =
              !overviewMode &&
              (activeEdgeKeys.has(v.edge.key) ||
                (packet && v.edge.fromType === packet.from && v.edge.toType === packet.to));
            return (
              <path
                key={id}
                data-edge-id={id}
                ref={el => {
                  if (el) pathRefs.current.set(id, el);
                  else pathRefs.current.delete(id);
                }}
                d={v.d}
                fill="none"
                stroke={active ? '#C47A2C' : OUTLINE}
                strokeWidth={EDGE_STROKE_W}
                opacity={overviewMode || active ? 1 : 0.28}
                strokeLinejoin="round"
                strokeLinecap="round"
                markerEnd={active ? 'url(#iso-arrow-active)' : 'url(#iso-arrow)'}
              />
            );
          })}
        </g>

        {/* Nodes above edges so links tuck under clay silhouettes */}
        {sortedPaint
          .filter(item => item.kind === 'node')
          .map(item => {
            const n = item.node;
            // Overview: all nodes full color. Step: only cumulative revealed — no ghost leftovers.
            if (!overviewMode && revealedNodes.size > 0 && !revealedNodes.has(n.type)) {
              return null;
            }
            const isActive = !overviewMode && activeNodes.size > 0 && activeNodes.has(n.type);
            // Overview never dims. Step dims inactive-but-revealed only.
            const dimmed = !overviewMode && activeNodes.size > 0 && !activeNodes.has(n.type);
            const heat = n.type === 'dlq' && isActive ? 0.85 : isActive ? 0.4 : 0;
            const enteredAt = enterAt.get(n.type);
            let enterLift = 0;
            let enterOp = 1;
            if (!overviewMode && enteredAt != null && !reducedMotion) {
              const u = clamp01((nowMs - enteredAt) / TWEEN.enter);
              const e = ease.out(u);
              const lift0 = n.type === 'client' ? ENTER_LIFT_CLIENT : ENTER_LIFT_DEFAULT;
              enterLift = lerp(lift0, 0, ease.back(u));
              enterOp = e;
            }
            return renderIsoNode({
              id: n.id,
              type: n.type,
              gx: n.gx,
              gy: n.gy,
              active: isActive,
              dimmed,
              lang,
              heat,
              enterLift,
              opacity: (dimmed ? 0.38 : 1) * enterOp,
            });
          })}

        <g ref={packetLayerRef} className="iso-packets" style={{ pointerEvents: 'none' }} />

        {reducedMotion &&
          [...edgeScreen.entries()].map(([id, v]) => {
            const active =
              activeEdgeKeys.has(v.edge.key) ||
              (packet && v.edge.fromType === packet.from && v.edge.toType === packet.to);
            if (!active) return null;
            const mid = v.pts[Math.floor(v.pts.length / 2)];
            return (
              <circle
                key={`rm-${id}`}
                cx={mid.x}
                cy={mid.y}
                r={7}
                fill="#E67E22"
                stroke="#fff"
                strokeWidth={2}
              />
            );
          })}

        <g className="iso-labels">
          {labels.map(label => {
            const fs = (overviewMode ? labelScale : 1) * PILL_FONT;
            const scaled: IsoLabel = {
              ...label,
              w: measurePillWidth(label.text, fs),
              h: PILL_H * (overviewMode ? labelScale : 1),
              fontSize: fs,
              // Keep center when scaling up in overview
              x: label.x + label.w / 2 - measurePillWidth(label.text, fs) / 2,
              y: label.y + label.h / 2 - (PILL_H * (overviewMode ? labelScale : 1)) / 2,
            };
            const p = pillProps(scaled, fs);
            return (
              <g key={label.id} className="pill">
                <rect {...p.shadow} />
                <rect {...p.body} fill="#fbf6ef" stroke={OUTLINE} strokeWidth={PILL_STROKE_W} />
                <text
                  x={p.textX}
                  y={p.textY}
                  textAnchor="middle"
                  fontSize={fs}
                  fontWeight={700}
                  fontFamily='ui-sans-serif, system-ui, "Segoe UI", "Noto Sans Arabic", sans-serif'
                  fill={OUTLINE}
                  direction={rtl ? 'rtl' : 'ltr'}
                  unicodeBidi="isolate"
                  style={{ pointerEvents: 'none' }}
                >
                  {label.text}
                </text>
              </g>
            );
          })}
        </g>

        {/* Packet legend — request / response / failed */}
        <g className="iso-legend" transform={`translate(${legendX}, ${legendY})`} opacity={0.95}>
          <circle cx={6} cy={0} r={4.3} fill="#E67E22" stroke={OUTLINE} strokeWidth={1.5} />
          <text x={14} y={1} fontSize={10} fontWeight={700} fill={OUTLINE} dominantBaseline="central">
            {t('isoLegendRequest', lang)}
          </text>
          <circle cx={90} cy={0} r={3.6} fill="none" stroke="#2f8a43" strokeWidth={2.1} />
          <text x={98} y={1} fontSize={10} fontWeight={700} fill={OUTLINE} dominantBaseline="central">
            {t('isoLegendResponse', lang)}
          </text>
          <circle cx={174} cy={0} r={3.6} fill="none" stroke="#c0392b" strokeWidth={2.1} />
          <path d="M170.4,-3.6 L177.6,3.6 M177.6,-3.6 L170.4,3.6" stroke="#c0392b" strokeWidth={1.4} strokeLinecap="round" />
          <text x={186} y={1} fontSize={10} fontWeight={700} fill={OUTLINE} dominantBaseline="central">
            {t('isoLegendFailed', lang)}
          </text>
        </g>
      </svg>
    </div>
  );
}

export default IsoSolutionScene;
