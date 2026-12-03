import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { Lang } from '../../types';
import { localizedText } from '../../i18n';
import { paletteLabel } from '../../interactive/palette';
import {
  resolveContainerLabel,
  type WalkthroughBlock,
  type WalkthroughContainer,
  type WalkthroughEdge,
} from '../../interactive/solutionFlows';
import { buildIsoScene, nodeCenterScreen, type IsoNode } from './isoLayout';
import { buildScreenEdgePath, pathLengthApprox, roundedPolylinePath } from './isoEdges';
import { placeLabels, pillProps, type IsoLabel } from './labels';
import { ACTIVE_LIFT, GRID_STROKE, NODE_D, NODE_H, NODE_W, SCENE_BG, iso } from './project';
import { renderFloorSlab, renderIsoNode } from './shapes';

export type IsoSceneProps = {
  lang: Lang;
  blocks: WalkthroughBlock[];
  containers: WalkthroughContainer[];
  edges: WalkthroughEdge[];
  activeEdgeKeys: Set<string>;
  activeNodes: Set<string>;
  /** Packet ends by component type (from/to). */
  packet?: { from: string; to: string } | null;
  reducedMotion: boolean;
  playing: boolean;
  speed: number;
  /** Phone: follow active nodes each step. */
  focusFollow: boolean;
  fitToken: number;
  onSwipeStep?: (dir: -1 | 1) => void;
  ariaLabel: string;
};

type ViewBox = { x: number; y: number; w: number; h: number };

const PACKET_SPEED = 155; // px/s
const MAX_DT = 0.05;

function easeOutCubic(t: number) {
  return 1 - (1 - t) ** 3;
}

function lerpVb(a: ViewBox, b: ViewBox, t: number): ViewBox {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    w: a.w + (b.w - a.w) * t,
    h: a.h + (b.h - a.h) * t,
  };
}

function boundsOfPoints(pts: { x: number; y: number }[], pad = 48): ViewBox | null {
  if (!pts.length) return null;
  const minX = Math.min(...pts.map(p => p.x)) - pad;
  const minY = Math.min(...pts.map(p => p.y)) - pad;
  const maxX = Math.max(...pts.map(p => p.x)) + pad;
  const maxY = Math.max(...pts.map(p => p.y)) + pad;
  return { x: minX, y: minY, w: Math.max(80, maxX - minX), h: Math.max(80, maxY - minY) };
}

