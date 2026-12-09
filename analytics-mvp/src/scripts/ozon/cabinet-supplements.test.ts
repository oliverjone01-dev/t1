import {describe,it,expect} from 'vitest';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {numericFields,textFields,competitorHeaders,competitorHeadersNovember,competitorHeadersDecember,validateSupplements,catalogGaps,supplements} from './cabinet-supplements.js';
import {currentCompetitorPage} from './cabinet-data-page.js';
import {JSDOM} from 'jsdom';
import {readGapDaily,readGapMarked} from '../gap-daily.js';
import {sourceHealth} from './source-health.js';
const fixture=()=>({catalogs:[{day:'2026-11-09',captured_at:'2026-11-09T09:00:00Z',phase:'once',source:'ozon-catalog-xlsx',source_sha256:'a'.repeat(64),expected:1,items:[{...Object.fromEntries(numericFields.map(k=>[k,1])),...Object.fromEntries(textFields.map(k=>[k,null])),sku:'123',art:'KONUX',cap:100,buyer:50,gap_pct:50}]}]});
const competitors=(headers=competitorHeaders)=>({captured_at:'2026-11-09T09:00:00Z',source_updated_at:'2026-11-08T20:00:00Z',exports:['genglass-all','tables','mirrors'].flatMap(kind=>[7,28].map(days=>({kind,days,sha256:'b'.repeat(64),headers:[...headers],rows:[['123',...headers.slice(1).map(()=>null)]]}))),watch:[{sku:'123',role:'own',model:'test',seller:'test',pair_own:''}]});
function withDir(f:(d:string)=>void){const d=mkdtempSync(join(tmpdir(),'supplement-'));try{f(d)}finally{rmSync(d,{recursive:true,force:true})}}
describe('catalog and competitor completeness',()=>{
 it('keeps realization available without inventing ordinary storefront history',()=>withDir(d=>{writeFileSync(join(d,'cabinet_capture.json'),JSON.stringify(fixture()));expect(catalogGaps(supplements(d).catalogs)[0]?.gap_pct).toBe(50);expect(readGapMarked(join(d,'gap_daily.ndjson')).rows).toHaveLength(0);expect(readGapDaily(join(d,'gap_daily.ndjson')).rows).toHaveLength(0)}));
 it('never overwrites same-day ordinary price basis with realization',()=>withDir(d=>{
  writeFileSync(join(d,'cabinet_capture.json'),JSON.stringify({version:1,company:'GENGLASS',snapshots:[],...fixture()}));
  writeFileSync(join(d,'gap_daily.ndjson'),JSON.stringify({date:'2026-11-09',art:'KONUX',gap_pct:20,site_to_seller:.8,src:'prices_raw',oa_used:false}));
  expect(readGapMarked(join(d,'gap_daily.ndjson')).rows[0]?.gap_pct).toBe(20);
  expect(readGapDaily(join(d,'gap_daily.ndjson')).rows[0]?.gap_pct).toBe(20);
  const health=sourceHealth(d,new Date('2026-11-10T09:00:00Z')).find(r=>r.source==='Обычная цена без карты: история для тестов');
  expect(health?.through).toBe('2026-11-09');expect(health?.status).toBe('warning');
  const r=catalogGaps(supplements(d).catalogs)[0];expect(r.gap_pct).toBe(50);expect(r.price_basis).toBe('realization');expect(r.oa_used).toBeUndefined();
 }));
 it('rejects different competitor column orders and missing labels in every file',()=>{const c=competitors();validateSupplements({competitors:c});[c.exports[2]!.headers[1],c.exports[2]!.headers[2]]=[c.exports[2]!.headers[2]!,c.exports[2]!.headers[1]!];expect(()=>validateSupplements({competitors:c})).toThrow('columns');for(const e of c.exports)e.headers.pop();expect(()=>validateSupplements({competitors:c})).toThrow('columns')});
 it('accepts both complete known schemas without dropping the November columns',()=>{
  for(const headers of [competitorHeaders,competitorHeadersNovember,competitorHeadersDecember]){const c=competitors(headers),saved=structuredClone(c);validateSupplements({competitors:c});expect(c).toEqual(saved)}
 });
 it.each(['extra','reorder','missing','mixed'])('rejects malformed extended schema: %s',kind=>{
  const c=competitors(competitorHeadersNovember);
  if(kind==='extra')for(const e of c.exports){e.headers.push('Unknown');e.rows[0]!.push(null)}
  if(kind==='reorder')for(const e of c.exports)[e.headers[33],e.headers[34]]=[e.headers[34]!,e.headers[33]!];
  if(kind==='missing')for(const e of c.exports){e.headers.pop();e.rows[0]!.pop()}
  if(kind==='mixed'){c.exports[1]!.headers=[...competitorHeaders];c.exports[1]!.rows[0]!.splice(33)}
  expect(()=>validateSupplements({competitors:c})).toThrow(/columns/);
 });
 it.each([[33,-1],[33,'12'],[34,1.5],[34,-1],[35,6],[35,Infinity]])('rejects invalid new metric at %s: %s',(index,value)=>{
  const c:any=competitors(competitorHeadersNovember);c.exports[0].rows[0][index]=value;expect(()=>validateSupplements({competitors:c})).toThrow();
 });
 it('renders every new metric for both windows and keeps absent SKU cells unknown',()=>{
  const c:any=competitors(competitorHeadersNovember);
  for(const e of c.exports)e.rows[0].splice(33,3,...(e.days===7?[0,137,4.9]:[2.35,250,4.7]));
  c.watch.push({sku:'999',role:'comp',model:'absent',seller:'other',pair_own:'123'});validateSupplements({competitors:c});
  const dom=new JSDOM(currentCompetitorPage(c),{runScripts:'dangerously'}),d=dom.window.document;
  expect([...d.querySelectorAll('#head th')].slice(-3).map(x=>x.textContent)).toEqual(competitorHeadersNovember.slice(-3));
  for(const [window,expected] of [['7',['0','137','4,9']],['28',['2,35','250','4,7']]] as const){
   const select=d.querySelector<HTMLSelectElement>('#window')!;select.value=window;select.dispatchEvent(new dom.window.Event('change'));
   expect([...d.querySelectorAll('#rows tr:first-child td')].slice(-3).map(x=>x.textContent)).toEqual(expected);
   expect([...d.querySelectorAll('#rows tr:last-child td')].slice(-3).map(x=>x.textContent)).toEqual(['Нет данных','Нет данных','Нет данных']);
   expect(d.querySelector('#coverage')!.textContent).toContain('Найдено 1 из 2');
  }
  dom.window.close();
 });
 it('never labels missing logistics or acquiring as complete tariffs',()=>withDir(d=>{const f:any=fixture();for(const k of ['logistics_fbo_min','logistics_fbo_max','logistics_fbs_min','logistics_fbs_max','acquiring'])f.catalogs[0].items[0][k]=null;writeFileSync(join(d,'cabinet_capture.json'),JSON.stringify({version:1,company:'GENGLASS',snapshots:[],...f}));const h=sourceHealth(d,new Date('2026-11-09T10:00:00Z'));expect(h.find(r=>r.source==='Комиссии каталога')?.status).toBe('ok');expect(h.find(r=>r.source==='Расчётная логистика каталога')?.status).toBe('error');expect(h.find(r=>r.source==='Эквайринг каталога')?.status).toBe('error')}));
});

