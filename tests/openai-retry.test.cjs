// Run: node --test tests/openai-retry.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const src = fs.readFileSync(path.join(__dirname, '../lib/ai/retry.ts'), 'utf8');
const mod = { exports: {} };
new Function('module', 'exports', ts.transpileModule(src, { compilerOptions: { module: 'commonjs', target: 'es2020' } }).outputText)(mod, mod.exports);
const { fetchWithRetry, isQuotaExhausted, parseResetDuration, retryDelayMs } = mod.exports;

const res = (status, body = '{}', headers = {}) => new Response(body, { status, headers });
const rateLimited = (h = {}) => res(429, JSON.stringify({ error: { code: 'rate_limit_exceeded', message: 'Rate limit reached for gpt-4o' } }), h);
const noCredit = () => res(429, JSON.stringify({ error: { code: 'insufficient_quota', message: 'You exceeded your current quota' } }));

function harness(responses) {
  const waits = [];
  let calls = 0;
  const send = async () => {
    const r = responses[Math.min(calls, responses.length - 1)];
    calls++;
    if (r instanceof Error) throw r;
    return typeof r === 'function' ? r() : r;
  };
  return { send, waits, sleep: async (ms) => { waits.push(ms); }, calls: () => calls };
}

test('retries a rate limit and succeeds', async () => {
  const h = harness([rateLimited(), rateLimited(), res(200, '{"ok":1}')]);
  const r = await fetchWithRetry(h.send, { sleep: h.sleep });
  assert.equal(r.status, 200);
  assert.equal(h.calls(), 3);
  assert.equal(h.waits.length, 2);
});

test('does not retry when credit is used up', async () => {
  const h = harness([noCredit(), res(200)]);
  const r = await fetchWithRetry(h.send, { sleep: h.sleep });
  assert.equal(r.status, 429);
  assert.equal(h.calls(), 1);
});

test('gives up after the retry limit and returns the last error', async () => {
  const h = harness([() => rateLimited()]);
  const r = await fetchWithRetry(h.send, { sleep: h.sleep, retries: 3 });
  assert.equal(r.status, 429);
  assert.equal(h.calls(), 4);
});

test('5xx is retried, 4xx (other than 408/409/429) is not', async () => {
  const a = harness([res(503), res(200)]);
  assert.equal((await fetchWithRetry(a.send, { sleep: a.sleep })).status, 200);
  const b = harness([res(400), res(200)]);
  assert.equal((await fetchWithRetry(b.send, { sleep: b.sleep })).status, 400);
  assert.equal(b.calls(), 1);
});

test('honours Retry-After and caps the wait', async () => {
  const h = harness([rateLimited({ 'retry-after': '7' }), res(200)]);
  await fetchWithRetry(h.send, { sleep: h.sleep, baseDelayMs: 100 });
  assert.equal(h.waits[0], 7000);
  assert.equal(retryDelayMs(new Headers({ 'retry-after': '600' }), 0, 100, 20000), 20000);
  assert.equal(retryDelayMs(new Headers({ 'x-ratelimit-reset-tokens': '6s', 'x-ratelimit-reset-requests': '1s' }), 0, 100, 20000), 6000);
});

test('stops when the waiting budget would be exceeded', async () => {
  const h = harness([rateLimited({ 'retry-after': '15' }), rateLimited({ 'retry-after': '15' }), res(200)]);
  const r = await fetchWithRetry(h.send, { sleep: h.sleep, budgetMs: 20000 });
  assert.equal(r.status, 429);
  assert.equal(h.calls(), 2);
});

test('dropped connection is retried, a timeout is not', async () => {
  const net = Object.assign(new TypeError('fetch failed'), { name: 'TypeError' });
  const a = harness([net, res(200)]);
  assert.equal((await fetchWithRetry(a.send, { sleep: a.sleep })).status, 200);
  const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
  const b = harness([timeout, res(200)]);
  await assert.rejects(fetchWithRetry(b.send, { sleep: b.sleep }), /timed out/);
  assert.equal(b.calls(), 1);
});

test('helpers', () => {
  assert.ok(isQuotaExhausted('{"error":{"code":"insufficient_quota"}}'));
  assert.ok(!isQuotaExhausted('{"error":{"code":"rate_limit_exceeded"}}'));
  assert.equal(parseResetDuration('6m0s'), 360000);
  assert.equal(parseResetDuration('20ms'), 20);
  assert.equal(parseResetDuration('1.5s'), 1500);
  assert.equal(parseResetDuration('2'), 2000);
  assert.equal(parseResetDuration(null), null);
});
