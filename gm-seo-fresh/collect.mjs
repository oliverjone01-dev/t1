#!/usr/bin/env node
// Разовый свежий срез SEO-данных glass-memory.ru для аудита ТЗ переезда (09.12.2026).
// Источники: Метрика, Вебмастер, Директ, Keys.so. Только чтение. Результат шифруется
// в workflow открытым ключом (репозиторий публичный), в лог данные не печатаются.
import { writeFileSync, mkdirSync } from "node:fs";
const OUT = process.argv[2] || "out_raw";
mkdirSync(OUT, { recursive: true });
const E = process.env;
const COUNTER = "97699638";
const D2 = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const ago = (d) => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const status = {};
const save = (name, v) => writeFileSync(`${OUT}/${name}.json`, JSON.stringify(v));
async function get(url, headers, opts = {}) {
  for (let i = 0; i < 4; i++) {
    const res = await fetch(url, Object.assign({ headers }, opts));
    if (res.status === 429 || res.status >= 500) { await sleep(3000 * (i + 1)); continue; }
    const text = await res.text();
    if (!res.ok) { const e = new Error("HTTP " + res.status); e.code = res.status; e.body = text.slice(0, 300); throw e; }
    try { return JSON.parse(text); } catch { return text; }
  }
  const e = new Error("HTTP retry-exhausted"); e.code = 599; throw e;
}
// keys.so: 202 = отчёт готовится, ждём до ~6 минут; 5xx/429 фиксируем настоящим кодом
async function kget(url, headers, opts = {}) {
  let last = 0, body = "";
  for (let i = 0; i < 26; i++) {
    const res = await fetch(url, Object.assign({ headers }, opts)); last = res.status; body = await res.text();
    let j = null; try { j = JSON.parse(body); } catch {}
    if (res.ok && !(j && j.code === 202)) return j ?? body;
    if (res.ok || res.status === 429 || res.status >= 500) { await sleep(15000); continue; }
    break;
  }
  const e = new Error("HTTP " + last); e.code = last; e.body = body.slice(0, 300); throw e;
}
async function step(name, fn) {
  try { const v = await fn(); save(name, v); const n = Array.isArray(v) ? v.length : (v && (v.data || v.queries || v.samples || v.hosts || v.text_indicator_to_statistics || []).length) || 0; status[name] = { ok: true, rows: n }; return v; }
  catch (e) { status[name] = { ok: false, code: e.code || 0, msg: String(e.message).slice(0, 60) }; save(name + ".err", { code: e.code || 0, body: e.body || String(e.message).slice(0, 300) }); return null; }
}