it('December native order retains locality, promotion and moved review/rating fields',()=>{
 const c:any=competitors(competitorHeadersDecember);
 for(const e of c.exports){const row=e.rows[0];row[e.headers.indexOf('Доля локальных продаж')]=25;row[e.headers.indexOf('Продвижение')]='Оплата за клик';row[e.headers.indexOf('Отзывы')]=137;row[e.headers.indexOf('Рейтинг товара')]=4.9}
 validateSupplements({competitors:c});
 const d=new JSDOM(currentCompetitorPage(c),{runScripts:'dangerously'});
 const population=d.window.document.querySelector<HTMLSelectElement>('#population')!;population.value='genglass-all';population.dispatchEvent(new d.window.Event('change'));
 const cells=[...d.window.document.querySelectorAll('#rows tr:first-child td')].map(e=>e.textContent);
 expect(cells[competitorHeadersDecember.indexOf('Доля локальных продаж')]).toBe('25');
 expect(cells[competitorHeadersDecember.indexOf('Продвижение')]).toBe('Оплата за клик');
 c.exports[0].rows[0][competitorHeadersDecember.indexOf('Отзывы')]=1.5;
 expect(()=>validateSupplements({competitors:c})).toThrow('review count');d.window.close();
});

it('accepts known v1/v2 provenance for legacy reading and rejects unknown unit versions',()=>{
 for(const units of ['percentage-points-v1','percentage-points-v2']){const c:any=competitors(competitorHeadersDecember);c.units=units;validateSupplements({competitors:c})}
 const c:any=competitors(competitorHeadersDecember);c.units='percentage-points-v3';expect(()=>validateSupplements({competitors:c})).toThrow('units');
});
it('renders signed Dynamics percentage points without clamping large growth',()=>{
 const c:any=competitors(competitorHeadersDecember);c.units='percentage-points-v2';
 for(const e of c.exports)e.rows[0][e.headers.indexOf('Динамика')]=e.days===7?-50:127.5;
 validateSupplements({competitors:c});const dom=new JSDOM(currentCompetitorPage(c),{runScripts:'dangerously'}),d=dom.window.document;
 const population=d.querySelector<HTMLSelectElement>('#population')!;population.value='genglass-all';population.dispatchEvent(new dom.window.Event('change'));
 for(const [days,value] of [['7','-50'],['28','127,5']]){const select=d.querySelector<HTMLSelectElement>('#window')!;select.value=days!;select.dispatchEvent(new dom.window.Event('change'));expect(d.querySelectorAll('#rows tr:first-child td')[competitorHeadersDecember.indexOf('Динамика')]?.textContent).toBe(value)}dom.window.close();
});
