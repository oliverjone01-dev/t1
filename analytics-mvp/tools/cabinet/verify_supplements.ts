// Execute generated pages, change filters, and reconcile displayed cells to input.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {JSDOM,VirtualConsole} from 'jsdom';
import {supplements,catalogGaps} from '../../src/scripts/ozon/cabinet-supplements.js';
import {readGapMarked} from '../../src/scripts/gap-daily.js';
const [dir,out]=process.argv.slice(2);assert(dir&&out);
const data=supplements(dir),errors:string[]=[];const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(e.message));
const page=(file:string)=>new JSDOM(readFileSync(join(out,file),'utf8'),{runScripts:'dangerously',url:'https://example.test/'+file,virtualConsole:vc});
if(data.catalogs.length){
 const latest=[...data.catalogs].sort((a,b)=>Date.parse(a.captured_at)-Date.parse(b.captured_at)).at(-1)!;
 const dom=page('katya-data.html'),d=dom.window.document;
 assert.equal(d.querySelectorAll('#products tr').length,latest.items.length);
 const filter=d.querySelector<HTMLInputElement>('#filter')!;
 const selected=latest.items.find(r=>r.sku==='5426756030')??latest.items[0]!;
 filter.value=selected.sku!;filter.dispatchEvent(new dom.window.Event('input'));
 assert.equal(d.querySelectorAll('#products tr').length,1);
 const td=[...d.querySelectorAll('#products td')];
 const number=(s:string)=>Number(s.replace(/[^\d,.-]/g,'').replace(',','.'));
 assert.equal(number(td[1]!.textContent!),selected.buyer);
 assert.equal(number(td[2]!.textContent!),selected.cap);
 // Ordinary storefront gates must stay separate from catalog realization.
 assert(readGapMarked(join(dir,'gap_daily.ndjson')).rows.every(r=>r.src!=='catalog_realization'));
 const testDom=page('katya-tests.html'),testDoc=testDom.window.document;
 const row=[...testDoc.querySelectorAll('.nd-price')].find(e=>e.textContent?.includes(selected.art!))?.closest('tr');
 assert(row,'Tracked product must remain in the existing November price table');
 // The archived November table cannot be compared to the latest December price.
 const november=catalogGaps(data.catalogs).filter(r=>r.art===selected.art&&r.date>='2026-11-01'&&r.date<='2026-11-30').sort((a,b)=>a.date.localeCompare(b.date)).at(-1);
 if(november){
  assert.equal(number(row.querySelectorAll('td')[5]!.firstChild!.textContent!),november.buyer);
  assert(row.textContent?.includes(november.date.slice(8)+'.'+november.date.slice(5,7)), 'November observation date must be visible');
 }
 assert(testDoc.body.textContent?.includes('Цена реализации'));
 assert(testDoc.body.textContent?.includes('Разрыв к цене реализации'));
 const definitions=JSON.parse(readFileSync('tools/tests/tests.json','utf8')).тесты_цены??[];
 const catalogRows=catalogGaps(data.catalogs),byKey=new Map(catalogRows.map(r=>[r.art+'|'+r.date,r]));
 for(const definition of definitions)for(const [i,art] of definition.тест.entries()){
  const chart=(testDom.window as any).DYN?.['dyn-p4-'+i];if(!chart)continue;
  for(const [metric,field] of [['realization_price','buyer'],['realization_gap','gap_pct']] as const){
   const values=chart.m[metric]?.rt;assert(values,`Missing ${metric} for ${art}`);
   chart.d.forEach((day:string,j:number)=>{const expected=byKey.get(art+'|'+day)?.[field]??null;const actual=values[j];
    if(expected===null)assert.equal(actual,null,`${art} ${day}: missing is not zero`);
    else assert(Math.abs(actual-expected)<1e-8,`${art} ${day}: ${metric} ${actual} != ${expected}`);
   });
  }
 }
 testDom.window.close();
 dom.window.close();
}
if(data.competitors){
 const dom=page('katya-competitors-cabinet.html'),d=dom.window.document;
 for(const window of [7,28]){
  const s=d.querySelector<HTMLSelectElement>('#window')!;s.value=String(window);s.dispatchEvent(new dom.window.Event('change'));
  const source=data.competitors.exports.filter((r:any)=>r.days===window),seen=new Set(source.flatMap((e:any)=>e.rows.map((r:any)=>r[0])));
  const covered=data.competitors.watch.filter((r:any)=>seen.has(r.sku)).length;
  assert(d.querySelector('#coverage')!.textContent!.includes(`Найдено ${covered} из ${data.competitors.watch.length}`));
  assert.equal(d.querySelectorAll('#rows tr').length,Math.min(100,data.competitors.watch.length));
  for(const exported of source){
   const population=d.querySelector<HTMLSelectElement>('#population')!;population.value=exported.kind;population.dispatchEvent(new dom.window.Event('change'));
   assert.deepEqual([...d.querySelectorAll('#head th')].map(c=>c.textContent),exported.headers,'All native columns must remain visible');
   const rows=[...d.querySelectorAll('#rows tr')];assert.equal(rows.length,Math.min(100,exported.rows.length));
   // JSON embedded in HTML canonicalizes IEEE negative zero to ordinary zero.
   const displayed=(v:any)=>v===null?'Нет данных':typeof v==='number'?(v===0?0:v).toLocaleString('ru-RU',{maximumFractionDigits:2}):String(v);
   rows.forEach((row,i)=>assert.deepEqual([...row.querySelectorAll('td')].map(c=>c.textContent),exported.rows[i].map(displayed),`${exported.kind} ${window} source values`));
  }
  const population=d.querySelector<HTMLSelectElement>('#population')!;population.value='watch';population.dispatchEvent(new dom.window.Event('change'));
 }
 dom.window.close();
}
assert.deepEqual(errors,[]);
console.log(JSON.stringify({catalogObservations:data.catalogs.length,catalogRows:data.catalogs.reduce((s,r)=>s+r.items.length,0),competitorExports:data.competitors?.exports.length??0,renderedValuesVerified:true}));
