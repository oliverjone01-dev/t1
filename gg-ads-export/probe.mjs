const base = process.env.B24_WEBHOOK_URL.trim().replace(/\/?$/, '/');
const req = async (m, p = {}) => (await (await fetch(base + m + '.json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) })).json());
const cats = (await req('crm.dealcategory.list')).result;
const def = (await req('crm.dealcategory.default.get')).result;
for (const c of [{ ID: '0', NAME: def?.NAME }, ...cats]) {
  const all = await req('crm.deal.list', { filter: { CATEGORY_ID: c.ID, '>=DATE_MODIFY': '2026-01-01' }, select: ['ID'] });
  const won = await req('crm.deal.list', { filter: { CATEGORY_ID: c.ID, '>=CLOSEDATE': '2026-01-01', STAGE_SEMANTIC_ID: 'S' }, select: ['ID'] });
  const utm = await req('crm.deal.list', { filter: { CATEGORY_ID: c.ID, '>=DATE_MODIFY': '2026-01-01', '!UTM_SOURCE': '' }, select: ['ID'] });
  console.log(`cat ${c.ID} | ${c.NAME} | modified2026 ${all.total} | won2026 ${won.total} | withUTM ${utm.total}`);
}
const f = (await req('crm.deal.fields')).result;
for (const [k, v] of Object.entries(f)) if (k.startsWith('UF_') || k.startsWith('UTM')) console.log('field', k, '|', v.listLabel || v.formLabel || v.title, '|', v.type);
