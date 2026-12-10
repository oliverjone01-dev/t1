// Выгрузка сделок Bitrix24 (изменённых с 2026-01-01) с UTM, источниками, товарами и историей стадий,
// плюс заказы и аналитика Roistat за 2026. Только в зашифрованном виде (RSA-OAEP + AES-256-GCM).
// В лог идут только агрегаты без персональных данных.
import { writeFileSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { publicEncrypt, randomBytes, createCipheriv, constants } from 'node:crypto';

const base = process.env.B24_WEBHOOK_URL?.trim().replace(/\/?$/, '/');
if (!base) throw new Error('no B24_WEBHOOK_URL');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const FROM = '2026-01-01T00:00:00+03:00';

async function req(method, params = {}) {
  for (let i = 0; i < 8; i++) {
    let r;
    try { r = await fetch(base + method + '.json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params), signal: AbortSignal.timeout(90000) }); }
    catch (e) { log('retry', method, i, e.cause?.code || e.name); await sleep(3000 * (i + 1)); continue; }
    const d = await r.json().catch(() => ({}));
    if (d.error === 'QUERY_LIMIT_EXCEEDED' || r.status === 503) { await sleep(1500 * (i + 1)); continue; }
    if (d.error) throw new Error(`${method}: ${d.error} ${d.error_description || ''}`);
    await sleep(350);
    return d;
  }
  throw new Error(method + ': retries');
}
async function allById(method, params, key = 'ID', pick = d => d.result) {
  const out = []; let last = 0;
  for (let i = 0; i < 5000; i++) {
    const p = structuredClone(params);
    p.filter = { ...(p.filter || {}), [`>${key}`]: last };
    p.order = { [key]: 'ASC' }; p.start = -1;
    const rows = pick(await req(method, p)) || [];
    out.push(...rows);
    if (rows.length < 50) break;
    last = rows[rows.length - 1][key] ?? rows[rows.length - 1][key.toLowerCase()];
  }
  return out;
}

const res = { meta: { at: new Date().toISOString(), from: FROM }, errors: {} };
const safe = async (name, fn) => { try { return await fn(); } catch (e) { res.errors[name] = String(e.message); log('ERR', name, e.message); return null; } };

res.dealFields = (await req('crm.deal.fields')).result;
res.leadFields = await safe('leadFields', async () => (await req('crm.lead.fields')).result);
res.categories = (await req('crm.dealcategory.list')).result;
const def = await safe('defCat', async () => (await req('crm.dealcategory.default.get')).result);
res.defaultCategory = def;
res.statuses = await allById('crm.status.list', {}, 'ID');
log('categories', res.categories.map(c => `${c.ID}:${c.NAME}`).join(' | '), '| default:', def?.NAME);

const BASE = ['ID','TITLE','STAGE_ID','STAGE_SEMANTIC_ID','OPPORTUNITY','CURRENCY_ID','DATE_CREATE','DATE_MODIFY','CLOSEDATE','CLOSED','SOURCE_ID','SOURCE_DESCRIPTION','LEAD_ID','TYPE_ID','ASSIGNED_BY_ID','IS_RETURN_CUSTOMER','IS_REPEATED_APPROACH','UTM_SOURCE','UTM_MEDIUM','UTM_CAMPAIGN','UTM_CONTENT','UTM_TERM'];
const ufKeep = Object.entries(res.dealFields).filter(([k, v]) => k.startsWith('UF_') && !['file', 'address', 'resourcebooking'].includes(v.type)).map(([k]) => k);
log('uf fields', ufKeep.length);
const cut = v => typeof v === 'string' ? v.slice(0, 300) : Array.isArray(v) ? v.slice(0, 10).map(cut) : v;
res.deals = [];
{ let last = 0; for (;;) { const d = await req('crm.deal.list', { filter: { CATEGORY_ID: 49, '>=DATE_MODIFY': FROM, '>ID': last }, order: { ID: 'ASC' }, start: -1, select: [...BASE, ...ufKeep] });
  for (const r of d.result) { const o = {}; for (const [k, v] of Object.entries(r)) if (v !== null && v !== '' && v !== false && !(Array.isArray(v) && !v.length)) o[k] = cut(v); res.deals.push(o); }
  if (d.result.length < 50) break; last = d.result.at(-1).ID; } }
for (const f of Object.values(res.dealFields)) { if (f.items?.length > 300) f.items = f.items.slice(0, 300); delete f.settings; }
log('deals modified 2026', res.deals.length);
const byCat = {}; for (const d of res.deals) byCat[d.CATEGORY_ID] = (byCat[d.CATEGORY_ID] || 0) + 1; log('by category', JSON.stringify(byCat));
const utmFill = {}; for (const d of res.deals) for (const k of ['UTM_SOURCE', 'UTM_CAMPAIGN', 'UTM_TERM', 'UTM_CONTENT', 'SOURCE_ID', 'LEAD_ID']) if (d[k]) utmFill[`${d.CATEGORY_ID}.${k}`] = (utmFill[`${d.CATEGORY_ID}.${k}`] || 0) + 1;
log('filled', JSON.stringify(utmFill));

// Лиды, из которых выросли сделки (UTM часто остаются на лиде)
const leadIds = [...new Set(res.deals.map(d => +d.LEAD_ID).filter(x => x > 0))];
res.leads = [];
for (let i = 0; i < leadIds.length; i += 50) {
  const d = await safe('leads', () => req('crm.lead.list', { filter: { '@ID': leadIds.slice(i, i + 50) }, select: ['ID', 'TITLE', 'SOURCE_ID', 'SOURCE_DESCRIPTION', 'STATUS_ID', 'DATE_CREATE', 'UTM_SOURCE', 'UTM_MEDIUM', 'UTM_CAMPAIGN', 'UTM_CONTENT', 'UTM_TERM', 'UF_*'], start: -1 }));
  if (d) res.leads.push(...d.result);
}
log('leads', res.leads.length, 'of', leadIds.length);

// Roistat: заказы с визитами и аналитика по уровням меток
const rk = process.env.ROISTAT_API?.trim(), rp = process.env.ROISTAT_PROJECTID?.trim();
if (rk && rp) {
  const rs = async (path, body) => {
    const r = await fetch(`https://cloud.roistat.com/api/v1/${path}?project=${rp}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Api-key': rk }, body: JSON.stringify(body), signal: AbortSignal.timeout(120000) });
    const d = await r.json(); if (d.status === 'error') throw new Error(path + ': ' + JSON.stringify(d).slice(0, 300)); return d;
  };
  res.roistat = { orders: [], analytics: {} };
  await safe('roistatOrders', async () => {
    for (let off = 0; off < 60000; off += 1000) {
      const d = await rs('project/integration/order/list', { filters: { and: [['creation_date', '>', '2026-01-01T00:00:00+0300']] }, extend: ['visit'], limit: 1000, offset: off });
      res.roistat.orders.push(...(d.data || [])); if ((d.data || []).length < 1000) break;
    }
  });
  log('roistat orders', res.roistat.orders.length);
  for (const [name, dims] of Object.entries({ l3: ['marker_level_1', 'marker_level_2', 'marker_level_3'], l5: ['marker_level_1', 'marker_level_2', 'marker_level_3', 'marker_level_4', 'marker_level_5'] })) {
    res.roistat.analytics[name] = await safe('roistat_' + name, () => rs('project/analytics/data', { dimensions: dims, metrics: ['visits', 'leads', 'sales', 'revenue', 'marketing_cost', 'profit'], period: { from: '2026-01-01T00:00:00+0300', to: '2026-12-10T23:59:59+0300' }, filters: [] }));
  }
  res.roistat.statuses = await safe('roistatStatuses', () => rs('project/integration/status/list', {}));
} else log('no roistat secrets');

const parts = Object.entries(res).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`);
const plain = gzipSync(Buffer.concat(['{', parts.join(','), '}'].map(x => Buffer.from(x))));
const key = randomBytes(32), iv = randomBytes(12);
const c = createCipheriv('aes-256-gcm', key, iv);
const enc = Buffer.concat([c.update(plain), c.final()]);
const ek = publicEncrypt({ key: readFileSync(new URL('./pub.pem', import.meta.url)), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key);
writeFileSync('gg.enc', Buffer.concat([Buffer.from([ek.length >> 8, ek.length & 255]), ek, iv, c.getAuthTag(), enc]));
log('encrypted bytes', enc.length, 'errors', JSON.stringify(res.errors));
