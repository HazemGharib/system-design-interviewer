/**
 * Capacity calculator fixes (B1–B3, M1): image-upload write-path servers,
 * typeahead originQps ÷100, ceil on fractional servers.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeCapacity, evalExpr, type CapacityModel } from '../src/interactive/capacityEngine';

function loadCapacity(scenarioId: string): CapacityModel {
  const path = join('src/data/scenarios', `${scenarioId}.json`);
  const sc = JSON.parse(readFileSync(path, 'utf8')) as { capacity?: CapacityModel };
  assert.ok(sc.capacity, `missing capacity for ${scenarioId}`);
  return sc.capacity;
}

function defaultsFor(model: CapacityModel): Record<string, number> {
  const vars: Record<string, number> = {};
  for (const v of model.variables) vars[v.id] = v.default;
  return vars;
}

// B1: Image Upload defaults → ~2M uploads/day, 6 TB/day, ~23 write QPS
{
  const model = loadCapacity('image-upload');
  const v = defaultsFor(model);
  assert.equal(v.uploadsPerUser, 0.2);
  assert.equal(v.avgSizeMb, 3);
  assert.equal(v.peakFactor, 2);
  const { metrics } = computeCapacity(model, {}, { fillDefaults: true });
  assert.ok(Math.abs(metrics.uploadsDay - 2_000_000) < 1, `uploadsDay=${metrics.uploadsDay}`);
  assert.ok(Math.abs(metrics.writeQps - 2_000_000 / 86400) < 0.05, `writeQps=${metrics.writeQps}`);
  assert.ok(Math.abs(metrics.storageDay - 6) < 0.05, `storageDay=${metrics.storageDay}`);
}

// B2: servers sized from write peak with ceil → 1 with defaults
{
  const model = loadCapacity('image-upload');
  const peak = model.metrics.find(m => m.id === 'peakQps')!;
  const serversM = model.metrics.find(m => m.id === 'servers')!;
  assert.match(peak.expr, /writeQps/);
  assert.doesNotMatch(peak.expr, /readQps/);
  assert.match(serversM.expr, /ceil/);
  const { metrics } = computeCapacity(model, {}, { fillDefaults: true });
  assert.equal(metrics.servers, 1, `servers=${metrics.servers}`);
  assert.ok(metrics.peakQps < 100, `peak write qps should be ~46, got ${metrics.peakQps}`);
}

// B3: typeahead originQps display includes ÷100; value ~30k not ~3M
{
  const model = loadCapacity('typeahead');
  const m = model.metrics.find(x => x.id === 'originQps')!;
  const displayText = m.display.map(p => ('text' in p ? p.text : '')).join('');
  assert.match(displayText, /÷\s*100/);
  const { metrics } = computeCapacity(model, {}, { fillDefaults: true });
  assert.ok(metrics.originQps < 500_000, `originQps too large: ${metrics.originQps}`);
  assert.ok(metrics.originQps > 1_000, `originQps too small: ${metrics.originQps}`);
}

// M1: ceil yields integers for typeahead nodes / ride-sharing matchWorkers
{
  for (const [sid, mid] of [
    ['typeahead', 'nodes'],
    ['ride-sharing', 'matchWorkers'],
    ['image-upload', 'servers'],
  ] as const) {
    const model = loadCapacity(sid);
    const m = model.metrics.find(x => x.id === mid);
    assert.ok(m, `missing ${sid}.${mid}`);
    assert.match(m.expr, /ceil/, `${sid}.${mid} missing ceil`);
    const { metrics } = computeCapacity(model, {}, { fillDefaults: true });
    const n = metrics[mid];
    assert.ok(Number.isFinite(n), `${sid}.${mid}=${n}`);
    assert.equal(n, Math.ceil(n), `${sid}.${mid} not integer: ${n}`);
  }
}

assert.equal(evalExpr('ceil(4.63)', {}), 5);

console.log('test-capacity-fixes: ok');
