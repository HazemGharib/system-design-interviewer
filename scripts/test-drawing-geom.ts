/**
 * Lightweight unit checks for container move membership (run: npm test).
 */
import assert from 'node:assert/strict';
import { applyContainerMoveDelta, collectContainerMoveMembers } from '../src/interactive/drawingMove';
import type { DrawingBlock, DrawingContainer } from '../src/types';

const containers: DrawingContainer[] = [
  { id: 'outer', label: 'Outer', x: 0, y: 0, w: 400, h: 300, parentId: null },
  { id: 'inner', label: 'Inner', x: 40, y: 40, w: 180, h: 140, parentId: 'outer' },
  { id: 'sibling', label: 'Sibling', x: 500, y: 0, w: 100, h: 100, parentId: null },
];

const blocks: DrawingBlock[] = [
  // Inside outer, outside inner (inner ends at x=220). Explicit size so centers are stable.
  { id: 'by-parent', type: 'api', x: 250, y: 200, w: 100, h: 50, parentId: 'outer' },
  { id: 'by-geom', type: 'cache', x: 280, y: 60, w: 100, h: 50, parentId: null },
  { id: 'in-inner', type: 'db', x: 70, y: 80, w: 100, h: 50, parentId: 'inner' },
  { id: 'outside', type: 'client', x: 600, y: 20, w: 100, h: 50, parentId: null },
];

const members = collectContainerMoveMembers('outer', blocks, containers);
assert.ok(members.containerIds.includes('inner'));
assert.ok(!members.containerIds.includes('sibling'));
assert.ok(members.blockIds.includes('by-parent'));
assert.ok(members.blockIds.includes('by-geom'));
assert.ok(members.blockIds.includes('in-inner'));
assert.ok(!members.blockIds.includes('outside'));

const innerMembers = collectContainerMoveMembers('inner', blocks, containers);
assert.ok(!innerMembers.containerIds.includes('outer'));
assert.ok(innerMembers.blockIds.includes('in-inner'));
assert.ok(!innerMembers.blockIds.includes('by-geom'));
assert.ok(!innerMembers.blockIds.includes('by-parent'));

const moveIds = ['outer', ...members.containerIds];
const starts = {
  containers: Object.fromEntries(
    moveIds.map(id => {
      const c = containers.find(x => x.id === id)!;
      return [id, { x: c.x, y: c.y }];
    }),
  ),
  blocks: Object.fromEntries(
    members.blockIds.map(id => {
      const b = blocks.find(x => x.id === id)!;
      return [id, { x: b.x, y: b.y }];
    }),
  ),
};
const moved = applyContainerMoveDelta(50, 30, members.blockIds, moveIds, blocks, containers, starts);
assert.equal(moved.containers.find(c => c.id === 'outer')!.x, 50);
assert.equal(moved.containers.find(c => c.id === 'inner')!.x, 90);
assert.equal(moved.blocks.find(b => b.id === 'by-geom')!.x, 330);
assert.equal(moved.blocks.find(b => b.id === 'outside')!.x, 600);

console.log('test-drawing-geom: ok');

// Templates JSON: parse + each generic template has ≥2 blocks
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  edgeKey,
  flowsForScenario,
  nodesFromEdgeKeys,
  parseEdgeKey,
  synthesizeFlowsFromDrawing,
  layoutToWalkthroughGraph,
  routeWalkthroughEdge,
} from '../src/interactive/solutionFlows';
import type { ScenarioJson } from '../src/content/types';

