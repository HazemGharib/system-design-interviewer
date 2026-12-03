/**
 * Assert every scenario/step keeps active node bboxes inside the fitted viewBox
 * at 1280×(60vh) and 390-wide phone frames.
 * Run: npx tsx scripts/test-iso-viewport.ts
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  flowsForScenario,
  layoutToWalkthroughGraph,
  normalizeFlowStep,
} from '../src/interactive/solutionFlows';
import {
  buildIsoScene,
  computeFitViewBox,
  floorScreenRect,
  nodeScreenRect,
  rectContains,
  sceneContentBounds,
} from '../src/components/iso/isoLayout';
import { buildScreenEdgePath } from '../src/components/iso/isoEdges';
import {
  ACTIVE_LIFT,
  FIT_SIDE_PAD,
  MIN_NODE_SCREEN_W,
  MIN_NODE_SCREEN_W_PHONE,
  NODE_H,
} from '../src/components/iso/project';
import type { ScenarioJson } from '../src/content/types';
import type { ComponentType } from '../src/types';

const scenariosDir = join(process.cwd(), 'src/data/scenarios');
const ids = readdirSync(scenariosDir)
  .filter(f => f.endsWith('.json') && f !== 'manifest.json')
  .map(f => f.replace(/\.json$/, ''));

assert.equal(ids.length, 10, `expected 10 scenarios, got ${ids.length}`);

const sizeOf = (_t: ComponentType) => ({ w: 152, h: 68 });
const DESKTOP = { w: 1280, h: Math.round(720) }; // 1280 × ~60vh
const PHONE = { w: 390, h: Math.round(390 * 0.7) };

let failures = 0;
const report: string[] = [];

for (const id of ids) {
  const raw = JSON.parse(readFileSync(join(scenariosDir, `${id}.json`), 'utf8')) as ScenarioJson;
  if (!raw.drawing?.referenceLayout?.length) {
    report.push(`${id}: SKIP`);
    continue;
  }
  const flows = flowsForScenario(raw);

  for (const frame of [
    { name: '1280', ...DESKTOP, phone: false },
    { name: '390', ...PHONE, phone: true },
  ] as const) {
    // Match the app: always L→R pack; phone differs only in camera/focus.
    const graph = layoutToWalkthroughGraph(raw.drawing, 'horizontal', sizeOf);
    const scene = buildIsoScene(graph.blocks, graph.containers, graph.edges, {
      vertical: false,
    });

    const allEdgePts: { x: number; y: number }[] = [];
    for (const e of scene.isoEdges) {
      const a = scene.nodes.find(n => n.id === e.fromId);
      const b = scene.nodes.find(n => n.id === e.toId);
      if (!a || !b || e.gridPath.length < 2) continue;
      allEdgePts.push(...buildScreenEdgePath(a, b, e.gridPath, NODE_H * 0.5));
    }

    const flow = flows[0];
    const steps = flow?.steps?.length
      ? flow.steps
      : [
          {
            id: 'all',
            edgeKeys: graph.edges.map(e => e.key),
            nodes: graph.blocks.map(b => b.type),
          },
        ];

    for (let si = 0; si < steps.length; si++) {
      const step = normalizeFlowStep(steps[si] as never);
      const activeTypes = new Set(step.nodes);
      const activeNodes = scene.nodes.filter(n => activeTypes.has(n.type));
      const list = activeNodes.length ? activeNodes : scene.nodes;

      const activeFloors = scene.floors.filter(f =>
        f.memberIds.some(mid => list.some(n => n.id === mid)),
      );
      const activeEdgePts: { x: number; y: number }[] = [];
      for (const e of scene.isoEdges) {
        if (!step.edgeKeys.includes(e.key)) continue;
        const a = scene.nodes.find(n => n.id === e.fromId);
        const b = scene.nodes.find(n => n.id === e.toId);
        if (!a || !b || e.gridPath.length < 2) continue;
        activeEdgePts.push(...buildScreenEdgePath(a, b, e.gridPath, NODE_H * 0.5));
      }

      const content =
        sceneContentBounds(list, activeFloors, activeEdgePts, FIT_SIDE_PAD, ACTIVE_LIFT) ||
        sceneContentBounds(scene.nodes, scene.floors, allEdgePts, FIT_SIDE_PAD, ACTIVE_LIFT)!;

      const minPx = frame.phone ? MIN_NODE_SCREEN_W_PHONE : MIN_NODE_SCREEN_W;
      const nodeIsoW = 14 * 8;
      const want = minPx / nodeIsoW;
      let vh = frame.h;
      if (content.w * want <= frame.w - FIT_SIDE_PAD * 2) {
        vh = Math.max(vh, Math.min(960, Math.ceil(content.h * want + FIT_SIDE_PAD * 2) + 24));
      }
      const vb = computeFitViewBox(content, frame.w, vh, {
        overview: false,
        phone: frame.phone,
        sidePad: FIT_SIDE_PAD,
        minNodePx: minPx,
      }).viewBox;

      const missing: string[] = [];
      for (const n of list) {
        const r = nodeScreenRect(n);
        const box = { x: r.x, y: r.y - ACTIVE_LIFT, w: r.w, h: r.h + ACTIVE_LIFT };
        if (!rectContains(vb, box, 2)) missing.push(n.id);
      }

      const allContent = sceneContentBounds(
        scene.nodes,
        scene.floors,
        allEdgePts,
        FIT_SIDE_PAD,
        ACTIVE_LIFT,
      )!;
      const overview = computeFitViewBox(allContent, frame.w, frame.h, {
        overview: true,
        phone: frame.phone,
        sidePad: FIT_SIDE_PAD,
      });
      const missingAll: string[] = [];
      for (const n of scene.nodes) {
        const r = nodeScreenRect(n);
        // Floors already in allContent; also ensure floor pills don't force crop
        void floorScreenRect;
        if (!rectContains(overview.viewBox, r, 2)) missingAll.push(n.id);
      }

      const line = `${id} [${frame.name}] step=${si} active=${list.length} → ${
        missing.length || missingAll.length
          ? `FAIL focus:${missing.join(',') || 'ok'} overview:${missingAll.join(',') || 'ok'}`
          : 'ok'
      }`;
      report.push(line);
      if (missing.length || missingAll.length) {
        failures += 1;
        console.error(line);
      } else {
        console.log(line);
      }
    }
  }
}

const out = join('/opt/cursor/artifacts', 'v30-iso-viewport.txt');
try {
  writeFileSync(
    out,
    report.join('\n') + `\n---\niso-viewport: ${failures ? failures + ' failing' : 'all clear'}\n`,
  );
} catch {
  /* optional */
}
console.log('---');
console.log(
  `iso-viewport: ${failures ? `${failures} failing` : 'all clear'} (${ids.length} scenarios × steps × 2 frames)`,
);
assert.equal(failures, 0, `${failures} viewport containment check(s) failed`);
console.log('test-iso-viewport: ok');
