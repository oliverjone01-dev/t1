// Сбор рекламных данных для ROMI GENGLASS: Директ, Метрика, Вебмастер, Roistat, апрель-декабрь 2026.
// Результат только в зашифрованном виде (RSA-OAEP + AES-256-GCM), в лог идут только статусы и счётчики.
import { writeFileSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { publicEncrypt, randomBytes, createCipheriv, constants } from 'node:crypto';

const E = process.env;
const DT = E.YANDEX_DIRECT_TOKEN, DL = E.YANDEX_DIRECT_LOGIN;
const MT = E.YANDEX_METRIKA_TOKEN, CNT = E.YANDEX_METRIKA_COUNTER || '104369223';
const D1 = '2026-04-01', D2 = '2026-12-10';
const MONTHS = [['2026-04', '04-01', '04-30'], ['2026-05', '05-01', '05-31'], ['2026-06', '06-01', '06-30'], ['2026-07', '07-01', '07-31'], ['2026-08', '08-01', '08-31'], ['2026-09', '09-01', '09-30'], ['2026-10', '10-01', '10-31'], ['2026-11', '11-01', '11-30'], ['2026-12', '12-01', '12-10']].map(([m, a, b]) => [m, '2026-' + a, '2026-' + b]);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const res = { generated_at: new Date().toISOString(), errors: {} };
async function safe(name, fn) { try { const v = await fn(); log('ok', name); return v; } catch (e) { res.errors[name] = String(e.message).slice(0, 300); log('ERR', name, String(e.message).slice(0, 200)); return null; } }

// ---------- Директ ----------
async function directReport(body) {
  for (let i = 0; i < 40; i++) {
    const r = await fetch('https://api.direct.yandex.com/json/v5/reports', {
      method: 'POST', body: JSON.stringify({ params: body }),
      headers: { Authorization: `Bearer ${DT}`, ...(DL ? { 'Client-Login': DL } : {}), 'Accept-Language': 'ru', processingMode: 'auto', returnMoneyInMicros: 'false', skipReportHeader: 'true', skipReportSummary: 'true' }
    });
    if (r.status === 200) return r.text();
    if (r.status === 201 || r.status === 202) { await sleep(Number(r.headers.get('retryIn') || 10) * 1000); continue; }
    throw new Error('direct ' + r.status + ' ' + (await r.text()).slice(0, 200));
  }
  throw new Error('direct timeout');
}
const tsv = t => { const [h, ...rows] = t.trim().split('\n'); const k = h.split('\t'); return rows.map(l => Object.fromEntries(l.split('\t').map((v, i) => [k[i], v]))); };
if (DT) {
  const sel = { DateFrom: D1, DateTo: D2 };
  res.direct_campaigns = await safe('direct_campaigns', async () => tsv(await directReport({
    SelectionCriteria: sel, FieldNames: ['Month', 'CampaignId', 'CampaignName', 'AdNetworkType', 'Impressions', 'Clicks', 'Cost', 'Conversions'],
    ReportName: 'romi-camp-' + Date.now(), ReportType: 'CAMPAIGN_PERFORMANCE_REPORT', DateRangeType: 'CUSTOM_DATE', Format: 'TSV', IncludeVAT: 'YES', IncludeDiscount: 'NO' })));
  res.direct_criteria = await safe('direct_criteria', async () => tsv(await directReport({
    SelectionCriteria: sel, FieldNames: ['Month', 'CampaignName', 'Criterion', 'CriterionType', 'Impressions', 'Clicks', 'Cost', 'Conversions'],
    ReportName: 'romi-crit-' + Date.now(), ReportType: 'CRITERIA_PERFORMANCE_REPORT', DateRangeType: 'CUSTOM_DATE', Format: 'TSV', IncludeVAT: 'YES', IncludeDiscount: 'NO' })));
  res.direct_ads = await safe('direct_ads', async () => tsv(await directReport({
    SelectionCriteria: sel, FieldNames: ['CampaignName', 'AdId', 'AdGroupName', 'Impressions', 'Clicks', 'Cost', 'Conversions'],
    ReportName: 'romi-ad-' + Date.now(), ReportType: 'AD_PERFORMANCE_REPORT', DateRangeType: 'CUSTOM_DATE', Format: 'TSV', IncludeVAT: 'YES', IncludeDiscount: 'NO' })));
} else log('no direct token');

// ---------- Метрика ----------
async function ym(params) {
  const qs = new URLSearchParams({ ids: CNT, accuracy: 'full', limit: '1000', ...params });
  for (let i = 0; i < 5; i++) {
    const r = await fetch('https://api-metrika.yandex.net/stat/v1/data?' + qs, { headers: { Authorization: `OAuth ${MT}` } });
    if (r.status === 429 || r.status >= 500) { await sleep(3000 * (i + 1)); continue; }
    const d = await r.json();
    if (!r.ok) throw new Error('ym ' + r.status + ' ' + JSON.stringify(d).slice(0, 200));
    return d.data.map(x => ({ d: x.dimensions.map(z => z.name), m: x.metrics }));
  }
  throw new Error('ym retries');
}
if (MT) {
  const goals = await safe('ym_goals', async () => {
    const r = await fetch(`https://api-metrika.yandex.net/management/v1/counter/${CNT}/goals`, { headers: { Authorization: `OAuth ${MT}` } });
    const d = await r.json(); if (!r.ok) throw new Error(JSON.stringify(d).slice(0, 200));
    return d.goals.map(g => ({ id: g.id, name: g.name, type: g.type }));
  });
  res.ym_goals = goals;
  const key = [487033158, 477925360];
  for (const g of goals || []) if (key.length < 9 && /crm|лид|заявк|звон|calltouch|форм|whats|телег|max|квиз|расч/i.test(g.name) && !key.includes(g.id)) key.push(g.id);
  res.ym_goal_ids = key;
  const met = ['ym:s:visits', 'ym:s:users', 'ym:s:bounceRate', ...key.map(id => `ym:s:goal${id}reaches`)].join(',');
  res.ym = {};
  for (const [m, a, b] of MONTHS) {
    res.ym[m] = {};
    for (const [nm, dims] of Object.entries({ src: 'ym:s:lastsignTrafficSource', eng: 'ym:s:lastsignTrafficSource,ym:s:lastsignSourceEngine', utm: 'ym:s:lastsignUTMSource,ym:s:lastsignUTMMedium', camp: 'ym:s:lastsignUTMSource,ym:s:lastsignUTMCampaign', land: 'ym:s:startURLPath', dev: 'ym:s:deviceCategory' }))
      res.ym[m][nm] = await safe(`ym_${m}_${nm}`, () => ym({ date1: a, date2: b, dimensions: dims, metrics: met, sort: '-ym:s:visits' }));
  }
} else log('no metrika token');

// ---------- Вебмастер ----------
const WTOK = [['oauth', E.YANDEX_OAUTH_TOKEN], ['ym', MT]].filter(x => x[1]);
async function wm(tok, path) {
  const r = await fetch('https://api.webmaster.yandex.net/v4' + path, { headers: { Authorization: `OAuth ${tok}` } });
  const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error('wm ' + r.status + ' ' + JSON.stringify(d).slice(0, 150)); return d;
}
for (const [nm, tok] of WTOK) {
  const out = await safe('wm_' + nm, async () => {
    const u = await wm(tok, '/user'); const hosts = (await wm(tok, `/user/${u.user_id}/hosts`)).hosts || [];
    const o = { hosts: hosts.map(h => ({ id: h.host_id, url: h.unicode_host_url, verified: h.verified })), data: {} };
    for (const h of hosts.filter(h => /genglass|glass-memory|valonti|gentero|metal/i.test(h.unicode_host_url || ''))) {
      const base = `/user/${u.user_id}/hosts/${encodeURIComponent(h.host_id)}`;
      const d = {};
      d.summary = await wm(tok, base + '/summary').catch(e => ({ err: e.message }));
      d.history = await wm(tok, `${base}/search-queries/all/history?query_indicator=TOTAL_SHOWS&query_indicator=TOTAL_CLICKS&query_indicator=AVG_SHOW_POSITION&date_from=${D1}T00:00:00Z&date_to=${D2}T00:00:00Z`).catch(e => ({ err: e.message }));
      d.popular_clicks = await wm(tok, `${base}/search-queries/popular?order_by=TOTAL_CLICKS&query_indicator=TOTAL_SHOWS&query_indicator=TOTAL_CLICKS&query_indicator=AVG_SHOW_POSITION&limit=500`).catch(e => ({ err: e.message }));
      d.sqi = await wm(tok, `${base}/sqi-history?date_from=${D1}T00:00:00Z&date_to=${D2}T00:00:00Z`).catch(e => ({ err: e.message }));
      o.data[h.unicode_host_url] = d;
    }
    return o;
  });
  if (out) { res.webmaster = out; break; }
}

// ---------- Roistat ----------
if (E.ROISTAT_API && E.ROISTAT_PROJECTID) {
  const rs = async (path, body) => {
    const r = await fetch(`https://cloud.roistat.com/api/v1/${path}?project=${E.ROISTAT_PROJECTID}`, { method: 'POST', headers: { 'Api-key': E.ROISTAT_API, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json(); if (d.status === 'error' || !r.ok) throw new Error(JSON.stringify(d).slice(0, 200)); return d;
  };
  res.roistat = {};
  for (const [m, a, b] of MONTHS)
    res.roistat[m] = await safe('roistat_' + m, () => rs('project/analytics/data', { dimensions: ['marker_level_1', 'marker_level_2'], metrics: ['visits', 'leads', 'sales', 'revenue', 'marketing_cost', 'profit'], period: { from: a + 'T00:00:00+0300', to: b + 'T23:59:59+0300' }, filters: [] }));
} else log('no roistat');

const plain = gzipSync(Buffer.from(JSON.stringify(res)));
const k = randomBytes(32), iv = randomBytes(12);
const c = createCipheriv('aes-256-gcm', k, iv);
const enc = Buffer.concat([c.update(plain), c.final()]);
const ek = publicEncrypt({ key: readFileSync(new URL('./pub.pem', import.meta.url)), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, k);
writeFileSync('romi.enc', Buffer.concat([Buffer.from([ek.length >> 8, ek.length & 255]), ek, iv, c.getAuthTag(), enc]));
log('encrypted bytes', enc.length, 'errors', Object.keys(res.errors).length, JSON.stringify(Object.keys(res.errors)));
