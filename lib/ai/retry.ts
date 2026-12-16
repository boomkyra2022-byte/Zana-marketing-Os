// Automatic retry for OpenAI calls when several people run AI tools at the
// same time (team request 16 Dec 2026: 3 people share Video Analyzer and hit
// "เรียกถี่เกินไป"). Retries rate limits (429) and temporary server errors
// (5xx) with backoff, honouring OpenAI's Retry-After / x-ratelimit-reset
// headers. Does NOT retry when the account is out of credit
// (insufficient_quota) — waiting will not fix that — and never retries a
// request that timed out, so a long vision call cannot run past the route's
// time limit.

export interface RetryOptions {
  /** Extra attempts after the first one. */
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Total time we are willing to spend waiting between attempts. */
  budgetMs?: number;
  sleep?: (ms: number) => Promise<void>;
  onRetry?: (info: { attempt: number; status: number | null; waitMs: number }) => void;
}

const RETRYABLE_STATUS = new Set([408, 409, 429, 500, 502, 503, 504]);

/** OpenAI answers 429 both for "too many requests" and "no credit left". */
export function isQuotaExhausted(body: string): boolean {
  return /insufficient_quota|billing_hard_limit|exceeded your current quota/i.test(body);
}

/** Parses OpenAI reset values such as "1s", "20ms", "6m0s", "1.5s". */
export function parseResetDuration(v: string | null): number | null {
  if (!v) return null;
  const s = v.trim();
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s) * 1000);
  let ms = 0;
  let matched = false;
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)) {
    matched = true;
    const n = Number(m[1]);
    ms += m[2] === 'ms' ? n : m[2] === 's' ? n * 1000 : m[2] === 'm' ? n * 60000 : n * 3600000;
  }
  return matched ? Math.round(ms) : null;
}

/** How long to wait before the next attempt (ms). */
export function retryDelayMs(headers: Headers | null, attempt: number, baseDelayMs: number, maxDelayMs: number): number {
  let hinted: number | null = null;
  if (headers) {
    const retryAfterMs = Number(headers.get('retry-after-ms'));
    const retryAfter = headers.get('retry-after');
    if (Number.isFinite(retryAfterMs) && retryAfterMs > 0) hinted = retryAfterMs;
    else if (retryAfter && /^\d+(\.\d+)?$/.test(retryAfter.trim())) hinted = Number(retryAfter) * 1000;
    else {
      const resets = [parseResetDuration(headers.get('x-ratelimit-reset-requests')), parseResetDuration(headers.get('x-ratelimit-reset-tokens'))].filter(
        (x): x is number => x !== null && x > 0
      );
      if (resets.length) hinted = Math.max(...resets);
    }
  }
  const backoff = baseDelayMs * 2 ** attempt;
  const jitter = Math.round(backoff * 0.25 * Math.random());
  return Math.min(maxDelayMs, Math.max(hinted ?? 0, backoff + jitter));
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Calls `send` and retries on 429 / 5xx / dropped connections.
 * Returns the last Response (ok or not) so callers keep their own error handling.
 */
export async function fetchWithRetry(send: () => Promise<Response>, opts: RetryOptions = {}): Promise<Response> {
  const retries = opts.retries ?? 3;
  const base = opts.baseDelayMs ?? 2000;
  const max = opts.maxDelayMs ?? 20000;
  let budget = opts.budgetMs ?? 45000;
  const sleep = opts.sleep ?? defaultSleep;

  for (let attempt = 0; ; attempt++) {
    let res: Response | null = null;
    try {
      res = await send();
    } catch (err: any) {
      // A timeout means the request already used its time — do not start another.
      const retryableNetwork = err?.name !== 'TimeoutError' && err?.name !== 'AbortError';
      if (!retryableNetwork || attempt >= retries) throw err;
      const waitMs = retryDelayMs(null, attempt, base, max);
      if (waitMs > budget) throw err;
      budget -= waitMs;
      opts.onRetry?.({ attempt: attempt + 1, status: null, waitMs });
      await sleep(waitMs);
      continue;
    }

    if (res.ok || !RETRYABLE_STATUS.has(res.status) || attempt >= retries) return res;
    if (res.status === 429) {
      const body = await res.clone().text().catch(() => '');
      if (isQuotaExhausted(body)) return res;
    }
    const waitMs = retryDelayMs(res.headers, attempt, base, max);
    if (waitMs > budget) return res;
    budget -= waitMs;
    opts.onRetry?.({ attempt: attempt + 1, status: res.status, waitMs });
    try {
      await res.body?.cancel();
    } catch {
      /* ignore */
    }
    await sleep(waitMs);
  }
}
