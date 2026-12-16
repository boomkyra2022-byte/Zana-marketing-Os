// Run: node --test tests/clip-score-levels.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(rel, requireMap = {}) {
  const src = fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
  const mod = { exports: {} };
  const req = (name) => requireMap[name] ?? require(name);
  new Function('module', 'exports', 'require', ts.transpileModule(src, { compilerOptions: { module: 'commonjs', target: 'es2020' } }).outputText)(mod, mod.exports, req);
  return mod.exports;
}

const score = load('prompts/creative-score.ts');
const analyzer = load('prompts/video-analyzer.ts', { './creative-score': score });
const rewrite = load('prompts/v2-rewrite.ts', { './creative-score': score });
const { CONTENT_LEVELS, SCORE_DIMENSIONS, dimensionMax, normalizeScores, verdictForScore, creativeScoreRubricText, isContentLevel } = score;

test('every level weights the same 7 dimensions and adds up to 100', () => {
  const keys = SCORE_DIMENSIONS.map((d) => d.key).sort();
  for (const l of [1, 2, 3]) {
    const dims = CONTENT_LEVELS[l].dimensions;
    assert.deepEqual(dims.map((d) => d.key).sort(), keys, `level ${l} keys`);
    assert.equal(dims.reduce((a, d) => a + d.weight, 0), 100, `level ${l} total`);
  }
  assert.equal(SCORE_DIMENSIONS.reduce((a, d) => a + d.weight, 0), 100);
});

test('structure follows the Content Video Framework', () => {
  assert.deepEqual(CONTENT_LEVELS[1].structure.map((s) => s.key), ['hook', 'situation', 'emotion', 'soft_solution', 'loop_curiosity']);
  assert.deepEqual(CONTENT_LEVELS[2].structure.map((s) => s.key), ['hook', 'pain', 'demonstration', 'proof', 'before_after']);
  assert.deepEqual(CONTENT_LEVELS[3].structure.map((s) => s.key), ['hook', 'offer', 'urgency', 'proof', 'risk_reversal', 'hard_cta']);
});

test('levels shift weight to what that level must do', () => {
  assert.ok(dimensionMax(1).hook > dimensionMax(3).hook);
  assert.ok(dimensionMax(1).offer_cta < dimensionMax(3).offer_cta);
  assert.ok(dimensionMax(2).proof_trust > dimensionMax(1).proof_trust);
  assert.deepEqual(dimensionMax(null), Object.fromEntries(SCORE_DIMENSIONS.map((d) => [d.key, d.weight])));
});

test('normalizeScores clamps to the level max and recomputes total + verdict', () => {
  const e = (s) => ({ score: s, what_works: null, what_hurts: null, recommendation: null });
  const r = normalizeScores(
    { hook: e(40), retention_pacing: e(18), message_clarity: e(12), product_benefit_integration: e(8), proof_trust: e(-3), offer_cta: e(9.44), native_execution: e(14) },
    1
  );
  assert.equal(r.breakdown.hook.score, 25);
  assert.equal(r.breakdown.proof_trust.score, 0);
  assert.equal(r.breakdown.offer_cta.score, 9.4);
  assert.equal(r.total, 86.4);
  assert.equal(r.verdict, 'PRIORITY TEST');
  // same raw offer score is fine in level 3 (max 30)
  assert.equal(normalizeScores({ offer_cta: e(28) }, 3).breakdown.offer_cta.score, 28);
  assert.equal(normalizeScores({ offer_cta: e(28) }, 1).breakdown.offer_cta.score, 10);
});

