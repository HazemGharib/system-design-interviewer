/**
 * Fail if any iso walkthrough scene has overlapping footprints/silhouettes/labels.
 * Run: npx tsx scripts/test-iso-overlap.ts
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { layoutToWalkthroughGraph } from '../src/interactive/solutionFlows';
import { buildIsoScene, findLayoutOverlaps } from '../src/components/iso/isoLayout';
import { MIN_FOOTPRINT_GAP } from '../src/components/iso/project';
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

for (const id of ids) {
  const raw = JSON.parse(readFileSync(join(scenariosDir, `${id}.json`), 'utf8')) as ScenarioJson;
  if (!raw.drawing?.referenceLayout?.length) {
    report.push(`${id}: SKIP (no referenceLayout)`);
    continue;
  }
  // App packs left→right for both desktop and phone (phone uses focus camera, not a vertical re-pack).
  for (const orientation of ['horizontal'] as const) {
    const graph = layoutToWalkthroughGraph(raw.drawing, orientation, sizeOf);
    const scene = buildIsoScene(graph.blocks, graph.containers, graph.edges, {
      vertical: false,
    });
    const issues = findLayoutOverlaps(scene.nodes, scene.floors);
    const line = `${id} [${orientation}] nodes=${scene.nodes.length} floors=${scene.floors.length} gap≥${MIN_FOOTPRINT_GAP} → ${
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