/* ---------- Метрика ---------- */
async function metrika() {
  const toks = [["YM_TOKEN", E.YM_TOKEN], ["YANDEX_METRIKA_TOKEN", E.YANDEX_METRIKA_TOKEN], ["YANDEX_OAUTH_TOKEN", E.YANDEX_OAUTH_TOKEN]].filter((x) => x[1]);
  let tok = null;
  for (const [n, t] of toks) {
    try { await get(`https://api-metrika.yandex.net/management/v1/counter/${COUNTER}`, { Authorization: "OAuth " + t }); tok = t; status.metrika_token = { ok: true, which: n }; break; }
    catch (e) { status["metrika_token_" + n] = { ok: false, code: e.code || 0 }; }
  }
  if (!tok) return;
  const H = { Authorization: "OAuth " + tok };
  const ym = (p, bytime) => { const u = new URL("https://api-metrika.yandex.net/stat/v1/data" + (bytime ? "/bytime" : "")); for (const [k, v] of Object.entries(Object.assign({ ids: COUNTER, accuracy: "full" }, p))) u.searchParams.set(k, String(v)); return get(u, H); };
  const ORG = "ym:s:lastsignTrafficSource=='organic'";
  const Y1 = ago(365), Q1 = ago(90);
  await step("ym_counter", () => get(`https://api-metrika.yandex.net/management/v1/counter/${COUNTER}`, H));
  const goals = await step("ym_goals", () => get(`https://api-metrika.yandex.net/management/v1/counter/${COUNTER}/goals`, H));
  await step("ym_sources_monthly", () => ym({ date1: Y1, date2: D2, group: "month", metrics: "ym:s:visits,ym:s:users", dimensions: "ym:s:lastsignTrafficSource", limit: 50 }, true));
  await step("ym_engines_monthly", () => ym({ date1: Y1, date2: D2, group: "month", metrics: "ym:s:visits", dimensions: "ym:s:lastsignSearchEngineRoot", filters: ORG, limit: 20 }, true));
  await step("ym_organic_weekly", () => ym({ date1: ago(182), date2: D2, group: "week", metrics: "ym:s:visits", dimensions: "ym:s:lastsignSearchEngineRoot", filters: ORG, limit: 10 }, true));
  const M = "ym:s:visits,ym:s:users,ym:s:bounceRate,ym:s:pageDepth,ym:s:avgVisitDurationSeconds";
  await step("ym_landing_org_90d", () => ym({ date1: Q1, date2: D2, metrics: M, dimensions: "ym:s:startURL", filters: ORG, limit: 3000, sort: "-ym:s:visits" }));
  await step("ym_landing_org_365d", () => ym({ date1: Y1, date2: D2, metrics: M, dimensions: "ym:s:startURL", filters: ORG, limit: 5000, sort: "-ym:s:visits" }));
  await step("ym_landing_all_365d", () => ym({ date1: Y1, date2: D2, metrics: M, dimensions: "ym:s:startURL", limit: 5000, sort: "-ym:s:visits" }));
  await step("ym_domain_org_365d", () => ym({ date1: Y1, date2: D2, metrics: M, dimensions: "ym:s:startURLDomain,ym:s:lastsignSearchEngineRoot", filters: ORG, limit: 2000, sort: "-ym:s:visits" }));
  await step("ym_phrases_365d", () => ym({ date1: Y1, date2: D2, metrics: "ym:s:visits,ym:s:bounceRate", dimensions: "ym:s:lastsignSearchPhrase", limit: 2000, sort: "-ym:s:visits" }));
  await step("ym_device_org_90d", () => ym({ date1: Q1, date2: D2, metrics: M, dimensions: "ym:s:deviceCategory", filters: ORG }));
  await step("ym_source_detail_365d", () => ym({ date1: Y1, date2: D2, metrics: "ym:s:visits,ym:s:users,ym:s:bounceRate", dimensions: "ym:s:lastsignTrafficSource,ym:s:lastsignSourceEngine", limit: 500, sort: "-ym:s:visits" }));
  await step("ym_referers_365d", () => ym({ date1: Y1, date2: D2, metrics: "ym:s:visits,ym:s:bounceRate", dimensions: "ym:s:lastsignReferalSource", limit: 500, sort: "-ym:s:visits" }));
  await step("ym_region_org_365d", () => ym({ date1: Y1, date2: D2, metrics: "ym:s:visits", dimensions: "ym:s:regionArea", filters: ORG, limit: 200, sort: "-ym:s:visits" }));
  await step("ym_pageviews_365d", () => ym({ date1: Y1, date2: D2, metrics: "ym:pv:pageviews,ym:pv:users", dimensions: "ym:pv:URL", limit: 5000, sort: "-ym:pv:pageviews" }));
  const gl = ((goals && goals.goals) || []).slice(0, 18);
  if (gl.length) {
    const gm = ["ym:s:visits"].concat(gl.map((g) => `ym:s:goal${g.id}reaches`)).join(",");
    await step("ym_goals_by_source_365d", () => ym({ date1: Y1, date2: D2, metrics: gm, dimensions: "ym:s:lastsignTrafficSource", limit: 50 }));
    await step("ym_goals_by_landing_org_365d", () => ym({ date1: Y1, date2: D2, metrics: gm, dimensions: "ym:s:startURL", filters: ORG, limit: 2000, sort: "-ym:s:visits" }));
    await step("ym_goals_by_domain_365d", () => ym({ date1: Y1, date2: D2, metrics: gm, dimensions: "ym:s:startURLDomain", limit: 1000, sort: "-ym:s:visits" }));
  }
}