test('complete structure (YES/PARTIAL) keeps every dimension at 65% or more', () => {
  const e = (x) => ({ score: x, what_works: null, what_hurts: null, recommendation: null });
  // the Level 2 clip from the team's screenshot: 66 -> REVISE under the old rules
  const bd = { hook: e(11), retention_pacing: e(10), message_clarity: e(12), product_benefit_integration: e(10), proof_trust: e(11), offer_cta: e(9), native_execution: e(3) };
  const st = (p) => ['hook', 'pain', 'demonstration', 'proof', 'before_after'].map((k, i) => ({ step: k, present: i === 0 ? 'YES' : p }));
  const plain = normalizeScores(bd, 2);
  assert.equal(plain.total, 66);
  assert.equal(plain.floorApplied, false);
  const lenient = normalizeScores(bd, 2, st('PARTIAL'));
  assert.equal(lenient.floorApplied, true);
  assert.equal(lenient.breakdown.product_benefit_integration.score, 13);
  assert.equal(lenient.breakdown.proof_trust.score, 13);
  assert.equal(lenient.breakdown.native_execution.score, 3.3);
  assert.equal(lenient.breakdown.hook.score, 11);
  assert.ok(lenient.total >= 70, String(lenient.total));
  assert.equal(lenient.verdict, 'READY TO TEST');
  // a missing step means no floor
  const missing = st('PARTIAL'); missing[3].present = 'NO';
  assert.equal(normalizeScores(bd, 2, missing).floorApplied, false);
});

test('verdict thresholds have no gaps', () => {
  assert.equal(verdictForScore(54.9), 'REJECT');
  assert.equal(verdictForScore(55), 'REVISE');
  assert.equal(verdictForScore(69.9), 'REVISE');
  assert.equal(verdictForScore(70), 'READY TO TEST');
  assert.equal(verdictForScore(84.9), 'READY TO TEST');
  assert.equal(verdictForScore(85), 'PRIORITY TEST');
});

test('rubric tells the AI to judge meaning, not exact wording', () => {
  for (const l of [1, 2, 3, null]) {
    const t = creativeScoreRubricText(l);
    assert.match(t, /Judge by MEANING, not exact wording/);
    assert.match(t, /<55 REJECT, 55-69 REVISE, 70-84 READY TO TEST, 85\+ PRIORITY TEST/);
  }
});

test('isContentLevel', () => {
  assert.ok(isContentLevel(2));
  assert.ok(!isContentLevel('2'));
  assert.ok(!isContentLevel(4));
  assert.ok(!isContentLevel(null));
});

const baseCtx = {
  product: null, persona: null, objective: null, platform: 'TikTok', transcript: 'x', frameTimestamps: [0, 1], durationSec: 10,
  originalIdea: null, originalScript: null, originalStoryboard: null, knowledgeText: ''
};

test('analyzer prompt with a planned level uses only that rubric', () => {
  const { system } = analyzer.buildVideoAnalyzerPrompt({ ...baseCtx, contentLevel: 3 });
  assert.match(system, /planned this clip as LEVEL 3/);
  assert.match(system, /LEVEL 3 — Conversion/);
  assert.doesNotMatch(system, /LEVEL 1 — Awareness/);
  assert.match(system, /"offer_cta": \{"score": number \(0-30\)/);
  assert.match(system, /"risk_reversal"/);
});

test('analyzer prompt in auto mode lists all three levels', () => {
  const { system } = analyzer.buildVideoAnalyzerPrompt({ ...baseCtx, contentLevel: null });
  assert.match(system, /FIRST decide the level/);
  for (const n of ['LEVEL 1 — Awareness', 'LEVEL 2 — Consideration', 'LEVEL 3 — Conversion']) assert.ok(system.includes(n), n);
  assert.match(creativeScoreRubricText(null), /did not say which level/);
});

test('V2 rewrite keeps the clip on its level', () => {
  const ctx = { product: null, persona: null, transcript: '', scoreTotal: 70, verdict: 'REVISE', scoreBreakdown: {}, timelineFindings: [], storyboardComparison: null, riskFlags: [], originalHook: null, originalCta: null };
  assert.match(rewrite.buildV2RewritePrompt({ ...ctx, contentLevel: 1 }).system, /LEVEL 1 Awareness[\s\S]*no hard sell in Level 1/);
  assert.doesNotMatch(rewrite.buildV2RewritePrompt(ctx).system, /LEVEL \d/);
});
