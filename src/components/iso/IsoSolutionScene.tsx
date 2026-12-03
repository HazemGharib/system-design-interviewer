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
import { localizedText, t } from '../../i18n';
import {
  resolveContainerLabel,
  type WalkthroughBlock,
  type WalkthroughContainer,
  type WalkthroughEdge,
} from '../../interactive/solutionFlows';
import { buildIsoScene, type IsoNode } from './isoLayout';
import { buildScreenEdgePath, pathLengthApprox, roundedPolylinePath } from './isoEdges';
import { placeLabels, pillProps, type IsoLabel } from './labels';
import {
  ACTIVE_LIFT,
  GRID_STROKE,
  NODE_D,
  NODE_H,
  NODE_W,
  OUTLINE,
  SCENE_BG,
  iso,
} from './project';
import { renderFloorSlab, renderIsoNode } from './shapes';

export type IsoSceneProps = {
  lang: Lang;
  blocks: WalkthroughBlock[];
  containers: WalkthroughContainer[];
  edges: WalkthroughEdge[];
  activeEdgeKeys: Set<string>;
  activeNodes: Set<string>;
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

const PACKET_SPEED = 155;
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

function boundsOfPoints(pts: { x: number; y: number }[], pad = 72): ViewBox | null {
  if (!pts.length) return null;
  const minX = Math.min(...pts.map(p => p.x)) - pad;
  const minY = Math.min(...pts.map(p => p.y)) - pad;
  const maxX = Math.max(...pts.map(p => p.x)) + pad;
  const maxY = Math.max(...pts.map(p => p.y)) + pad;
  return { x: minX, y: minY, w: Math.max(120, maxX - minX), h: Math.max(120, maxY - minY) };
}

function nodeScreenPts(n: IsoNode, lift = 0) {
  const z = lift;
  return [
    iso(n.gx, n.gy, z),
    iso(n.gx + NODE_W, n.gy, z),
    iso(n.gx, n.gy + NODE_D, z),
    iso(n.gx + NODE_W, n.gy + NODE_D, z),
    iso(n.gx + NODE_W / 2, n.gy + NODE_D / 2, z + NODE_H + 8),
  ];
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
  const phone = focusFollow;

  const scene = useMemo(
    () => buildIsoScene(blocks, containers, edges, { vertical: phone }),
    [blocks, containers, edges, phone],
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
      const pts = buildScreenEdgePath(a, b, e.gridPath, NODE_H * 0.55);
      const d = roundedPolylinePath(pts, 14);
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
  const vbTween = useRef<{ t0: number; dur: number } | null>(null);
  const [wrapH, setWrapH] = useState(phone ? 340 : 520);

  const userCam = useRef<{ panX: number; panY: number; zoom: number }>({ panX: 0, panY: 0, zoom: 1 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const lastTap = useRef(0);
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null);
  /** After Fit All, don't refocus every step until user changes step on phone. */
  const forceFitAll = useRef(false);

  const allBounds = useMemo(() => {
    const pts: { x: number; y: number }[] = [];
    for (const n of scene.nodes) pts.push(...nodeScreenPts(n, ACTIVE_LIFT));
    for (const f of scene.floors) {
      pts.push(iso(f.gx, f.gy, 0), iso(f.gx + f.w, f.gy + f.d, 0));
      // room for floor title pills above
      const title = iso(f.gx + f.w / 2, f.gy - 0.35, 0.3);
      pts.push({ x: title.x - 80, y: title.y - 24 }, { x: title.x + 80, y: title.y + 24 });
    }
    for (const e of edgeScreen.values()) pts.push(...e.pts);
    return boundsOfPoints(pts, phone ? 36 : 56);
  }, [scene, edgeScreen, phone]);

  const focusBounds = useMemo(() => {
    const active = scene.nodes.filter(n => activeNodes.has(n.type));
    const list = active.length ? active : scene.nodes;
    const pts: { x: number; y: number }[] = [];
    for (const n of list) pts.push(...nodeScreenPts(n, ACTIVE_LIFT));
    for (const e of scene.isoEdges) {
      if (!activeEdgeKeys.has(e.key)) continue;
      const sc = edgeScreen.get(e.id);
      if (sc) pts.push(...sc.pts);
    }
    return boundsOfPoints(pts, 56) || allBounds;
  }, [scene, activeNodes, activeEdgeKeys, edgeScreen, allBounds]);

  const applyCamera = useCallback(
    (target: ViewBox | null, animate: boolean) => {
      if (!target || !wrapRef.current) return;
      const rect = wrapRef.current.getBoundingClientRect();
      const vw = Math.max(220, rect.width);
      // Tall canvas — fill ~80% of frame with the graph
      const maxH = phone
        ? Math.min(460, window.innerHeight * 0.52)
        : Math.min(640, Math.max(420, window.innerHeight * 0.62));
      const minH = phone ? 300 : 420;

      // Scale so content covers ~88% of the frame (readable chunky nodes)
      const cover = 0.92;
      const scaleW = (vw * cover) / target.w;
      const scaleH = (maxH * cover) / target.h;
      const s = Math.min(scaleW, scaleH);
      const usedH = Math.ceil(Math.min(maxH, Math.max(minH, (target.h * s) / cover)));
      setWrapH(usedH);

      const vbW = vw / s;
      const vbH = usedH / s;
      const cx = target.x + target.w / 2 + userCam.current.panX;
      const cy = target.y + target.h / 2 + userCam.current.panY;
      const zoom = userCam.current.zoom;
      const next: ViewBox = {
        x: cx - vbW / 2 / zoom,
        y: cy - vbH / 2 / zoom,
        w: vbW / zoom,
        h: vbH / zoom,
      };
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
    [phone, reducedMotion, vb],
  );

  const fitAll = useCallback(() => {
    userCam.current = { panX: 0, panY: 0, zoom: 1 };
    forceFitAll.current = true;
    applyCamera(allBounds, true);
  }, [allBounds, applyCamera]);

  // Default: Fit All at large zoom. Phone steps may focus-follow unless Fit All just pressed.
  useEffect(() => {
    if (forceFitAll.current) {
      applyCamera(allBounds, true);
      return;
    }
    const target = phone ? focusBounds : allBounds;
    applyCamera(target, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, fitToken, activeNodes, activeEdgeKeys, allBounds, focusBounds]);

  // Initial + resize → Fit All
  useEffect(() => {
    forceFitAll.current = true;
    const target = allBounds;
    applyCamera(target, false);
    const el = wrapRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      applyCamera(forceFitAll.current || !phone ? allBounds : focusBounds, false);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [applyCamera, allBounds, focusBounds, phone]);

  // Edge labels only (node names live on the blocks)
  const labels: IsoLabel[] = useMemo(() => {
    const obstacles: { x: number; y: number; w: number; h: number }[] = [];
    for (const n of scene.nodes) {
      const corners = nodeScreenPts(n, activeNodes.has(n.type) ? ACTIVE_LIFT : 0);
      const xs = corners.map(p => p.x);
      const ys = corners.map(p => p.y);
      obstacles.push({
        x: Math.min(...xs) - 6,
        y: Math.min(...ys) - 6,
        w: Math.max(...xs) - Math.min(...xs) + 12,
        h: Math.max(...ys) - Math.min(...ys) + 12,
      });
    }
    for (const f of scene.floors) {
      const title = iso(f.gx + f.w / 2, f.gy - 0.35, 0.3);
      obstacles.push({ x: title.x - 70, y: title.y - 12, w: 140, h: 24 });
    }
    const candidates: { id: string; text: string; prefer: { x: number; y: number }; kind?: IsoLabel['kind'] }[] = [];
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
        kind: 'edge',
      });
    }
    return placeLabels(candidates, obstacles);
  }, [scene, lang, activeNodes, activeEdgeKeys, packet, edgeScreen]);

  const grid = useMemo(() => {
    if (!allBounds) return null;
    const lines: ReactNode[] = [];
    const minG = -4;
    const maxG = 36;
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
    return (
      <g className="iso-grid" opacity={0.5}>
        {lines}
      </g>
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
        c.setAttribute('r', '6');
        c.setAttribute('fill', '#E67E22');
        c.setAttribute('stroke', OUTLINE);
        c.setAttribute('stroke-width', '1.7');
        g.appendChild(c);
      } else if (kind === 'response') {
        const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        c.setAttribute('r', '5.5');
        c.setAttribute('fill', 'none');
        c.setAttribute('stroke', '#3D9B6E');
        c.setAttribute('stroke-width', '2.3');
        g.appendChild(c);
      } else if (kind === 'message') {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        r.setAttribute('x', '-5.5');
        r.setAttribute('y', '-5.5');
        r.setAttribute('width', '11');
        r.setAttribute('height', '11');
        r.setAttribute('rx', '2');
        r.setAttribute('fill', '#F1C40F');
        r.setAttribute('stroke', OUTLINE);
        r.setAttribute('stroke-width', '1.6');
        g.appendChild(r);
      } else if (kind === 'write') {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        r.setAttribute('x', '-5');
        r.setAttribute('y', '-5');
        r.setAttribute('width', '10');
        r.setAttribute('height', '10');
        r.setAttribute('rx', '1.5');
        r.setAttribute('fill', OUTLINE);
        g.appendChild(r);
      } else {
        const tEl = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        tEl.setAttribute('text-anchor', 'middle');
        tEl.setAttribute('dominant-baseline', 'central');
        tEl.setAttribute('font-size', '15');
        tEl.setAttribute('font-weight', '800');
        tEl.setAttribute('fill', '#C0392B');
        tEl.textContent = '×';
        g.appendChild(tEl);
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
        const { t0, dur } = vbTween.current;
        const u = Math.min(1, (ts - t0) / dur);
        setVb(lerpVb(vbFrom.current, vbTarget.current, easeOutCubic(u)));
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

  // Reset forceFitAll when step changes on phone so focus-follow resumes
  useEffect(() => {
    if (phone) forceFitAll.current = false;
  }, [activeNodes, activeEdgeKeys, phone]);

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
          <filter id="iso-blur" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="2.6" />
          </filter>
          <filter id="iso-blur-soft" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="1.6" />
          </filter>
          <marker id="iso-arrow" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto">
            <polygon points="0 0, 10 4, 0 8" fill={OUTLINE} />
          </marker>
          <marker id="iso-arrow-active" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto">
            <polygon points="0 0, 10 4, 0 8" fill="#C47A2C" />
          </marker>
        </defs>

        {grid}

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
          const highlighted = activeNodes.size === 0 || activeNodes.has(n.type);
          const dimmed = activeNodes.size > 0 && !activeNodes.has(n.type);
          return renderIsoNode({
            id: n.id,
            type: n.type,
            gx: n.gx,
            gy: n.gy,
            active: highlighted && activeNodes.size > 0 && activeNodes.has(n.type),
            dimmed,
            lang,
          });
        })}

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
                stroke={active ? '#C47A2C' : OUTLINE}
                strokeWidth={2.5}
                opacity={dim ? 0.14 : active ? 1 : 0.38}
                strokeLinejoin="round"
                strokeLinecap="round"
                markerEnd={active ? 'url(#iso-arrow-active)' : 'url(#iso-arrow)'}
              />
            );
          })}
        </g>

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
            const p = pillProps(label);
            return (
              <g key={label.id}>
                <rect {...p.shadow} fill={OUTLINE} />
                <rect {...p.body} fill="#FFFCFA" stroke={OUTLINE} strokeWidth={1.8} />
                <text
                  x={p.textX}
                  y={p.textY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={11}
                  fontWeight={700}
                  fontFamily='ui-monospace, "SF Mono", Menlo, "Noto Sans Arabic", monospace'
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
          <circle cx={6} cy={0} r={5} fill="#E67E22" stroke={OUTLINE} strokeWidth={1.4} />
          <text x={14} y={1} fontSize={10} fontWeight={700} fill={OUTLINE} dominantBaseline="central">
            {t('isoLegendRequest', lang)}
          </text>
          <circle cx={90} cy={0} r={5} fill="none" stroke="#3D9B6E" strokeWidth={2} />
          <text x={98} y={1} fontSize={10} fontWeight={700} fill={OUTLINE} dominantBaseline="central">
            {t('isoLegendResponse', lang)}
          </text>
          <text x={170} y={1} fontSize={13} fontWeight={800} fill="#C0392B" dominantBaseline="central">
            ×
          </text>
          <text x={182} y={1} fontSize={10} fontWeight={700} fill={OUTLINE} dominantBaseline="central">
            {t('isoLegendFailed', lang)}
          </text>
        </g>
      </svg>
    </div>
  );
}

export default IsoSolutionScene;
