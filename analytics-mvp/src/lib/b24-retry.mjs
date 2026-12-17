// Bitrix read requests: bounded retries, shared pacing and safe diagnostics.
// No credentials or environment files are read by this module.
const transientStatus = status => [408, 425, 429, 500, 502, 503, 504].includes(status);
const safeCode = (value, fallback) => typeof value === 'string' && /^[A-Z0-9_]{1,160}$/i.test(value) ? value : fallback;

export class BitrixRequestError extends Error {
  constructor(method, code, status, attempt, maxAttempts, retryable, operation = false) {
    super(`${method}: ${code} (HTTP ${status || 'network'}; attempt ${attempt}/${maxAttempts})`);
    this.name = 'BitrixRequestError';
    Object.assign(this, { method, code, status, attempt, retryable, operation });
  }
}

export function retryAfterMs(value, now) {
  if (!value) return 0;
  if (/^\d+(?:\.\d+)?$/.test(value.trim())) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : 0;
}

export function createBitrixRequester({
  baseUrl,
  fetchImpl = globalThis.fetch,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  now = () => Date.now(),
  random = () => Math.random(),
  minIntervalMs = 600,
  maxAttempts = 8,
  maxWaitMs = 600000,
  onRetry = event => console.warn(`[Bitrix retry] ${event.method}: ${event.code}; HTTP ${event.status || 'network'}; attempt ${event.attempt}/${event.maxAttempts}; wait ${Math.ceil(event.delayMs / 1000)}s`),
}) {
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || !Number.isFinite(minIntervalMs) || minIntervalMs < 0) throw new Error('Invalid Bitrix retry configuration');
  const base = baseUrl.replace(/\/+$/, '');
  let nextStart = 0, rateBlockedUntil = 0;
  const methodBlockedUntil = new Map();
  async function gate(method) {
    for (;;) {
      const delay = Math.max(nextStart, rateBlockedUntil, methodBlockedUntil.get(method) || 0) - now();
      if (delay > 0) { await sleep(delay); continue; }
      // No await between checking and reserving a request slot.
      nextStart = now() + minIntervalMs;
      return;
    }
  }
  return async function request(method, params = {}) {
    if (!/^[a-z0-9_.]+$/i.test(method)) throw new Error('Invalid Bitrix method name');
    const body = JSON.stringify(params);
    let lastError = new BitrixRequestError(method, 'NO_RESPONSE', 0, 0, maxAttempts, true);
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      await gate(method);
      let response;
      try {
        response = await fetchImpl(`${base}/${method}.json`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
          signal: AbortSignal.timeout(30000),
        });
        let payload;
        try { payload = await response.json(); }
        catch {
          throw new BitrixRequestError(method, 'INVALID_JSON', response.status, attempt, maxAttempts, response.ok || transientStatus(response.status));
        }
        if (payload?.error) {
          const code = safeCode(payload.error, 'BITRIX_ERROR');
          const operation = code === 'OPERATION_TIME_LIMIT' || /RATELIMITEXCEPTION$/i.test(code);
          const limited = /QUERY_LIMIT|QUERYTIMELIMITEXCEPTION/i.test(code);
          const permanent = /^(NO_AUTH_FOUND|INVALID_CREDENTIALS|ACCESS_DENIED|insufficient_scope|ERROR_METHOD_NOT_FOUND)$/i.test(code);
          throw new BitrixRequestError(method, code, response.status, attempt, maxAttempts,
            !permanent && (operation || limited || transientStatus(response.status)), operation);
        }
        if (!response.ok) throw new BitrixRequestError(method, `HTTP_${response.status}`, response.status, attempt, maxAttempts, transientStatus(response.status));
        if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !Object.hasOwn(payload, 'result')) {
          throw new BitrixRequestError(method, 'INVALID_RESPONSE', response.status, attempt, maxAttempts, true);
        }
        return payload;
      } catch (error) {
        // Never log a webhook URL, request parameters, error_description, or
        // a raw network exception (which may contain the authenticated URL).
        const code = error?.name === 'TimeoutError' ? 'TIMEOUT' : safeCode(error?.cause?.code || error?.code || error?.name, 'NETWORK_ERROR');
        lastError = error instanceof BitrixRequestError ? error
          : new BitrixRequestError(method, code, response?.status || 0, attempt, maxAttempts, true);
        if (!lastError.retryable || attempt === maxAttempts) throw lastError;
        const backoff = Math.min(30000, 1200 * 2 ** (attempt - 1)) + Math.floor(random() * 250);
        const hinted = retryAfterMs(response?.headers?.get('retry-after'), now());
        const delay = Math.max(backoff, hinted, lastError.operation ? 300000 : 0);
        if (!Number.isFinite(delay) || delay > maxWaitMs) {
          lastError.message += '; required retry wait exceeds the safety budget';
          throw lastError;
        }
        const until = now() + delay;
        if (lastError.operation) methodBlockedUntil.set(method, Math.max(until, methodBlockedUntil.get(method) || 0));
        else rateBlockedUntil = Math.max(rateBlockedUntil, until);
        onRetry({ method, code: lastError.code, status: lastError.status, attempt, maxAttempts, delayMs: delay });
      }
    }
    throw lastError;
  };
}
