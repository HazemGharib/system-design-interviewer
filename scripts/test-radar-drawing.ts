/**
 * Unit checks for radar trade-off scoring, capacity empty→0, drawing extras penalty,
 * tick padding, delete reparent, and storage envelope migration (run via npm test).
 */
import assert from 'node:assert/strict';
import { computeRadarScores } from '../src/interactive/radar';
import { scoreDrawingAgainstExpected } from '../src/interactive/drawingScore';
import { applyDrawingDelete } from '../src/interactive/drawingDelete';
import { normalizeTicks } from '../src/interactive/ticksNormalize';
import { parseStoredGlobal } from '../src/interactive/storageEnvelope';
import type {
  CapacityState,
  ChaosState,
  DrawingBlock,
  DrawingContainer,
  DrawingEdge,
  DrawingState,
  SavedScenarioState,
  Stage,
  TradeoffState,
} from '../src/types';

const blankDetail = {
  ar: { why: '', how: '', tradeoffs: '', examples: '', mistakes: '' },
  en: { why: '', how: '', tradeoffs: '', examples: '', mistakes: '' },
};

function item(en: string): Stage['items'][number] {
  return { text: { ar: en, en }, detail: blankDetail };
}

function emptyDrawing(): DrawingState {
  return {
    blocks: [],
    containers: [],
    edges: [],
    compared: false,
    matchedComponents: [],
    missedComponents: [],
    matchedEdges: [],
    missedEdges: [],
    score: 0,
  };
}

function emptyCapacity(): CapacityState {
  return { variables: {}, values: {}, checked: false, results: {}, autoChecked: false, autoResults: {} };
}

function emptyChaos(): ChaosState {
  return { enabled: false, activeIncidentId: null, deadline: null, responses: {}, triggered: [] };
}

function emptyTradeoffs(): TradeoffState {
  return { answers: {} };
}

function baseState(over: Partial<SavedScenarioState> = {}): SavedScenarioState {
  return {
    answers: {},
    ticks: {},
    revealed: {},
    expanded: {},
    view: 'clarify',
    remaining: 2700,
    running: false,
    deadline: null,
    level: 'senior',
    drawing: emptyDrawing(),
    capacity: emptyCapacity(),
    chaos: emptyChaos(),
    tradeoffs: emptyTradeoffs(),
    history: [],
    ...over,
  };
}

const stages: Stage[] = [
  {
    id: 'clarify',
    title: { ar: 'c', en: 'c' },
    shortTitle: { ar: 'c', en: 'c' },
    prompt: { ar: 'p', en: 'p' },
    items: [item('a'), item('b')],
    level: 'senior',
  },
  {
    id: 'architecture',
    title: { ar: 'a', en: 'a' },
    shortTitle: { ar: 'a', en: 'a' },
    prompt: { ar: 'p', en: 'p' },
    items: [item('a')],
    level: 'senior',
  },
  {
    id: 'scaling',
    title: { ar: 's', en: 's' },
    shortTitle: { ar: 's', en: 's' },
    prompt: { ar: 'p', en: 'p' },
    items: [item('a'), item('b')],
    level: 'senior',
  },
  {
    id: 'tradeoffs',
    title: { ar: 't', en: 't' },
    shortTitle: { ar: 't', en: 't' },
    prompt: { ar: 'p', en: 'p' },
    items: [item('a')],
    level: 'senior',
  },
];

// --- M31: wrong trade-off → 0 ---
{
  const state = baseState({
    ticks: { clarify: [false, false], architecture: [false], scaling: [false, false], tradeoffs: [false] },
    tradeoffs: {
      answers: {
        t1: { choice: 'A', justification: 'x', revealed: true, scored: false },
        t2: { choice: 'B', justification: 'y', revealed: true, scored: true },
      },
    },
  });
  const scores = computeRadarScores(state, stages);
  // avg(tradeoffsStage=0, avg([0, 1])=0.5) = 0.25 → 25
  assert.equal(scores.tradeoffs, 25);
}

// --- M32: capacity empty → estimation 0; dataModeling does not use architecture ---
{
  const state = baseState({
    ticks: {
      clarify: [true, true],
      architecture: [true],
      scaling: [true, false],
      tradeoffs: [false],
    },
    capacity: { ...emptyCapacity(), checked: false, results: {} },
  });
  const scores = computeRadarScores(state, stages);
  assert.equal(scores.estimation, 0);
  // dataModeling = scaling only = 50; architecture axis is 100 (tick) — they must differ
  assert.equal(scores.dataModeling, 50);
  assert.equal(scores.architecture, 100);
  assert.notEqual(scores.dataModeling, scores.architecture);
}