/* ---------- Вебмастер ---------- */
async function webmaster() {
  const W = "https://api.webmaster.yandex.net/v4";
  const toks = [["YANDEX_OAUTH_TOKEN", E.YANDEX_OAUTH_TOKEN], ["YM_TOKEN", E.YM_TOKEN], ["YANDEX_METRIKA_TOKEN", E.YANDEX_METRIKA_TOKEN], ["YD_TOKEN", E.YD_TOKEN], ["YANDEX_DIRECT_TOKEN", E.YANDEX_DIRECT_TOKEN]].filter((x) => x[1]);
  let H = null, uid = null, hosts = null;
  for (const [n, t] of toks) {
    try {
      const h = { Authorization: "OAuth " + t };
      const u = await get(W + "/user", h); const hs = await get(`${W}/user/${u.user_id}/hosts`, h);
      const has = (hs.hosts || []).some((x) => /glass-memory\.ru/.test(x.ascii_host_url || x.unicode_host_url || ""));
      status["wm_token_" + n] = { ok: true, hosts: (hs.hosts || []).length, has_gm: has };
      if (has && !H) { H = h; uid = u.user_id; hosts = hs.hosts; }
    } catch (e) { status["wm_token_" + n] = { ok: false, code: e.code || 0 }; }
  }
  if (!H) return;
  save("wm_hosts", hosts);
  const gm = hosts.filter((x) => /glass-memory\.ru/.test(x.ascii_host_url || ""));
  const main = gm.find((x) => /^https:\/\/glass-memory\.ru\/?$/.test(x.ascii_host_url)) || gm.find((x) => /\/\/glass-memory\.ru/.test(x.ascii_host_url));
  status.wm_gm_hosts = { ok: true, rows: gm.length, main: !!main };
  const sums = [];
  for (const h of gm) { try { const s = await get(`${W}/user/${uid}/hosts/${h.host_id}/summary`, H); sums.push({ host: h.ascii_host_url, verified: h.verified, main_mirror: h.main_mirror || null, summary: s }); } catch (e) { sums.push({ host: h.ascii_host_url, err: e.code || 0 }); } await sleep(120); }
  save("wm_summaries", sums); status.wm_summaries = { ok: true, rows: sums.length };
  if (!main) return;
  const B = `${W}/user/${uid}/hosts/${main.host_id}`;
  const df = ago(90) + "T00:00:00Z", dt = D2 + "T00:00:00Z";
  const page = async (path, key, max, lim = 100, extra = "") => { const all = []; for (let off = 0; off < max; off += lim) { const j = await get(`${B}${path}?offset=${off}&limit=${lim}${extra}`, H); const rows = j[key] || []; all.push(...rows); if (rows.length < lim) break; await sleep(150); } return all; };
  await step("wm_host_info", () => get(B, H));
  await step("wm_diagnostics", () => get(B + "/diagnostics", H));
  await step("wm_sqi_history", () => get(`${B}/sqi-history?date_from=${ago(365)}T00:00:00Z&date_to=${dt}`, H));
  await step("wm_sitemaps", () => get(B + "/sitemaps", H));
  await step("wm_user_sitemaps", () => get(B + "/user-added-sitemaps", H));
  await step("wm_indexing_history", () => get(`${B}/indexing/history?date_from=${df}&date_to=${dt}`, H));
  await step("wm_indexing_samples", () => page("/indexing/samples", "samples", 2000));
  await step("wm_insearch_history", () => get(`${B}/search-urls/in-search/history?date_from=${ago(365)}T00:00:00Z&date_to=${dt}`, H));
  await step("wm_insearch_samples", () => page("/search-urls/in-search/samples", "samples", 5000));
  await step("wm_events_history", () => get(`${B}/search-urls/events/history?date_from=${df}&date_to=${dt}`, H));
  await step("wm_events_samples", () => page("/search-urls/events/samples", "samples", 3000));
  await step("wm_important_urls", () => get(B + "/important-urls", H));
  await step("wm_broken_internal", () => page("/links/internal/broken/samples", "links", 1000));
  await step("wm_external_links", () => page("/links/external/samples", "links", 2000));
  await step("wm_external_history", () => get(`${B}/links/external/history?indicator=LINKS_TOTAL_COUNT`, H));
  const QI = "&query_indicator=TOTAL_SHOWS&query_indicator=TOTAL_CLICKS&query_indicator=AVG_SHOW_POSITION&query_indicator=AVG_CLICK_POSITION";
  for (const [nm, a, b] of [["90d", ago(90), D2], ["prev90d", ago(180), ago(91)]])
    await step("wm_queries_" + nm, () => page("/search-queries/popular", "queries", 3000, 500, `&order_by=TOTAL_SHOWS${QI}&date_from=${a}&date_to=${b}`));
  await step("wm_queries_history", () => get(`${B}/search-queries/all/history?${QI.slice(1)}&date_from=${ago(365)}T00:00:00Z&date_to=${dt}`, H));
  for (const ti of ["URL", "QUERY"]) await step("wm_qa_" + ti, async () => {
    const all = []; for (let off = 0; off < 3000; off += 500) {
      const j = await get(B + "/query-analytics/list", Object.assign({ "Content-Type": "application/json" }, H), { method: "POST", body: JSON.stringify({ offset: off, limit: 500, device_type_indicator: "ALL", text_indicator: ti, region_ids: [], filters: {} }) });
      const rows = j.text_indicator_to_statistics || []; all.push(...rows); if (rows.length < 500) break; await sleep(300);
    } return all; });
}

