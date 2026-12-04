/**
 * Assert every scenario/step's settled step camera (same helper as the UI) keeps
 * active nodes + active edge points inside the viewBox with padding.
 * Run: npx tsx scripts/test-iso-viewport.ts
 *
 * Optional: ISO_VIEWPORT_V34_STALE=1 reproduces the v34 ResizeObserver bug
 * (first-step focus reused after later steps) and must FAIL on rate-limiter queue.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  flowsForScenario,
  layoutToWalkthroughGraph,
  normalizeFlowStep,
} from '../src/interactive/solutionFlows';
import { buildIsoScene, computeFitViewBox, rectContains } from '../src/components/iso/isoLayout';
import {
  activeNodeScreenBox,
  computeStepFocusBounds,
  settleStepViewBox,
  viewBoxContainsPoint,
  viewBoxContainsRect,
} from '../src/components/iso/isoCamera';
import { buildScreenEdgePath } from '../src/components/iso/isoEdges';
import { ACTIVE_LIFT, NODE_H } from '../src/components/iso/project';
import type { ScenarioJson } from '../src/content/types';
import type { ComponentType } from '../src/types';

const scenariosDir = join(process.cwd(), 'src/data/scenarios');
const ids = readdirSync(scenariosDir)
  .filter(f => f.endsWith('.json') && f !== 'manifest.json')
  .map(f => f.replace(/\.json$/, ''));

assert.equal(ids.length, 10, `expected 10 scenarios, got ${ids.length}`);

const sizeOf = (_t: ComponentType) => ({ w: 152, h: 68 });
/** Match the real walkthrough canvas panel (~half of 1280 with side copy). */
const DESKTOP = { name: '1280', vw: 628, frameH: 720, phone: false };
const PHONE = { name: '390', vw: 390, frameH: Math.round(390 * 0.7), phone: true };
const PAD = 8;

const v34Stale = process.env.ISO_VIEWPORT_V34_STALE === '1';
let failures = 0;
const report: string[] = [];

for (const id of ids) {
  const raw = JSON.parse(readFileSync(join(scenariosDir, `${id}.json`), 'utf8')) as ScenarioJson;
  if (!raw.drawing?.referenceLayout?.length) {
    report.push(`${id}: SKIP`);
    continue;
  }
  const flows = flowsForScenario(raw);

  for (const frame of [DESKTOP, PHONE] as const) {
    const graph = layoutToWalkthroughGraph(raw.drawing, 'horizontal', sizeOf);
    const scene = buildIsoScene(graph.blocks, graph.containers, graph.edges, {
      vertical: false,
    });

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

    // First-step focus — what v34's stale ResizeObserver kept re-applying.
    let staleFocus: ReturnType<typeof computeStepFocusBounds> = null;

    for (let si = 0; si < steps.length; si++) {
      const step = normalizeFlowStep(steps[si] as never);
      const activeTypes = new Set(step.nodes);
      const activeNodes = scene.nodes.filter(n => activeTypes.has(n.type));
      const list = activeNodes.length ? activeNodes : scene.nodes;

      const activeEdgePts: { x: number; y: number }[] = [];
      for (const e of scene.isoEdges) {
        if (!step.edgeKeys.includes(e.key)) continue;
        const a = scene.nodes.find(n => n.id === e.fromId);
        const b = scene.nodes.find(n => n.id === e.toId);
        if (!a || !b || e.gridPath.length < 2) continue;
        const pts =
          e.screenPath && e.screenPath.length >= 2
            ? e.screenPath
            : buildScreenEdgePath(a, b, e.gridPath, NODE_H * 0.5);
        activeEdgePts.push(...pts);
      }

      const focus = computeStepFocusBounds({
        nodes: scene.nodes,
        floors: scene.floors,
        activeNodeTypes: activeTypes.size ? activeTypes : list.map(n => n.type),
        activeEdgePts,
      });
      if (si === 0) staleFocus = focus;

      // Correct settle = this step's focus. v34 stale probe = always first-step focus.
      const content = (v34Stale ? staleFocus : focus) || focus;
      assert.ok(content, `${id} step ${si}: missing focus bounds`);

      const settled = settleStepViewBox(content!, frame.vw, frame.frameH, {
        phone: frame.phone,
      });
      const vb = settled.viewBox;

      const missing: string[] = [];
      for (const n of list) {
        const box = activeNodeScreenBox(n);
        if (!viewBoxContainsRect(vb, box, PAD)) missing.push(`node:${n.type}`);
      }
      for (let i = 0; i < activeEdgePts.length; i++) {
        if (!viewBoxContainsPoint(vb, activeEdgePts[i], PAD)) {
          missing.push(`edge-pt:${step.edgeKeys.join('|')}:${i}`);
          break;
        }
      }

      // Overview fit-all still covers every node (unchanged contract).
      const allEdgePts: { x: number; y: number }[] = [];
      for (const e of scene.isoEdges) {
        const a = scene.nodes.find(n => n.id === e.fromId);
        const b = scene.nodes.find(n => n.id === e.toId);
        if (!a || !b || e.gridPath.length < 2) continue;
        allEdgePts.push(
          ...(e.screenPath && e.screenPath.length >= 2
            ? e.screenPath
            : buildScreenEdgePath(a, b, e.gridPath, NODE_H * 0.5)),
        );
      }
      const overviewContent = computeStepFocusBounds({
        nodes: scene.nodes,
        floors: scene.floors,
        activeNodeTypes: scene.nodes.map(n => n.type),
        activeEdgePts: allEdgePts,
        pad: 16,
      });
      const missingAll: string[] = [];
      if (overviewContent) {
        const overview = computeFitViewBox(overviewContent, frame.vw, frame.frameH, {
          overview: true,
          phone: frame.phone,
          sidePad: 16,
        });
        for (const n of scene.nodes) {
          const r = activeNodeScreenBox(n);
          if (!rectContains(overview.viewBox, r, 2)) missingAll.push(n.id);
        }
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

const out = join(
  '/opt/cursor/artifacts',
  v34Stale ? 'v35-viewport-v34-fail.txt' : 'v35-iso-viewport.txt',
);
try {
  writeFileSync(
    out,
    report.join('\n') +
      `\n---\niso-viewport: ${failures ? failures + ' failing' : 'all clear'}${
        v34Stale ? ' (v34 stale-camera probe)' : ''
      }\n`,
  );
} catch {
  /* optional */
}
console.log('---');
console.log(
  `iso-viewport: ${failures ? `${failures} failing` : 'all clear'} (${ids.length} scenarios × steps × 2 frames)${
    v34Stale ? ' [v34 stale probe]' : ''
  }`,
);
if (v34Stale) {
  const rateFail = report.some(
    l => l.includes('rate-limiter') && l.includes('step=4') && l.includes('FAIL'),
  );
  assert.ok(rateFail, 'expected rate-limiter queue step (4) to FAIL under v34 stale camera');
  console.log('CONFIRMED: viewport test FAILS on v34 stale settle for rate-limiter queue step');
} else {
  assert.equal(failures, 0, `${failures} viewport containment check(s) failed`);
  console.log('test-iso-viewport: ok');
}
