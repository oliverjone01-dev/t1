// Атрибуция GENGLASS: CRM-цели Метрики по разным моделям и ассоциированные конверсии рекламы, июнь-ноябрь 2026.
// Результат только в зашифрованном виде (RSA-OAEP + AES-256-GCM), в лог идут только статусы.
import { writeFileSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { publicEncrypt, randomBytes, createCipheriv, constants } from 'node:crypto';

const E = process.env;
const MT = E.YANDEX_METRIKA_TOKEN, CNT = E.YANDEX_METRIKA_COUNTER || '104369223';
const D1 = '2026-06-01', D2 = '2026-11-30';
const GOALS = { leads: 487033158, qual: 487033859, prepay: 487043597, shipped: 487042750 };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const res = { generated_at: new Date().toISOString(), period: [D1, D2], goals: GOALS, errors: {} };
async function safe(name, fn) { try { const v = await fn(); log('ok', name); return v; } catch (e) { res.errors[name] = String(e.message).slice(0, 400); log('ERR', name, String(e.message).slice(0, 200)); return null; } }
async function ym(params) {
  const qs = new URLSearchParams({ ids: CNT, accuracy: 'full', limit: '500', date1: D1, date2: D2, ...params });
  for (let i = 0; i < 5; i++) {
    const r = await fetch('https://api-metrika.yandex.net/stat/v1/data?' + qs, { headers: { Authorization: `OAuth ${MT}` } });
    if (r.status === 429 || r.status >= 500) { await sleep(3000 * (i + 1)); continue; }
    const d = await r.json();
    if (!r.ok) throw new Error('ym ' + r.status + ' ' + JSON.stringify(d).slice(0, 300));
    return { totals: d.totals, rows: d.data.map(x => ({ d: x.dimensions.map(z => z.name), m: x.metrics })) };
  }
  throw new Error('ym retries');
}
const G = Object.values(GOALS);
const met = ['ym:s:visits', 'ym:s:users', ...G.map(id => `ym:s:goal${id}reaches`), ...G.map(id => `ym:s:goal${id}users`)].join(',');

// 1. Модели атрибуции: источник и UTM
for (const model of ['first', 'last', 'lastsign', 'automatic'])
  for (const [nm, dim] of Object.entries({ src: 'TrafficSource', utm: 'UTMSource' }))
    res[`${model}_${nm}`] = await safe(`${model}_${nm}`, () => ym({ dimensions: `ym:s:${model}${dim}`, metrics: met, sort: '-ym:s:visits' }));
res.cross = await safe('cross', () => ym({ dimensions: 'ym:s:cross_device_lastsignTrafficSource', metrics: met, sort: '-ym:s:visits' }));

// 2. Ассоциированные: пользователи, у которых был хоть один визит с рекламы / ABDM / Директа, разрез по lastsign-источнику
const SEG = {
  any_ad: "ym:s:lastTrafficSource=='ad'",
  abdm: "ym:s:lastUTMSource=@'abdm'",
  direct: "ym:s:lastUTMSource=='yandex'",
};
for (const [nm, cond] of Object.entries(SEG)) {
  for (const [tag, filt] of Object.entries({ ex1: `EXISTS ym:s:specialUser WITH (${cond})`, ex2: `EXISTS(${cond})` })) {
    const v = await safe(`assist_${nm}_${tag}`, () => ym({ dimensions: 'ym:s:lastsignTrafficSource', metrics: met, filters: filt }));
    if (v) { res[`assist_${nm}`] = { syntax: tag, ...v }; break; }
  }
}
// 3. Ценность целей (если в цель передаётся сумма)
res.revenue = await safe('revenue', () => ym({ dimensions: 'ym:s:lastsignTrafficSource', metrics: G.map(id => `ym:s:goal${id}revenue`).join(',') }));
// 4. Путь: число визитов до цели и дни до цели у пользователей с предоплатой
res.path = await safe('path', () => ym({ dimensions: 'ym:s:firstTrafficSource,ym:s:lastsignTrafficSource', metrics: `ym:s:users,ym:s:goal${GOALS.prepay}users,ym:s:goal${GOALS.qual}users`, sort: '-ym:s:users' }));

const plain = gzipSync(Buffer.from(JSON.stringify(res)));
const k = randomBytes(32), iv = randomBytes(12);
const c = createCipheriv('aes-256-gcm', k, iv);
const enc = Buffer.concat([c.update(plain), c.final()]);
const ek = publicEncrypt({ key: readFileSync(new URL('./pub.pem', import.meta.url)), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, k);
writeFileSync('romi.enc', Buffer.concat([Buffer.from([ek.length >> 8, ek.length & 255]), ek, iv, c.getAuthTag(), enc]));
log('encrypted bytes', enc.length, 'errors', JSON.stringify(Object.keys(res.errors)));