/* ---------- Директ ---------- */
async function direct() {
  const pairs = [["YD", E.YD_TOKEN, E.YD_LOGIN], ["YANDEX_DIRECT", E.YANDEX_DIRECT_TOKEN, E.YANDEX_DIRECT_LOGIN]].filter((x) => x[1]);
  const seen = new Set();
  for (const [n, tok, login] of pairs) {
    if (seen.has(tok + "|" + login)) continue; seen.add(tok + "|" + login);
    const H = { Authorization: "Bearer " + tok, "Accept-Language": "ru", "Content-Type": "application/json; charset=utf-8" };
    if (login) H["Client-Login"] = login;
    await step(`yd_${n}_campaigns`, async () => { const j = await get("https://api.direct.yandex.com/json/v5/campaigns", H, { method: "POST", body: JSON.stringify({ method: "get", params: { SelectionCriteria: {}, FieldNames: ["Id", "Name", "State", "Status", "Type", "StartDate"] } }) }); if (j.error) { const e = new Error("API " + j.error.error_code); e.code = j.error.error_code; throw e; } return (j.result && j.result.Campaigns) || []; });
    const report = async (name, type, fields, range) => {
      const body = { params: { SelectionCriteria: {}, FieldNames: fields, ReportName: `gmseo-${n}-${name}-${Date.now()}`, ReportType: type, DateRangeType: range, Format: "TSV", IncludeVAT: "YES" } };
      const RH = Object.assign({ processingMode: "auto", returnMoneyInMicros: "false", skipReportHeader: "true", skipReportSummary: "true" }, H);
      for (let i = 0; i < 30; i++) {
        const res = await fetch("https://api.direct.yandex.com/json/v5/reports", { method: "POST", headers: RH, body: JSON.stringify(body) });
        if (res.status === 200) { const t = await res.text(); return t.split("\n").filter(Boolean).map((l) => l.split("\t")); }
        if (res.status === 201 || res.status === 202) { await res.text(); await sleep(Math.min(60, Number(res.headers.get("retryIn") || 10)) * 1000); continue; }
        const e = new Error("HTTP " + res.status); e.code = res.status; e.body = (await res.text()).slice(0, 300); throw e;
      }
      const e = new Error("report timeout"); e.code = 598; throw e;
    };
    await step(`yd_${n}_campaign_perf_90d`, () => report("camp", "CAMPAIGN_PERFORMANCE_REPORT", ["CampaignId", "CampaignName", "Month", "Impressions", "Clicks", "Cost", "Conversions"], "LAST_90_DAYS"));
    await step(`yd_${n}_search_queries_90d`, () => report("sq", "SEARCH_QUERY_PERFORMANCE_REPORT", ["CampaignName", "Query", "Impressions", "Clicks", "Cost", "Conversions"], "LAST_90_DAYS"));
  }
}