function edgePoint(
  box: { x: number; y: number; w: number; h: number },
  toward: { x: number; y: number },
) {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const dx = toward.x - cx;
  const dy = toward.y - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const hx = box.w / 2;
  const hy = box.h / 2;
  const sx = dx !== 0 ? hx / Math.abs(dx) : Infinity;
  const sy = dy !== 0 ? hy / Math.abs(dy) : Infinity;
  const t = Math.min(sx, sy);
  return { x: cx + dx * t, y: cy + dy * t };
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const templates = JSON.parse(readFileSync(join(root, 'src/data/templates.json'), 'utf8')) as {
  generic: { id: string; blocks: unknown[]; edges: unknown[] }[];
  scenarios: Record<string, { blocks: unknown[] }>;
};

assert.ok(Array.isArray(templates.generic) && templates.generic.length >= 3);
for (const tpl of templates.generic) {
  assert.ok(tpl.blocks.length >= 2, `generic template ${tpl.id} needs ≥2 blocks`);
  assert.ok(Array.isArray(tpl.edges));
}
for (const id of [
  'image-upload',
  'url-shortener',
  'chat-messaging',
  'rate-limiter',
  'news-feed',
  'notification-system',
  'typeahead',
  'payment-system',
  'ride-sharing',
  'enterprise-rag',
]) {
  assert.ok(
    (templates.scenarios[id]?.blocks.length || 0) >= 3,
    `scenario starter ${id} needs ≥3 blocks`,
  );
}

assert.equal(edgeKey('api', 'db'), 'api->db');
assert.deepEqual(parseEdgeKey('client->cdn'), { from: 'client', to: 'cdn' });
assert.deepEqual(nodesFromEdgeKeys(['a->b', 'b->c']).sort(), ['a', 'b', 'c']);

const drawing = {
  components: ['client', 'api', 'db'] as const,
  edges: [
    { from: 'client' as const, to: 'api' as const, label: { ar: 'طلب', en: 'request' } },
    { from: 'api' as const, to: 'db' as const, label: { ar: 'كتابة', en: 'write' } },
    { from: 'db' as const, to: 'api' as const, label: { ar: 'رد', en: 'reply' } },
  ],
  referenceLayout: [
    { type: 'client' as const, x: 0, y: 0 },
    { type: 'api' as const, x: 100, y: 0 },
    { type: 'db' as const, x: 200, y: 0 },
  ],
};
const syn = synthesizeFlowsFromDrawing(drawing);
assert.equal(syn.length, 1);
assert.ok(syn[0].steps.length >= 1 && syn[0].steps.length <= 3);

const stub = { drawing, flows: undefined } as Pick<ScenarioJson, 'drawing' | 'flows'>;
assert.equal(flowsForScenario(stub as ScenarioJson).length, 1);


const laid = layoutToWalkthroughGraph({
  components: ['client', 'lb', 'api', 'cache', 'db'],
  edges: [
    { from: 'client', to: 'lb', label: { ar: 'a', en: 'a' } },
    { from: 'lb', to: 'api', label: { ar: 'b', en: 'b' } },
    { from: 'api', to: 'cache', label: { ar: 'c', en: 'c' } },
    { from: 'api', to: 'db', label: { ar: 'd', en: 'd' } },
  ],
  referenceLayout: [
    { type: 'client', x: 20, y: 80 },
    { type: 'lb', x: 150, y: 80 },
    { type: 'api', x: 280, y: 80 },
    { type: 'cache', x: 430, y: 40 },
    { type: 'db', x: 430, y: 140 },
  ],
}, 'horizontal');
assert.equal(laid.blocks.length, 5);
// boxes should not heavily overlap
for (let i = 0; i < laid.blocks.length; i++) {
  for (let j = i + 1; j < laid.blocks.length; j++) {
    const a = laid.blocks[i], b = laid.blocks[j];
    const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    const area = Math.max(0, overlapX) * Math.max(0, overlapY);
    assert.ok(area < 40, `overlap ${a.id}/${b.id} area=${area}`);
  }
}

// Cycle edges must not dump the graph into one vertical column
{
  const cyclic = layoutToWalkthroughGraph({
    components: ['client', 'lb', 'websocket', 'router', 'queue', 'db'],
    edges: [
      { from: 'client', to: 'lb', label: { ar: 'a', en: 'a' } },
      { from: 'lb', to: 'websocket', label: { ar: 'b', en: 'b' } },
      { from: 'websocket', to: 'router', label: { ar: 'c', en: 'c' } },
      { from: 'router', to: 'websocket', label: { ar: 'back', en: 'back' } },
      { from: 'router', to: 'queue', label: { ar: 'd', en: 'd' } },
      { from: 'queue', to: 'db', label: { ar: 'e', en: 'e' } },
    ],
    referenceLayout: [
      { type: 'client', x: 0, y: 40 },
      { type: 'lb', x: 100, y: 40 },
      { type: 'websocket', x: 200, y: 40 },
      { type: 'router', x: 300, y: 40 },
      { type: 'queue', x: 400, y: 40 },
      { type: 'db', x: 500, y: 40 },
    ],
  }, 'horizontal');
  const xs = new Set(cyclic.blocks.map(b => Math.round(b.x)));
  assert.ok(xs.size >= 4, `expected layered x columns, got ${xs.size}: ${[...xs]}`);

  // Routed edges must not cut through intermediate nodes
  for (const e of cyclic.edges) {
    const ba = cyclic.blocks.find(b => b.id === e.fromId)!;
    const bb = cyclic.blocks.find(b => b.id === e.toId)!;
    const path = routeWalkthroughEdge(ba, bb, cyclic.blocks, edgePoint);
    assert.ok(path.length >= 2, `path ${e.key}`);
    const others = cyclic.blocks.filter(b => b.id !== ba.id && b.id !== bb.id);
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const steps = 12;
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const px = a.x + (b.x - a.x) * t;
        const py = a.y + (b.y - a.y) * t;
        for (const ob of others) {
          const hit = px > ob.x + 2 && px < ob.x + ob.w - 2 && py > ob.y + 2 && py < ob.y + ob.h - 2;
          assert.ok(!hit, `edge ${e.key} hits ${ob.id} at ${px.toFixed(1)},${py.toFixed(1)}`);
        }
      }
    }
  }
}

