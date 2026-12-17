// Disposable local preview. Only synthetic tasks, no Google authorization or remote writes.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {weekOf,shift} from '../public/weekly-model.mjs';
const root=new URL('../public/',import.meta.url);
const week=weekOf(new Date()),prior=shift(week,-7);
function seed(week,prior){
 const q=new URLSearchParams(location.search);
 const test=q.get('data')||sessionStorage.fixture||'demo';
 const key='gengroup.task-canvas.demo.v1';
 if(window===top && (test!==sessionStorage.fixture||!localStorage.getItem(key)||(q.has('mode')&&performance.getEntriesByType('navigation')[0]?.type!=='reload'))){
  const n=({empty:0,one:1,many:1000,worst:15})[test]??12;
  const worst=test==='worst';
  const tasks=Array.from({length:n},(_,i)=>({
   id:'test-'+i,priority:['do','plan','delegate','later'][i%4],positions:{},
   title:worst?['Я','Согласование'.repeat(83),'Отчёт по рекламным кампаниям и обновление плана размещений до конца квартала','👩🏽‍💻 Проверить https://example.test/'+ 'abc'.repeat(75)][i%4]:
    ['Согласовать медиаплан','Проверить макеты для каталога','Обновить список поставщиков','Сверить расходы по каналам'][i%4]+' '+(i+1),
   unit:worst?['М','ОтделПродвижения'.repeat(6),'ГГ',''][i%4]:['ГМ','ГГ','ГГВ'][i%3],
   owner:worst?['J','Wiśniewska-Kowalczyk'.repeat(4),'王秀英','👩🏽‍💻 Даша','نور الهدى عبد الرحمن','','test+'+'a'.repeat(56)+'@example.test'][i%7]:['Иван','София','Дмитрий',''][i%4],
   status:['В работе','В ожидании','Готово','Приостановлено','В работе',''][i%6],
   start:prior,due:new Date(Date.parse(week)+6*86400000).toISOString().slice(0,10),
   description:worst&&i===1?'Данные'.repeat(3333):'Сверить с планом'
  }));
  sessionStorage.fixture=test;
  localStorage.setItem(key,JSON.stringify({tasks,owners:[],mode:q.get('mode')||'list'}));
  localStorage.setItem('gengroup.task-canvas.preferences.v1',JSON.stringify({theme:q.get('theme')||'light'}));
 }
 const read=()=>JSON.parse(localStorage.getItem(key)).tasks;
 const original=window.fetch;
 window.fetch=async (url,options)=>{
  const u=new URL(url.url||url,location.href);
  if(u.origin===location.origin)return original(url,options);
  if(u.hostname!=='docs.google.com'||test==='error')throw new Error('Offline');
  const snapshot='Неделя\n'+['plan','fact'].map(kind=>{
   const base=[prior,kind,prior+'T08:00:00Z','exact'].join(',');
   return [base+',__meta__',...read().map(t=>base+','+t.id+',,"'+JSON.stringify({...t,due:new Date(Date.parse(week)-86400000).toISOString().slice(0,10)}).replaceAll('"','""')+'"')].join('\n');
  }).join('\n');
  return new Response(({'1909260101':snapshot,'1909260102':'Обнаружено','1909260103':'Проверено'})[u.searchParams.get('gid')]||'');
 };
 if(q.has('lab')&&window===top)addEventListener('DOMContentLoaded',()=>{
  const menu=document.createElement('select');
  menu.setAttribute('aria-label','Тестовые данные');
  menu.setAttribute('data-lp-ignore','');
  for(const name of ['demo','worst','empty','one','many','error'])menu.add(new Option(name,name,false,name===test));
  menu.style.cssText='position:fixed;bottom:4px;left:4px;z-index:99999;background:white;color:black';
  menu.onchange=()=>{q.set('data',menu.value);location.search=q};
  document.body.append(menu);
 });
}
createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  const file=new URL('.'+path+(path.endsWith('/')?'index.html':''),root);
  if(!file.href.startsWith(root.href))throw Error();
  const ext=file.pathname.split('.').pop();
  let body=await readFile(file);
  if(ext==='html')body=String(body).replace(/<head[^>]*>/i,m=>m+'<script>('+seed+')("'+week+'","'+prior+'")</script>');
  if(path==='/sheet-viewer.mjs')body='export class SheetViewer{};export class PublicSheetsApi {async read(){return {records:JSON.parse(localStorage.getItem("gengroup.task-canvas.demo.v1")).tasks.map(task=>({task,id:task.id}))}}}';
  if(path==='/app.mjs')body=String(body).replace('const DEMO = linkedParams.get("demo") === "1";','const DEMO = true;');
  res.writeHead(200,{'Cache-Control':'no-store','Content-Security-Policy':"connect-src 'self'; img-src 'self' data:; script-src 'self' 'unsafe-inline'",'Content-Type':({html:'text/html; charset=utf-8',mjs:'text/javascript',css:'text/css',json:'application/json',woff2:'font/woff2',svg:'image/svg+xml'})[ext]||'application/octet-stream'});
  res.end(body);
 }catch{res.writeHead(404);res.end()}
}).listen(4198,'127.0.0.1',()=>console.log('http://127.0.0.1:4198/?lab=1&mode=list   http://127.0.0.1:4198/weekly/?lab=1'));