/* ---------- Keys.so ---------- */
async function keyso() {
  const tok = E.KEYSO_TOKEN || E.KEYSSO_API_KEY; if (!tok) { status.keyso = { ok: false, code: 0, msg: "no token" }; return; }
  const H = { "X-Keyso-TOKEN": tok, "auth-token": tok, Accept: "application/json" };
  const K = "https://api.keys.so";
  const DOM = "glass-memory.ru";
  let comp = [];
  for (const base of ["msk", "gru"]) {
    await step("ks_dashboard_" + base, () => kget(`${K}/report/simple/domain_dashboard?domain=${DOM}&base=${base}`, H));
    const c = await step("ks_competitors_" + base, () => kget(`${K}/report/simple/organic/concurents?domain=${DOM}&base=${base}&top=10`, H));
    comp = ["pomnivsegda.ru", "danila-master.ru", "pqd.ru", "dymovskiy.ru", "postament.ru"]; // тематические, без маркетплейсов (тариф не строит отчёт по гигантам)
  }
  for (const base of ["msk", "gru"]) {
    await step("ks_group_" + base, async () => {
      const domains = [DOM, ...comp]; if (domains.length < 2) domains.push("yandex.ru");
      const cr = await kget(K + "/report/group", Object.assign({ "Content-Type": "application/json" }, H), { method: "POST", body: JSON.stringify({ base, top: 50, domains, name: `gmseo-${base}-${D2}` }) });
      const rid = cr.rid || cr.id; if (!rid) { const e = new Error("no rid"); e.code = 597; throw e; }
      const out = { rid, domains, keywords: [], sitepages: [] };
      for (const [key, path, pages, per] of [["keywords", "organic/keywords", 8, 100], ["sitepages", "organic/sitepages", 6, 50]]) {
        for (let pg = 1; pg <= pages; pg++) {
          let j = null;
          j = await kget(`${K}/report/group/${path}/${rid}?page=${pg}&per_page=${per}`, H);
          const rows = j.data || j.items || []; out[key].push(...rows); if (pg === 1) out[key + "_meta"] = Object.assign({}, j, { data: undefined, items: undefined });
          if (rows.length < per) break; await sleep(400);
        }
      }
      return out;
    });
  }
}

const ONLY = (E.ONLY || "").split(",").filter(Boolean);
for (const [n, f] of [["metrika", metrika], ["webmaster", webmaster], ["direct", direct], ["keyso", keyso]]) {
  if (ONLY.length && !ONLY.includes(n)) continue;
  try { await f(); } catch (e) { status[n + "_fatal"] = { ok: false, msg: String(e.message).slice(0, 60) }; }
}
save("_status", { date: new Date().toISOString(), range_end: D2, status });
writeFileSync("status_public.json", JSON.stringify({ date: new Date().toISOString(), status }, null, 1));
console.log(Object.entries(status).map(([k, v]) => `${k}: ${v.ok ? "ok" : "ERR " + (v.code || "")}${v.rows != null ? " rows=" + v.rows : ""}${v.which ? " " + v.which : ""}${v.hosts != null ? " hosts=" + v.hosts + " gm=" + v.has_gm : ""}`).join("\n"));