// Multi-container: membership from reference coords; laid-out boxes must not overlap
{
  const multi = layoutToWalkthroughGraph({
    components: ['client', 'lb', 'api', 'storage', 'queue', 'worker', 'db'],
    edges: [
      { from: 'client', to: 'lb', label: { ar: 'a', en: 'a' } },
      { from: 'lb', to: 'api', label: { ar: 'b', en: 'b' } },
      { from: 'api', to: 'db', label: { ar: 'c', en: 'c' } },
      { from: 'storage', to: 'queue', label: { ar: 'd', en: 'd' } },
      { from: 'queue', to: 'worker', label: { ar: 'e', en: 'e' } },
      { from: 'worker', to: 'db', label: { ar: 'f', en: 'f' } },
    ],
    referenceLayout: [
      { type: 'client', x: 40, y: 50 },
      { type: 'lb', x: 200, y: 50 },
      { type: 'api', x: 360, y: 50 },
      { type: 'storage', x: 40, y: 300 },
      { type: 'queue', x: 200, y: 300 },
      { type: 'worker', x: 360, y: 300 },
      { type: 'db', x: 640, y: 160 },
    ],
    containers: [
      { id: 'query', label: { ar: 'Q', en: 'Query path' }, x: 20, y: 20, w: 520, h: 200 },
      { id: 'ingest', label: { ar: 'I', en: 'Ingest path' }, x: 20, y: 270, w: 500, h: 200 },
    ],
  }, 'horizontal');
  const q = multi.containers.find(c => c.id === 'query')!;
  const ing = multi.containers.find(c => c.id === 'ingest')!;
  assert.ok(q.memberIds.includes('client') && q.memberIds.includes('api'), `query members ${q.memberIds}`);
  assert.ok(ing.memberIds.includes('storage') && ing.memberIds.includes('worker'), `ingest members ${ing.memberIds}`);
  assert.ok(!q.memberIds.includes('db') && !ing.memberIds.includes('db'), 'db stays shared');
  const overlapX = Math.min(q.x + q.w, ing.x + ing.w) - Math.max(q.x, ing.x);
  const overlapY = Math.min(q.y + q.h, ing.y + ing.h) - Math.max(q.y, ing.y);
  const area = Math.max(0, overlapX) * Math.max(0, overlapY);
  assert.equal(area, 0, `query/ingest containers overlap area=${area}`);
  // titles sit above node tops
  const qTop = Math.min(...multi.blocks.filter(b => q.memberIds.includes(b.id)).map(b => b.y));
  const iTop = Math.min(...multi.blocks.filter(b => ing.memberIds.includes(b.id)).map(b => b.y));
  assert.ok(q.y + 12 <= qTop, 'query title band above nodes');
  assert.ok(ing.y + 12 <= iTop, 'ingest title band above nodes');
}

console.log('test-templates-flows: ok');