// --- M30: extras penalize score ---
{
  const expected = {
    components: ['client', 'api', 'db'] as ('client' | 'api' | 'db')[],
    edges: [
      { from: 'client' as const, to: 'api' as const, label: { ar: '', en: '' } },
      { from: 'api' as const, to: 'db' as const, label: { ar: '', en: '' } },
    ],
    referenceLayout: [] as { type: 'client' | 'api' | 'db'; x: number; y: number }[],
  };
  const perfectBlocks: DrawingBlock[] = [
    { id: '1', type: 'client', x: 0, y: 0 },
    { id: '2', type: 'api', x: 0, y: 0 },
    { id: '3', type: 'db', x: 0, y: 0 },
  ];
  const perfectEdges: DrawingEdge[] = [
    { id: 'e1', from: '1', to: '2' },
    { id: 'e2', from: '2', to: '3' },
  ];
  const perfect = scoreDrawingAgainstExpected(perfectBlocks, perfectEdges, expected);
  assert.equal(perfect.score, 1);
  assert.equal(perfect.extraComponents, 0);
  assert.equal(perfect.extraEdges, 0);

  const withExtras = scoreDrawingAgainstExpected(
    [...perfectBlocks, { id: '4', type: 'cache', x: 0, y: 0 }, { id: '5', type: 'queue', x: 0, y: 0 }],
    [...perfectEdges, { id: 'e3', from: '2', to: '4' }],
    expected,
  );
  assert.ok(withExtras.score < perfect.score, `extras should lower score: ${withExtras.score}`);
  assert.equal(withExtras.extraComponents, 2);
  assert.equal(withExtras.extraEdges, 1);
}

// --- M29: ticks pad/trim ---
{
  const scenario = {
    id: 'x',
    title: { ar: '', en: '' },
    description: { ar: '', en: '' },
    difficulty: { ar: '', en: '' },
    estimatedTime: { ar: '', en: '' },
    problemStatement: { ar: '', en: '' },
    facts: [],
    stages,
  };
  const padded = normalizeTicks(scenario, 'senior', { clarify: [true], scaling: [true, true, true, true] });
  assert.deepEqual(padded.clarify, [true, false]);
  assert.deepEqual(padded.scaling, [true, true]);
  assert.equal(padded.architecture.length, 1);
}

// --- M33: delete container reparents nested containers ---
{
  const containers: DrawingContainer[] = [
    { id: 'outer', label: 'O', x: 0, y: 0, w: 200, h: 200, parentId: null },
    { id: 'inner', label: 'I', x: 10, y: 10, w: 80, h: 80, parentId: 'outer' },
  ];
  const blocks: DrawingBlock[] = [
    { id: 'b1', type: 'api', x: 20, y: 20, parentId: 'outer' },
  ];
  const next = applyDrawingDelete({ blocks, containers, edges: [] }, { kind: 'container', id: 'outer' });
  assert.equal(next.containers.length, 1);
  assert.equal(next.containers[0].id, 'inner');
  assert.equal(next.containers[0].parentId, null);
  assert.equal(next.blocks[0].parentId, null);
}

// --- M36: storage envelope migration/repair ---
{
  const migrated = parseStoredGlobal({
    lang: 'en',
    currentScenario: null,
    scenarios: {},
    pitfallsKnown: { 'meaningful-names': true, junk: false },
    awsKnown: { 'amazon-s3': true, skip: false },
  });
  assert.equal(migrated.version, 6);
  assert.equal(migrated.lang, 'en');
  assert.deepEqual(migrated.pitfallsKnown, { 'meaningful-names': true });
  assert.deepEqual(migrated.awsKnown, { 'amazon-s3': true });
  const junk = parseStoredGlobal(null);
  assert.equal(junk.version, 6);
  assert.equal(junk.lang, 'ar');
  assert.deepEqual(junk.pitfallsKnown, {});
  assert.deepEqual(junk.awsKnown, {});
  const bad = parseStoredGlobal({ lang: 'xx', scenarios: 'nope' });
  assert.equal(bad.lang, 'ar');
  assert.deepEqual(bad.scenariosRaw, {});
  // v5 localStorage without awsKnown still migrates
  const fromV5 = parseStoredGlobal({
    version: 5,
    lang: 'ar',
    currentScenario: null,
    scenarios: {},
    pitfallsKnown: { dry: true },
  });
  assert.equal(fromV5.version, 6);
  assert.deepEqual(fromV5.awsKnown, {});
  assert.deepEqual(fromV5.pitfallsKnown, { dry: true });
}

console.log('test-radar-drawing: ok');
