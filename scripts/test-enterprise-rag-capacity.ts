/**
 * Locks Enterprise RAG capacity defaults so formula/narrative numbers cannot drift.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { computeCapacity, type CapacityModel } from '../src/interactive/capacityEngine';

const path = join('src/data/scenarios', 'enterprise-rag.json');
const sc = JSON.parse(readFileSync(path, 'utf8')) as {
  facts: { label: { en: string }; value: { en: string } }[];
  capacity: CapacityModel;
};

assert.ok(sc.capacity, 'enterprise-rag missing capacity');

const { metrics } = computeCapacity(sc.capacity, {}, { fillDefaults: true });

function approx(actual: number, expected: number, eps = 1e-6) {
  assert.ok(Number.isFinite(actual), `non-finite actual (expected ${expected})`);
  assert.ok(
    Math.abs(actual - expected) <= eps * Math.max(1, Math.abs(expected)),
    `expected ${expected}, got ${actual}`,
  );
}

// Hand-checked defaults (see capacity steps + facts)
assert.equal(metrics.chunksTotal, 30_000_000);
assert.equal(metrics.corpusTokens, 7_500_000_000);
assert.equal(metrics.tokensPerChunk, 250);
approx(metrics.vectorGbRaw, 122.88);
approx(metrics.vectorGbIndexed, 307.2);
assert.equal(metrics.textStorageGb, 30);
assert.equal(metrics.missQps, 260);
assert.equal(metrics.llmQps, 260);
assert.equal(metrics.retrieveFanoutPerSec, 13_000);
assert.equal(metrics.inputTokensPerQuery, 2090);
assert.equal(metrics.inTokensPerSec, 543_400);
assert.equal(metrics.outTokensPerSec, 130_000);
assert.equal(metrics.llmConcurrency, 390);
assert.equal(metrics.apiServers, 8);
assert.equal(metrics.apiServersHeadroom, 12);
assert.equal(metrics.ingestChunksDay, 300_000);
approx(metrics.ingestChunkQps, 300_000 / 86400);
approx(metrics.fullReindexHours, 30_000_000 / 200 / 3600);
assert.equal(metrics.embedCostRebuildUsd, 150);
assert.equal(metrics.avgMissQps, 52);
assert.equal(metrics.dailyInTokens, 52 * 86400 * 2090);
assert.equal(metrics.dailyOutTokens, 52 * 86400 * 500);
approx(metrics.dailyLlmCostUsd, metrics.dailyInTokens / 1e6 * 3 + metrics.dailyOutTokens / 1e6 * 15);
approx(metrics.monthlyLlmCostUsd, metrics.dailyLlmCostUsd * 30);
assert.equal(metrics.ttftBudgetMs, 1200);

// Scientific notation must not appear in exprs (engine does not parse 1e9)
for (const m of sc.capacity.metrics) {
  assert.doesNotMatch(m.expr, /[0-9]e[+-]?[0-9]/i, `${m.id} expr uses scientific notation: ${m.expr}`);
  assert.ok(Number.isFinite(metrics[m.id]), `${m.id} is not finite: ${metrics[m.id]}`);
}

// Narrative facts stay aligned with calculator
const corpus = sc.facts.find(f => f.label.en === 'Corpus size')!;
assert.match(corpus.value.en, /7\.5B/);
assert.match(corpus.value.en, /250/);
const qps = sc.facts.find(f => f.label.en === 'Query QPS')!;
assert.match(qps.value.en, /80/);
assert.match(qps.value.en, /400/);

// TTFT budget must meet the stated 1.2s first-token SLO
assert.ok(metrics.ttftBudgetMs <= 1200 + 1e-9, `TTFT budget ${metrics.ttftBudgetMs} exceeds 1200ms SLO`);

console.log('test-enterprise-rag-capacity: ok');
