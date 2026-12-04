/**
 * Fail if any iso walkthrough scene has overlapping footprints/silhouettes/edges/pills.
 * Edge pills vs floor titles use step-mode hugged floors (matches render).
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
  floorHuggedToMembers,
  floorPillRect,
  floorScreenRect,
  namePlateRect,
  nodeScreenRect,
} from '../src/components/iso/isoLayout';
import { findEdgeOverlaps, findFanoutAngleIssues } from '../src/components/iso/edgeRouting';
import { placeLabels } from '../src/components/iso/labels';
import { MIN_FOOTPRINT_GAP, PILL_FONT } from '../src/components/iso/project';
import { measurePillWidth } from '../src/components/iso/labels';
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
    const fanIssues = findFanoutAngleIssues(scene.nodes, scene.isoEdges);

    const pillIssues: string[] = [];
    const flows = flowsForScenario(raw);
    const steps = flows[0]?.steps?.length
      ? flows[0].steps.map(normalizeFlowStep)
      : [{ edgeKeys: scene.isoEdges.map(e => e.key), nodes: [] as string[] }];

    // Cumulative reveal like the app
    const revealed = new Set<string>();
    for (const step of steps) {
      for (const t of step.nodes) revealed.add(t);
      // Also reveal endpoints of active edges
      for (const e of scene.isoEdges) {
        if (step.edgeKeys.includes(e.key)) {
          const a = scene.nodes.find(n => n.id === e.fromId);
          const b = scene.nodes.find(n => n.id === e.toId);
          if (a) revealed.add(a.type);
          if (b) revealed.add(b.type);
        }
      }

      const obstacles: { x: number; y: number; w: number; h: number }[] = [];
      const hard: { x: number; y: number; w: number; h: number }[] = [];
      for (const n of scene.nodes) {
        const r = nodeScreenRect(n);
        obstacles.push({ x: r.x - 10, y: r.y - 10, w: r.w + 20, h: r.h + 20 });
        const name = namePlateRect(n);
        obstacles.push({ x: name.x - 10, y: name.y - 8, w: name.w + 20, h: name.h + 16 });
        hard.push({ x: name.x - 8, y: name.y - 6, w: name.w + 16, h: name.h + 12 });
      }

      const huggedFloors = [];
      for (const f of scene.floors) {
        const visible = f.memberIds
          .map(mid => scene.nodes.find(n => n.id === mid))
          .filter((n): n is NonNullable<typeof n> => !!n && revealed.has(n.type));
        if (!visible.length) continue;
        const hugged = floorHuggedToMembers(f, visible);
        huggedFloors.push(hugged);
        const r = floorScreenRect(hugged);
        obstacles.push({ x: r.x - 12, y: r.y - 12, w: r.w + 24, h: r.h + 24 });
        const title = labelEn(f.label);
        if (title) {
          const tw = measurePillWidth(title, PILL_FONT);
          const pill = floorPillRect(hugged, tw);
          // Match IsoSolutionScene hard band around hugged floor titles.
          hard.push({ x: pill.x - 20, y: pill.y - 24, w: pill.w + 40, h: pill.h + 48 });
          obstacles.push({ x: pill.x - 14, y: pill.y - 14, w: pill.w + 28, h: pill.h + 28 });
        }
      }

      const activeKeys = new Set(step.edgeKeys);
      const candidates = [];
      for (const e of scene.isoEdges) {
        if (!activeKeys.has(e.key) || !e.label || !e.screenPath || e.screenPath.length < 2) continue;
        candidates.push({
          id: `e-${e.id}`,
          text: labelEn(e.label),
          prefer: e.screenPath[Math.floor(e.screenPath.length / 2)],
          path: e.screenPath,
          kind: 'edge' as const,
        });
      }
      const labels = placeLabels(candidates, obstacles, hard);

      // Assert no edge pill overlaps a hugged floor title (the bug v33 missed).
      for (const lab of labels) {
        for (const f of huggedFloors) {
          const title = labelEn(f.label);
          if (!title) continue;
          const tw = measurePillWidth(title, PILL_FONT);
          const pill = floorPillRect(f, tw);
          if (aabbHit(lab, pill, 4)) {
            pillIssues.push(`edge-floor-pill ${lab.id}(${lab.text})↔${f.id}(${title})`);
          }
        }
        for (const other of labels) {
          if (other.id === lab.id) continue;
          if (aabbHit(lab, other, 4)) {
            pillIssues.push(`edge-pill ${lab.id}↔${other.id}`);
          }
        }
      }
    }

    const issues = [
      ...layoutIssues,
      ...edgeIssues,
      ...fanIssues,
      ...[...new Set(pillIssues)],
    ];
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
