// Реквизиты и сайты компаний-дилеров C21. Результат шифруется так же, как в export.mjs.
import { writeFileSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { publicEncrypt, randomBytes, createCipheriv, constants } from 'node:crypto';
const base = process.env.B24_WEBHOOK_URL.trim().replace(/\/?$/, '/');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function req(method, params = {}) {
  for (let i = 0; i < 8; i++) {
    let r; try { r = await fetch(base + method + '.json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params), signal: AbortSignal.timeout(60000) }); }
    catch (e) { await sleep(3000 * (i + 1)); continue; }
    const d = await r.json().catch(() => ({}));
    if (d.error === 'QUERY_LIMIT_EXCEEDED' || r.status === 503) { await sleep(1500 * (i + 1)); continue; }
    if (d.error) throw new Error(method + ': ' + d.error);
    await sleep(300); return d;
  }
  throw new Error(method + ': retries');
}
async function all(method, params) { const out = []; let last = 0; for (;;) { const d = await req(method, { ...params, filter: { ...params.filter, '>ID': last }, order: { ID: 'ASC' }, start: -1 }); out.push(...d.result); if (d.result.length < 50) return out; last = d.result.at(-1).ID; } }
const deals = await all('crm.deal.list', { filter: { CATEGORY_ID: 21 }, select: ['ID', 'COMPANY_ID', 'CONTACT_ID'] });
const ids = [...new Set(deals.map(d => +d.COMPANY_ID).filter(Boolean))];
const res = { requisites: [], companies: [], bank: [] };
for (let i = 0; i < ids.length; i += 50) {
  res.requisites.push(...(await req('crm.requisite.list', { filter: { ENTITY_TYPE_ID: 4, '@ENTITY_ID': ids.slice(i, i + 50) }, select: ['ID', 'ENTITY_ID', 'NAME', 'RQ_INN', 'RQ_OGRN', 'RQ_OGRNIP', 'RQ_KPP', 'RQ_COMPANY_NAME', 'RQ_COMPANY_FULL_NAME', 'RQ_LAST_NAME', 'RQ_FIRST_NAME', 'PRESET_ID'] })).result);
  res.companies.push(...(await req('crm.company.list', { filter: { '@ID': ids.slice(i, i + 50) }, select: ['ID', 'TITLE', 'WEB', 'INDUSTRY', 'COMMENTS', 'ADDRESS', 'ADDRESS_CITY', 'ADDRESS_REGION', 'REG_ADDRESS', 'EMPLOYEES', 'REVENUE'], start: -1 })).result);
}
// контактам без компании тоже бывают привязаны реквизиты ИП
const cts = [...new Set(deals.filter(d => !+d.COMPANY_ID).map(d => +d.CONTACT_ID).filter(Boolean))];
for (let i = 0; i < cts.length; i += 50) res.requisites.push(...(await req('crm.requisite.list', { filter: { ENTITY_TYPE_ID: 3, '@ENTITY_ID': cts.slice(i, i + 50) }, select: ['ID', 'ENTITY_TYPE_ID', 'ENTITY_ID', 'RQ_INN', 'RQ_OGRNIP', 'RQ_COMPANY_NAME', 'RQ_LAST_NAME'] })).result);
console.log('companies', res.companies.length, 'requisites', res.requisites.length);
const plain = gzipSync(Buffer.from(JSON.stringify(res)));
const key = randomBytes(32), iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key, iv);
const enc = Buffer.concat([c.update(plain), c.final()]);
const ek = publicEncrypt({ key: readFileSync(new URL('./pub.pem', import.meta.url)), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key);
writeFileSync('c21.enc', Buffer.concat([Buffer.from([ek.length >> 8, ek.length & 255]), ek, iv, c.getAuthTag(), enc]));
