// Выгрузка воронки сделок C21 и смарт-процесса «GM Работа» из Bitrix24 ГМ.
// Результат только в зашифрованном виде (RSA-OAEP + AES-256-GCM), ключ расшифровки хранится локально.
import { writeFileSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { publicEncrypt, randomBytes, createCipheriv, constants } from 'node:crypto';

const base = process.env.B24_WEBHOOK_URL?.trim().replace(/\/?$/, '/');
if (!base) throw new Error('no B24_WEBHOOK_URL');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(...a);

async function req(method, params = {}) {
  for (let i = 0; i < 8; i++) {
    let r;
    try { r = await fetch(base + method + '.json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params), signal: AbortSignal.timeout(60000) }); }
    catch (e) { console.log('retry', method, i, e.cause?.code || e.name); await sleep(3000 * (i + 1)); continue; }
    const d = await r.json().catch(() => ({}));
    if (d.error === 'QUERY_LIMIT_EXCEEDED' || r.status === 503) { await sleep(1500 * (i + 1)); continue; }
    if (d.error) throw new Error(`${method}: ${d.error}`);
    await sleep(350);
    return d;
  }
  throw new Error(method + ': retries');
}
// Быстрая пагинация по ID (без подсчёта total)
async function allById(method, params, key = 'ID', pick = d => d.result) {
  const out = []; let last = 0;
  for (let i = 0; i < 2000; i++) {
    const p = structuredClone(params);
    p.filter = { ...(p.filter || {}), [`>${key}`]: last };
    p.order = { [key]: 'ASC' }; p.start = -1;
    const d = await req(method, p);
    const rows = pick(d) || [];
    out.push(...rows);
    if (rows.length < 50) break;
    last = rows[rows.length - 1][key] ?? rows[rows.length - 1][key.toLowerCase()];
  }
  return out;
}

const res = { meta: { at: new Date().toISOString() } };
res.dealFields = (await req('crm.deal.fields')).result;
res.dealStages21 = (await req('crm.status.list', { filter: { ENTITY_ID: 'DEAL_STAGE_21' } })).result;
res.dealCategories = (await req('crm.dealcategory.list')).result;
res.deals = await allById('crm.deal.list', { filter: { CATEGORY_ID: 21 }, select: ['*', 'UF_*'] });
log('deals C21', res.deals.length);
res.dealHistory = await allById('crm.stagehistory.list', { entityTypeId: 2, filter: { CATEGORY_ID: 21 }, select: ['ID', 'TYPE_ID', 'OWNER_ID', 'CREATED_TIME', 'STAGE_ID', 'STAGE_SEMANTIC_ID'] }, 'ID', d => d.result?.items);
log('deal history', res.dealHistory.length);

const types = (await req('crm.type.list')).result.types;
res.types = types.map(t => ({ entityTypeId: t.entityTypeId, title: t.title }));
const gm = types.filter(t => /работа|дилер|b2b/i.test(t.title));
res.smart = {};
for (const t of gm) {
  const id = t.entityTypeId;
  const s = {};
  s.categories = (await req('crm.category.list', { entityTypeId: id })).result.categories;
  s.stages = [];
  for (const c of s.categories) s.stages.push(...(await req('crm.status.list', { filter: { ENTITY_ID: `DYNAMIC_${id}_STAGE_${c.id}` } })).result);
  s.items = await allById('crm.item.list', { entityTypeId: id, select: ['id', 'title', 'stageId', 'categoryId', 'companyId', 'contactId', 'createdTime', 'updatedTime', 'movedTime', 'assignedById', 'opportunity', 'sourceId', 'ufCrm*'] }, 'id', d => d.result?.items);
  try { s.history = await allById('crm.stagehistory.list', { entityTypeId: id, select: ['ID', 'TYPE_ID', 'OWNER_ID', 'CREATED_TIME', 'STAGE_ID', 'STAGE_SEMANTIC_ID', 'CATEGORY_ID'] }, 'ID', d => d.result?.items); } catch (e) { s.historyError = String(e.message); }
  res.smart[id] = s;
  log('smart', id, 'items', s.items.length, 'history', s.history?.length ?? s.historyError);
}

const compIds = [...new Set([...res.deals.map(d => +d.COMPANY_ID), ...Object.values(res.smart).flatMap(s => s.items.map(i => +i.companyId))].filter(x => x > 0))];
res.companies = [];
for (let i = 0; i < compIds.length; i += 50) {
  const d = await req('crm.company.list', { filter: { '@ID': compIds.slice(i, i + 50) }, select: ['ID', 'TITLE', 'COMPANY_TYPE', 'DATE_CREATE', 'ADDRESS_CITY', 'UF_*'], start: -1 });
  res.companies.push(...d.result);
}
log('companies', res.companies.length);

// Контакты дилерских сделок и все компании с телефонами/почтой для сопоставления
const ctIds = [...new Set(res.deals.map(d => +d.CONTACT_ID).filter(x => x > 0))];
res.contacts = [];
for (let i = 0; i < ctIds.length; i += 50) {
  const d = await req('crm.contact.list', { filter: { '@ID': ctIds.slice(i, i + 50) }, select: ['ID', 'NAME', 'LAST_NAME', 'SECOND_NAME', 'COMPANY_ID', 'POST', 'PHONE', 'EMAIL', 'ADDRESS_CITY', 'DATE_CREATE', 'COMMENTS'], start: -1 });
  res.contacts.push(...d.result);
}
res.contactCompanies = {};
for (const id of ctIds) { try { res.contactCompanies[id] = (await req('crm.contact.company.items.get', { id })).result; } catch (e) {} }
log('contacts', res.contacts.length);
res.allCompanies = await allById('crm.company.list', { select: ['ID', 'TITLE', 'PHONE', 'EMAIL', 'ADDRESS_CITY', 'COMPANY_TYPE', 'DATE_CREATE'] });
log('all companies', res.allCompanies.length);

const plain = gzipSync(Buffer.from(JSON.stringify(res)));
const key = randomBytes(32), iv = randomBytes(12);
const c = createCipheriv('aes-256-gcm', key, iv);
const enc = Buffer.concat([c.update(plain), c.final()]);
const ek = publicEncrypt({ key: readFileSync(new URL('./pub.pem', import.meta.url)), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, key);
writeFileSync('c21.enc', Buffer.concat([Buffer.from([ek.length >> 8, ek.length & 255]), ek, iv, c.getAuthTag(), enc]));
log('encrypted bytes', enc.length);