function nodeScreenPts(n: IsoNode, lift = 0) {
  const z = lift;
  const corners = [
    iso(n.gx, n.gy, z),
    iso(n.gx + NODE_W, n.gy, z),
    iso(n.gx, n.gy + NODE_D, z),
    iso(n.gx + NODE_W, n.gy + NODE_D, z),
    iso(n.gx + NODE_W / 2, n.gy + NODE_D / 2, z + NODE_H + 28),
  ];
  return corners;
}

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

  const scene = useMemo(
    () => buildIsoScene(blocks, containers, edges),
    [blocks, containers, edges],
  );

  const nodeById = useMemo(() => {
    const m = new Map<string, IsoNode>();
    for (const n of scene.nodes) m.set(n.id, n);
    return m;
  }, [scene.nodes]);

  const edgeScreen = useMemo(() => {
    const m = new Map<string, { d: string; pts: { x: number; y: number }[]; len: number; edge: (typeof scene.isoEdges)[0] }>();
    for (const e of scene.isoEdges) {
      const a = nodeById.get(e.fromId);
      const b = nodeById.get(e.toId);
      if (!a || !b || e.gridPath.length < 2) continue;
      const pts = buildScreenEdgePath(a, b, e.gridPath);
      const d = roundedPolylinePath(pts, 12);
      m.set(e.id, { d, pts, len: pathLengthApprox(pts), edge: e });
    }
    return m;
  }, [scene.isoEdges, nodeById]);

  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const pathRefs = useRef(new Map<string, SVGPathElement>());
  const packetLayerRef = useRef<SVGGElement>(null);
  const lengthCache = useRef(new Map<string, number>());

  const [vb, setVb] = useState<ViewBox>({ x: -40, y: -40, w: 640, h: 360 });
  const vbTarget = useRef<ViewBox>(vb);
  const vbFrom = useRef<ViewBox>(vb);
  const vbTween = useRef<{ t0: number; dur: number } | null>(null);
  const [wrapH, setWrapH] = useState(320);

  const userCam = useRef<{ panX: number; panY: number; zoom: number }>({ panX: 0, panY: 0, zoom: 1 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const lastTap = useRef(0);
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null);

  const allBounds = useMemo(() => {
    const pts: { x: number; y: number }[] = [];
    for (const n of scene.nodes) pts.push(...nodeScreenPts(n, ACTIVE_LIFT));
    for (const f of scene.floors) {
      pts.push(iso(f.gx, f.gy, 0), iso(f.gx + f.w, f.gy + f.d, 0));
    }
    for (const e of edgeScreen.values()) pts.push(...e.pts);
    return boundsOfPoints(pts, 56);
  }, [scene, edgeScreen]);

  const focusBounds = useMemo(() => {
    const active = scene.nodes.filter(n => activeNodes.has(n.type));
    const list = active.length ? active : scene.nodes;
    const pts: { x: number; y: number }[] = [];
    for (const n of list) pts.push(...nodeScreenPts(n, ACTIVE_LIFT));
    // include active edge midpoints
    for (const e of scene.isoEdges) {
      if (!activeEdgeKeys.has(e.key)) continue;
      const sc = edgeScreen.get(e.id);
      if (sc) pts.push(...sc.pts);
    }
    return boundsOfPoints(pts, 64) || allBounds;
  }, [scene, activeNodes, activeEdgeKeys, edgeScreen, allBounds]);

  const applyCamera = useCallback(
    (target: ViewBox | null, animate: boolean) => {
      if (!target || !wrapRef.current) return;
      const rect = wrapRef.current.getBoundingClientRect();
      const vw = Math.max(200, rect.width);
      const maxH = focusFollow
        ? Math.min(400, window.innerHeight * 0.46)
        : Math.min(520, window.innerHeight * 0.55);
      const minH = focusFollow ? 240 : 260;
      const aspect = vw / Math.max(minH, Math.min(maxH, target.h * (vw / target.w)));
      // Fit target into wrap
      let tw = target.w;
      let th = target.h;
      const scaleW = vw / tw;
      const scaleH = maxH / th;
      const s = Math.min(scaleW, scaleH);
      const usedH = Math.ceil(Math.min(maxH, Math.max(minH, th * s + 8)));
      setWrapH(usedH);
      // Keep aspect of wrap in viewBox
      const vbW = vw / s;
      const vbH = usedH / s;
      const cx = target.x + target.w / 2 + userCam.current.panX;
      const cy = target.y + target.h / 2 + userCam.current.panY;
      const zoom = userCam.current.zoom;
      const next: ViewBox = {
        x: cx - (vbW / 2) / zoom,
        y: cy - (vbH / 2) / zoom,
        w: vbW / zoom,
        h: vbH / zoom,
      };
      void aspect;
      vbTarget.current = next;
      if (!animate || reducedMotion) {
        vbFrom.current = next;
        vbTween.current = null;
        setVb(next);
      } else {
        vbFrom.current = vb;
        vbTween.current = { t0: performance.now(), dur: 420 };
      }
    },
    [focusFollow, reducedMotion, vb],
  );

  const fitAll = useCallback(() => {
    userCam.current = { panX: 0, panY: 0, zoom: 1 };
    applyCamera(allBounds, true);
  }, [allBounds, applyCamera]);

  // Camera on step / fit
  useEffect(() => {
    const target = focusFollow ? focusBounds : allBounds;
    applyCamera(target, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally refit on step/token
  }, [focusFollow, fitToken, activeNodes, activeEdgeKeys, allBounds, focusBounds]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const target = focusFollow ? focusBounds : allBounds;
      applyCamera(target, false);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [applyCamera, focusFollow, focusBounds, allBounds]);

  // Labels
  const labels: IsoLabel[] = useMemo(() => {
    const obstacles: { x: number; y: number; w: number; h: number }[] = [];
    for (const n of scene.nodes) {
      const c = nodeCenterScreen(n, NODE_H);
      obstacles.push({ x: c.x - 28, y: c.y - 36, w: 56, h: 52 });
    }
    const candidates: { id: string; text: string; prefer: { x: number; y: number }; kind?: IsoLabel['kind'] }[] = [];
    for (const n of scene.nodes) {
      const c = nodeCenterScreen(n, NODE_H + (activeNodes.has(n.type) ? ACTIVE_LIFT : 0) + 0.2);
      candidates.push({
        id: `n-${n.id}`,
        text: paletteLabel(n.type, lang),
        prefer: { x: c.x, y: c.y - 22 },
        kind: 'node',
      });
    }
    for (const e of scene.isoEdges) {
      const active =
        activeEdgeKeys.has(e.key) ||
        (packet && e.fromType === packet.from && e.toType === packet.to);
      if (!active || !e.label) continue;
      const sc = edgeScreen.get(e.id);
      if (!sc?.pts.length) continue;
      const mid = sc.pts[Math.floor(sc.pts.length / 2)];
      candidates.push({
        id: `e-${e.id}`,
        text: localizedText(e.label, lang),
        prefer: { x: mid.x, y: mid.y - 14 },
        kind: 'edge',
      });
    }
    return placeLabels(candidates, obstacles);
  }, [scene, lang, activeNodes, activeEdgeKeys, packet, edgeScreen]);

  // Grid backdrop
  const grid = useMemo(() => {
    if (!allBounds) return null;
    const lines: ReactNode[] = [];
    const minG = -2;
    const maxG = 28;
    for (let i = minG; i <= maxG; i++) {
      const a = iso(i, minG, 0);
      const b = iso(i, maxG, 0);
      lines.push(
        <line key={`gx${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={GRID_STROKE} strokeWidth={1} />,
      );
      const c = iso(minG, i, 0);
      const d = iso(maxG, i, 0);
      lines.push(
        <line key={`gy${i}`} x1={c.x} y1={c.y} x2={d.x} y2={d.y} stroke={GRID_STROKE} strokeWidth={1} />,
      );
    }
    return <g className="iso-grid" opacity={0.55}>{lines}</g>;
  }, [allBounds]);

  // rAF: camera tween + packets (mutate DOM transforms directly)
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
      born: number;
    }[] = [];

    const layer = packetLayerRef.current;

    const makePacketEl = (kind: PacketKind) => {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', `iso-packet iso-packet--${kind}`);
      if (kind === 'request') {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('r', '5.5');
        c.setAttribute('fill', '#E67E22');
        c.setAttribute('stroke', '#2A2622');
        c.setAttribute('stroke-width', '1.6');
        g.appendChild(c);
      } else if (kind === 'response') {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('r', '5');
        c.setAttribute('fill', 'none');
        c.setAttribute('stroke', '#3D9B6E');
        c.setAttribute('stroke-width', '2.2');
        g.appendChild(c);
      } else if (kind === 'message') {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        r.setAttribute('x', '-5');
        r.setAttribute('y', '-5');
        r.setAttribute('width', '10');
        r.setAttribute('height', '10');
        r.setAttribute('rx', '2');
        r.setAttribute('fill', '#F1C40F');
        r.setAttribute('stroke', '#2A2622');
        r.setAttribute('stroke-width', '1.5');
        g.appendChild(r);
      } else if (kind === 'write') {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        r.setAttribute('x', '-4.5');
        r.setAttribute('y', '-4.5');
        r.setAttribute('width', '9');
        r.setAttribute('height', '9');
        r.setAttribute('rx', '1.5');
        r.setAttribute('fill', '#2A2622');
        g.appendChild(r);
      } else {
        const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        t.setAttribute('text-anchor', 'middle');
        t.setAttribute('dominant-baseline', 'central');
        t.setAttribute('font-size', '14');
        t.setAttribute('font-weight', '800');
        t.setAttribute('fill', '#C0392B');
        t.textContent = '×';
        g.appendChild(t);
      }
      return g;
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
      // Wait until path refs are mounted
      if (active.some(([id]) => !pathRefs.current.get(id))) return false;
      const key = active.map(([id]) => id).join('|') + `:${packet?.from}->${packet?.to}`;
      if (key === builtKey) return true;
      builtKey = key;
      packetEls.length = 0;
      layer.replaceChildren();
      for (const [id, v] of active) {
        const pathEl = pathRefs.current.get(id)!;
        let total = pathEl.getTotalLength();
        lengthCache.current.set(id, total);
        if (!total || total < 8) continue;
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
            born: performance.now(),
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
        const { t0, dur } = vbTween.current;
        const u = Math.min(1, (ts - t0) / dur);
        const e = easeOutCubic(u);
        setVb(lerpVb(vbFrom.current, vbTarget.current, e));
        if (u >= 1) vbTween.current = null;
      }

      rebuildPackets();

      if (!reducedMotion && packetEls.length) {
        const rate = PACKET_SPEED * (playing ? speed : speed * 0.55);
        for (const p of packetEls) {
          const pathEl = pathRefs.current.get(p.pathId);
          if (!pathEl) continue;
          let total = lengthCache.current.get(p.pathId);
          if (total == null) {
            total = pathEl.getTotalLength();
            lengthCache.current.set(p.pathId, total);
          }
          if (!total) continue;
          p.dist += dt * rate;
          let along = (p.offset + p.dist) % total;
          if (p.reverse) along = total - along;
          if (p.failAt != null && ((p.offset + p.dist) / total) % 1 > p.failAt) {
            p.el.style.opacity = String(0.3 + 0.7 * Math.abs(Math.sin(ts / 80)));
          } else {
            p.el.style.opacity = '1';
          }
          const pt = pathEl.getPointAtLength(Math.max(0, Math.min(total, along)));
          p.el.setAttribute('transform', `translate(${pt.x} ${pt.y})`);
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

  // Active edge draw-in via stroke-dashoffset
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
        el.getBoundingClientRect(); // flush
        el.style.transition = 'stroke-dashoffset 0.55s ease-out';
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
    applyCamera(focusFollow ? focusBounds : allBounds, false);
  };

  const onPointerDown = (e: ReactPointerEvent) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    swipe.current = { x: e.clientX, y: e.clientY, t: performance.now() };
    const now = performance.now();
    if (now - lastTap.current < 280 && pointers.current.size === 1) {
      // double-tap zoom toggle
      userCam.current.zoom = userCam.current.zoom > 1.2 ? 1 : 1.65;
      applyCamera(focusFollow ? focusBounds : allBounds, true);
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
      applyCamera(focusFollow ? focusBounds : allBounds, false);
      return;
    }
    if (drag.current && pointers.current.size === 1) {
      const scale = vb.w / Math.max(1, wrapRef.current?.clientWidth || 1);
      userCam.current.panX = drag.current.panX - (e.clientX - drag.current.x) * scale;
      userCam.current.panY = drag.current.panY - (e.clientY - drag.current.y) * scale;
      applyCamera(focusFollow ? focusBounds : allBounds, false);
    }
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    if (swipe.current && onSwipeStep && pointers.current.size <= 1) {
      const dx = e.clientX - swipe.current.x;
      const dy = e.clientY - swipe.current.y;
      const dt = performance.now() - swipe.current.t;
      if (dt < 420 && Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        onSwipeStep(rtl ? (dx > 0 ? 1 : -1) : dx < 0 ? 1 : -1);
      }
    }
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) drag.current = null;
    swipe.current = null;
  };

  // Expose fitAll via fitToken bumps from parent; also listen custom event
  useEffect(() => {
    const handler = () => fitAll();
    window.addEventListener('iso-fit-all', handler);
    return () => window.removeEventListener('iso-fit-all', handler);
  }, [fitAll]);

  const sortedPaint = useMemo(() => {
    type Item =
      | { kind: 'floor'; id: string; depth: number; node?: undefined; floor: (typeof scene.floors)[0] }
      | { kind: 'node'; id: string; depth: number; node: IsoNode; floor?: undefined };
    const items: Item[] = [
      ...scene.floors.map(f => ({ kind: 'floor' as const, id: f.id, depth: f.depth, floor: f })),
      ...scene.nodes.map(n => ({ kind: 'node' as const, id: n.id, depth: n.depth, node: n })),
    ];
    items.sort((a, b) => a.depth - b.depth);
    return items;
  }, [scene]);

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
        ref={svgRef}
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
          <filter id="iso-blur" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.4" />
          </filter>
          <filter id="iso-blur-soft" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.6" />
          </filter>
          <marker id="iso-arrow" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
            <polygon points="0 0, 9 3.5, 0 7" fill="#2A2622" />
          </marker>
          <marker id="iso-arrow-active" markerWidth="9" markerHeight="7" refX="8" refY="3.5" orient="auto">
            <polygon points="0 0, 9 3.5, 0 7" fill="#C47A2C" />
          </marker>
        </defs>

        {grid}

        {/* Floors + nodes painter's order */}
        {sortedPaint.map(item => {
          if (item.kind === 'floor') {
            const f = item.floor;
            return renderFloorSlab({
              id: f.id,
              gx: f.gx,
              gy: f.gy,
              w: f.w,
              d: f.d,
              label: resolveContainerLabel(f.label, lang),
              rtl,
            });
          }
          const n = item.node;
          const highlighted = activeNodes.has(n.type);
          const dimmed = activeNodes.size > 0 && !highlighted;
          return renderIsoNode({
            id: n.id,
            type: n.type,
            gx: n.gx,
            gy: n.gy,
            active: highlighted,
            dimmed,
          });
        })}

        {/* Edges above floors, under labels */}
        <g className="iso-edges">
          {[...edgeScreen.entries()].map(([id, v]) => {
            const active =
              activeEdgeKeys.has(v.edge.key) ||
              (packet && v.edge.fromType === packet.from && v.edge.toType === packet.to);
            const dim = activeEdgeKeys.size > 0 && !active;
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
                stroke={active ? '#C47A2C' : '#2A2622'}
                strokeWidth={active ? 2.75 : 1.9}
                opacity={dim ? 0.14 : active ? 1 : 0.32}
                strokeLinejoin="round"
                strokeLinecap="round"
                markerEnd={active ? 'url(#iso-arrow-active)' : 'url(#iso-arrow)'}
              />
            );
          })}
        </g>

        <g ref={packetLayerRef} className="iso-packets" style={{ pointerEvents: 'none' }} />

        {/* Static highlight when reduced motion */}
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

        {/* Pill labels with hard offset shadow */}
        <g className="iso-labels">
          {labels.map(label => {
            const p = pillProps(label);
            const alert = label.kind === 'alert';
            return (
              <g key={label.id}>
                <rect {...p.shadow} fill="#2A2622" />
                <rect
                  {...p.body}
                  fill={alert ? '#F5D0D0' : '#FFFCFA'}
                  stroke="#2A2622"
                  strokeWidth={1.8}
                />
                <text
                  x={p.textX}
                  y={p.textY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={11}
                  fontWeight={700}
                  fontFamily='ui-monospace, "SF Mono", Menlo, "Noto Sans Arabic", monospace'
                  fill="#2A2622"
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
      </svg>
    </div>
  );
}

export default IsoSolutionScene;
