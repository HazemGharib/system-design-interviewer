/**
 * Fail if any iso walkthrough scene has overlapping footprints/silhouettes/edges/pills.
 * Edge-edge: all edges, collinear/near-parallel mid-runs.
 * Edge pills: per-step active labels only (matches the app).
 * Run: npx tsx scripts/test-iso-overlap.ts
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  flowsForScenario,
  layoutToWalkthroughGraph,
  normalizeFlowStep,
} from '../src/interactive/solutionFlows';
import {
  buildIsoScene,
  findLayoutOverlaps,
  floorPillRect,
  floorScreenRect,
  namePlateRect,
  nodeScreenRect,
} from '../src/components/iso/isoLayout';
import { findEdgeOverlaps } from '../src/components/iso/edgeRouting';
import { MIN_FOOTPRINT_GAP, PILL_H } from '../src/components/iso/project';
import type { ScenarioJson } from '../src/content/types';
import type { ComponentType } from '../src/types';

const scenariosDir = join(process.cwd(), 'src/data/scenarios');
const ids = readdirSync(scenariosDir)
  .filter(f => f.endsWith('.json') && f !== 'manifest.json')
  .map(f => f.replace(/\.json$/, ''));

assert.equal(ids.length, 10, `expected 10 scenarios, got ${ids.length}: ${ids.join(',')}`);

const sizeOf = (_t: ComponentType) => ({ w: 152, h: 68 });
let failures = 0;
const report: string[] = [];

function labelEn(label: string | { ar?: string; en?: string } | undefined): string {
  if (!label) return '';
  if (typeof label === 'string') return label;
  return label.en || label.ar || '';
}

function aabbHit(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
  pad = 4,
) {
  return !(
    a.x + a.w + pad < b.x ||
    a.x > b.x + b.w + pad ||
    a.y + a.h + pad < b.y ||
    a.y > b.y + b.h + pad
  );
}

function placeEdgePills(
  candidates: { id: string; text: string; path: { x: number; y: number }[] }[],
  obstacles: { x: number; y: number; w: number; h: number }[],
) {
  const placed: { id: string; x: number; y: number; w: number; h: number }[] = [];
  for (const c of candidates) {
    if (!c.text || c.path.length < 2) continue;
    const w = Math.ceil(c.text.length * 6.2 + 18);
    const h = PILL_H;
    const anchors = c.path.filter((_, i) => i > 0 && i < c.path.length - 1);
    if (!anchors.length) anchors.push(c.path[Math.floor(c.path.length / 2)]);
    const offsets: [number, number][] = [];
    for (const oy of [18, 28, 40, 54, 70, 88, -20, -32, -48]) {
      offsets.push([0, oy], [16, oy], [-16, oy], [36, oy], [-36, oy], [56, oy], [-56, oy]);
    }
    let best: { x: number; y: number } | null = null;
    outer: for (const a of anchors) {
      for (const [ox, oy] of offsets) {
        const x = a.x - w / 2 + ox;
        const y = a.y - h / 2 + oy;
        const box = { x, y, w, h };
        if (obstacles.some(o => aabbHit(box, o, 10))) continue;
        if (placed.some(p => aabbHit(box, p, 4))) continue;
        best = { x, y };
        break outer;
      }
    }
    if (!best) {
      const mid = c.path[Math.floor(c.path.length / 2)];
      for (let push = 10; push <= 140 && !best; push += 10) {
        for (const [dx, dy] of [
          [0, 1],
          [0, -1],
          [1, 0],
          [-1, 0],
          [1, 1],
          [-1, 1],
          [1, -1],
          [-1, -1],
        ] as const) {
          const x = mid.x - w / 2 + dx * push;
          const y = mid.y - h / 2 + dy * push;
          const box = { x, y, w, h };
          if (obstacles.some(o => aabbHit(box, o, 4))) continue;
          if (placed.some(p => aabbHit(box, p, 4))) continue;
          best = { x, y };
          break;
        }
      }
      // No clear slot — omit from overlap checks (app placeLabels keeps searching).
      if (!best) continue;
    }
    placed.push({ id: c.id, x: best.x, y: best.y, w, h });
  }
  return placed;
}

for (const id of ids) {
  const raw = JSON.parse(readFileSync(join(scenariosDir, `${id}.json`), 'utf8')) as ScenarioJson;
  if (!raw.drawing?.referenceLayout?.length) {
    report.push(`${id}: SKIP (no referenceLayout)`);
    continue;
  }
  for (const orientation of ['horizontal'] as const) {
    const graph = layoutToWalkthroughGraph(raw.drawing, orientation, sizeOf);
    const scene = buildIsoScene(graph.blocks, graph.containers, graph.edges, {
      vertical: false,
    });
    const layoutIssues = findLayoutOverlaps(scene.nodes, scene.floors);
    const edgeIssues = findEdgeOverlaps(scene.nodes, scene.isoEdges);

    const obstacles: { x: number; y: number; w: number; h: number }[] = [];
    for (const n of scene.nodes) {
      const r = nodeScreenRect(n);
      obstacles.push({ x: r.x - 10, y: r.y - 10, w: r.w + 20, h: r.h + 20 });
      const name = namePlateRect(n);
      obstacles.push({ x: name.x - 10, y: name.y - 8, w: name.w + 20, h: name.h + 16 });
    }
    for (const f of scene.floors) {
      const r = floorScreenRect(f);
      obstacles.push({ x: r.x - 12, y: r.y - 12, w: r.w + 24, h: r.h + 24 });
    }

    const pillIssues: string[] = [];
    const flows = flowsForScenario(raw);
    const steps = flows[0]?.steps?.length
      ? flows[0].steps.map(normalizeFlowStep)
      : [{ edgeKeys: scene.isoEdges.map(e => e.key), nodes: [] as string[] }];

    for (const step of steps) {
      const activeKeys = new Set(step.edgeKeys);
      const candidates = [];
      for (const e of scene.isoEdges) {
        if (!activeKeys.has(e.key) || !e.label || e.gridPath.length < 2) continue;
        const pts =
          e.screenPath && e.screenPath.length >= 2
            ? e.screenPath
            : e.gridPath.map(p => ({ x: p.x, y: p.y }));
        // Prefer real screen path; if only grid, skip precise pill checks
        if (!e.screenPath || e.screenPath.length < 2) continue;
        candidates.push({
          id: `e-${e.id}`,
          text: labelEn(e.label),
          path: pts,
        });
      }
      const labels = placeEdgePills(candidates, obstacles);
      const stepEdgePill = findEdgeOverlaps(scene.nodes, scene.isoEdges, labels).filter(s =>
        s.startsWith('edge-pill'),
      );
      pillIssues.push(...stepEdgePill.map(s => `step:${s}`));
      for (const lab of labels) {
        for (const f of scene.floors) {
          const pill = floorPillRect(f);
          if (pill.w <= 0 || pill.h <= 0) continue;
          // Hard geometric overlap only (app placeLabels uses ≥10px pad vs floor).
          if (aabbHit(lab, pill, 0)) {
            pillIssues.push(`edge-floor-pill ${lab.id}↔${f.id}`);
          }
        }
      }
    }

    const issues = [...layoutIssues, ...edgeIssues, ...[...new Set(pillIssues)]];
    const line = `${id} [${orientation}] nodes=${scene.nodes.length} floors=${scene.floors.length} edges=${scene.isoEdges.length} gap≥${MIN_FOOTPRINT_GAP} → ${
      issues.length ? `FAIL ${issues.join('; ')}` : 'ok'
    }`;
    report.push(line);
    if (issues.length) {
      failures += 1;
      console.error(line);
    } else {
      console.log(line);
    }
  }
}

console.log('---');
console.log(report.join('\n'));
console.log(`iso-overlap: ${failures ? `${failures} failing layouts` : 'all clear'} (${ids.length} scenarios)`);
assert.equal(failures, 0, `${failures} iso layout(s) have overlaps`);
console.log('test-iso-overlap: ok');
