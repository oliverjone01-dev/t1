import {QUADRANTS,statusGroup} from './model.mjs?rev=20261203-conflict-25';
// «Подсказка у значения»: hovering a card (mouse) or focusing it from the keyboard shows, after a short pause,
// what the card cannot fit: the deadline in words, the period, when it was closed and set. Never during a drag.
const CARD='.matrix-card,.task-card,.map-task,.day-board-card,.calendar-task-wrap,tr[data-row],.gantt-row';
const day=d=>new Date(d+'T12:00:00');
const distance=(a,b)=>Math.round((day(b)-day(a))/86400000);
const plural=(n,[one,few,many])=>({one,few,many,other:few})[new Intl.PluralRules('ru').select(n)];
const fmt=(d,o={day:'numeric',month:'short'})=>new Intl.DateTimeFormat('ru',o).format(day(d));
export function peekLines(task,today){
 const lines=[];
 if(task.due){const n=distance(today,task.due),when=n===0?'сегодня':n===1?'завтра':n===-1?'вчера':n>0?`через ${n} ${plural(n,['день','дня','дней'])}`:`просрочено на ${-n} ${plural(-n,['день','дня','дней'])}`;
  lines.push(['Срок',`${fmt(task.due,{weekday:'short',day:'numeric',month:'short'})}, ${statusGroup(task)&&n<0?fmt(task.due,{year:'numeric',day:'numeric',month:'short'}):when}`])}
 else lines.push(['Срок','не задан']);
 if(task.start&&task.due&&task.start!==task.due){const len=distance(task.start,task.due)+1;lines.push(['Период',`${fmt(task.start)} - ${fmt(task.due)}, ${len} ${plural(len,['день','дня','дней'])}`])}
 lines.push(['Приоритет',statusGroup(task)?task.status:QUADRANTS.find(q=>q.id===task.priority)?.title||'Входящие']);
 if(task.closedAt&&statusGroup(task))lines.push(['Закрыта',fmt(task.closedAt.slice(0,10),{day:'numeric',month:'long'})]);
 if(task.createdAt)lines.push(['Поставлена',fmt(task.createdAt.slice(0,10),{day:'numeric',month:'long'})]);
 return lines;
}
export function installCardPeek(host){
 const tip=document.createElement('div');tip.className='card-peek';tip.setAttribute('role','tooltip');tip.id='card-peek';tip.hidden=true;document.body.append(tip);
 let timer=0,shownFor=null;
 const idOf=card=>{const v=card?.querySelector('[data-quick-id]')?.dataset.quickId;return v?decodeURIComponent(v):null};
 function hide(){clearTimeout(timer);tip.hidden=true;shownFor?.removeAttribute('aria-describedby');shownFor=null}
 function show(card){const id=idOf(card),task=id&&host.tasks().find(t=>t.id===id);if(!task||document.documentElement.dataset.dragging)return;
  tip.innerHTML=peekLines(task,host.today()).map(([k,v])=>`<div><span>${host.esc(k)}</span><b>${host.esc(v)}</b></div>`).join('');
  tip.hidden=false;const r=card.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
  let top=r.bottom+8;if(top+h>innerHeight-8)top=Math.max(8,r.top-h-8);
  tip.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left))+'px';tip.style.top=top+'px';
  shownFor=card;card.setAttribute('aria-describedby','card-peek')}
 const schedule=(card,delay)=>{clearTimeout(timer);if(shownFor&&shownFor!==card)hide();timer=setTimeout(()=>show(card),delay)};
 document.addEventListener('pointerover',e=>{if(e.pointerType!=='mouse')return;const card=e.target.closest?.(CARD);if(!card){if(shownFor)hide();return}if(card!==shownFor)schedule(card,350)});
 document.addEventListener('pointerout',e=>{const card=e.target.closest?.(CARD);if(card&&!card.contains(e.relatedTarget))hide()});
 document.addEventListener('focusin',e=>{const card=e.target.closest?.(CARD);if(card&&e.target.matches(':focus-visible'))schedule(card,300);else hide()});
 for(const type of ['pointerdown','keydown','scroll','wheel'])document.addEventListener(type,e=>{if(type==='keydown'&&e.key!=='Escape'&&shownFor&&document.activeElement&&shownFor.contains(document.activeElement))return;hide()},{capture:true,passive:true});
 return {hide};
}
