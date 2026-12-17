import test from 'node:test';
import assert from 'node:assert/strict';
import { createBitrixRequester, BitrixRequestError, retryAfterMs } from './b24-retry.mjs';

const reply = (status, data, retryAfter) => ({ status, ok: status >= 200 && status < 300,
  headers: { get: name => name === 'retry-after' ? retryAfter : null },
  json: async () => { if (data instanceof Error) throw data; return data; },
});
function fixture(sequence, options = {}) {
  let clock = 0;
  const requests = [], waits = [], retries = [];
  const timers = [];let scheduled = false;
  function tick() {
    if (scheduled || !timers.length) return;
    scheduled = true;
    setImmediate(() => {
      scheduled = false;clock = Math.min(...timers.map(t => t.at));
      const due = timers.filter(t => t.at <= clock);
      for (const t of due) { timers.splice(timers.indexOf(t), 1);t.resolve(); }
      tick();
    });
  }
  const request = createBitrixRequester({ baseUrl: 'https://example.invalid/rest/private-key',
    now: () => clock, sleep: ms => { waits.push(ms);return new Promise(resolve => { timers.push({ at: clock + ms, resolve });tick(); }); }, random: () => 0,
    fetchImpl: async (url, init) => {
      requests.push({ url, init, at: clock });
      const value = sequence.shift();
      if (typeof value === 'function') return value();
      if (!value) throw new Error('Unexpected mocked call');
      return value;
    }, onRetry: value => retries.push(value), ...options });
  return { request, requests, waits, retries };
}
const limited = () => reply(503, { error: 'QUERY_LIMIT_EXCEEDED', error_description: 'private customer data' });
const success = () => reply(200, { result: [{ ID: '42' }], total: 1 });

test('six rate limits no longer reject with undefined; seventh request succeeds', async () => {
  const f = fixture([...Array.from({ length: 6 }, limited), success()]);
  assert.deepEqual(await f.request('crm.activity.list', { filter: { OWNER_TYPE_ID: 2 } }), { result: [{ ID: '42' }], total: 1 });
  assert.equal(f.requests.length, 7);
  assert.deepEqual(f.retries.map(r => r.delayMs), [1200, 2400, 4800, 9600, 19200, 30000]);
  assert.ok(f.requests.every(r => r.init.body === f.requests[0].init.body));
});
test('exhaustion throws a meaningful method/code/attempt error and does not sleep after last attempt', async () => {
  const f = fixture(Array.from({ length: 3 }, limited), { maxAttempts: 3 });
  await assert.rejects(f.request('crm.activity.list'), e => e instanceof BitrixRequestError && /crm.activity.list: QUERY_LIMIT_EXCEEDED.*3\/3/.test(e.message));
  assert.equal(f.requests.length, 3);assert.equal(f.waits.length, 2);
});
test('method execution limit waits five minutes before retrying', async () => {
  const f = fixture([reply(429, { error: 'OPERATION_TIME_LIMIT' }), success()]);
  await f.request('crm.activity.list');assert.equal(f.requests[1].at, 300000);
});
test('Retry-After seconds is respected', async () => {
  const f = fixture([reply(503, { error: 'QUERY_LIMIT_EXCEEDED' }, '17'), success()]);
  await f.request('crm.deal.list');assert.equal(f.requests[1].at, 17000);
});
test('Retry-After HTTP dates and malformed values are handled', () => {
  assert.equal(retryAfterMs('Thu, 01 Jan 1970 00:00:20 GMT', 1000), 19000);
  assert.equal(retryAfterMs('invalid', 1000), 0);
});
test('permanent authentication failures are not retried', async () => {
  const f = fixture([reply(401, { error: 'INVALID_CREDENTIALS' })]);
  await assert.rejects(f.request('crm.deal.list'), /INVALID_CREDENTIALS/);
  assert.equal(f.requests.length, 1);assert.equal(f.waits.length, 0);
});
test('network exceptions never leak webhook or customer details', async () => {
  const e = new Error('https://example.invalid/rest/private-key customer@email.invalid');e.cause = { code: 'ECONNRESET' };
  const f = fixture([() => { throw e; }, () => { throw e; }], { maxAttempts: 2 });
  await assert.rejects(f.request('crm.deal.list'), error => /ECONNRESET/.test(error.message) && !/private-key|customer@/.test(error.message));
  assert.ok(!/private-key|customer@/.test(JSON.stringify(f.retries)));
});
test('temporary HTML error responses are retried instead of accepted as empty data', async () => {
  const f = fixture([reply(502, new SyntaxError('HTML error')), success()]);
  assert.deepEqual((await f.request('crm.deal.list')).result, [{ ID: '42' }]);
});
test('malformed success response fails instead of producing an empty snapshot', async () => {
  const f = fixture([reply(200, null), reply(200, {})], { maxAttempts: 2 });
  await assert.rejects(f.request('crm.deal.list'), /INVALID_RESPONSE/);
});
test('concurrent requests are paced across methods', async () => {
  const f = fixture([success(), success(), success()]);
  await Promise.all(['crm.deal.list', 'crm.lead.list', 'crm.activity.list'].map(m => f.request(m)));
  assert.deepEqual(f.requests.map(r => r.at), [0, 600, 1200]);
});
test('a shared rate cooldown also delays a different method', async () => {
  let release;
  const stopped = new Promise(resolve => { release = resolve; });
  const f = fixture([limited(), success(), success()], { onRetry: () => { release(); } });
  const first = f.request('crm.deal.list');await stopped;
  await Promise.all([first, f.request('crm.lead.list')]);
  assert.ok(f.requests.slice(1).every(r => r.at >= 1200));
});
test('invalid methods cannot be used to leak credentials into logs', async () => {
  const f = fixture([]);await assert.rejects(f.request('https://private/key'), /Invalid Bitrix method/);assert.equal(f.requests.length, 0);
});
test('unreasonably long Retry-After fails without retrying too early', async () => {
  const f = fixture([reply(503, { error: 'QUERY_LIMIT_EXCEEDED' }, '7200')]);
  await assert.rejects(f.request('crm.deal.list'), /safety budget/);assert.equal(f.requests.length, 1);
});
