import {dateShift} from './task-signals.mjs?rev=20261203-conflict-24';
import {validateBoard} from './model.mjs?rev=20261203-conflict-24';
import {generateKeyBetween} from './vendor/fractional-indexing.mjs?rev=20261203-conflict-24';
export const dayDistance=(a,b)=>Math.round((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000);
export const taskSpan=t=>t.start||t.due?{start:t.start||t.due,end:t.due||t.start,milestone:!t.start||!t.due}:null;
// A start-only task keeps its start unless the new deadline comes first: then the period collapses to that day.
export function shiftSchedule(t,due){if(!due||!t.due)return {...t,due,...(due&&t.start&&t.start>due?{start:due}:{})};return {...t,due,...(t.start?{start:dateShift(t.start,dayDistance(t.due,due))}:{})}}
export function shiftGantt(t,delta,edge='move'){const p=taskSpan(t);if(!p)return t;let next={...t,dueNote:'',positions:structuredClone(t.positions||{})};if(edge==='start'){if(!t.start||!t.due)return t;next.start=dateShift(t.start,Math.min(delta,dayDistance(t.start,t.due)))}else if(edge==='end'){if(!t.start||!t.due)return t;next.due=dateShift(t.due,Math.max(delta,-dayDistance(t.start,t.due)))}else{if(t.start)next.start=dateShift(t.start,delta);if(t.due)next.due=dateShift(t.due,delta)}delete next.positions.time;return validateBoard([next])[0]}
export function ganttKey(t,group){return group==='unit'?t.unit||'Без юнита':group==='owner'?t.displayOwner||t.owner||'Без ответственного':group==='status'?t.status||'Не указан':'Все задачи'}
export function ganttGroups(tasks,group='unit',sort='due'){const map=new Map();for(const t of tasks){const k=ganttKey(t,group);if(!map.has(k))map.set(k,[]);map.get(k).push(t)}return [...map].sort(([a],[b])=>a.localeCompare(b,'ru')).map(([key,items])=>({key,items:items.sort((a,b)=>{if(sort==='manual'){const rank=t=>t.positions?.gantt?.group===group+':'+key?t.positions.gantt.order||'':'';const x=rank(a),y=rank(b);if(x||y)return ((x||'a0')<(y||'a0')?-1:(x||'a0')>(y||'a0')?1:0)}return (sort==='importance'?Number(b.importance||0)-Number(a.importance||0):sort==='title'?a.title.localeCompare(b.title,'ru'):(a.due||a.start||'9999').localeCompare(b.due||b.start||'9999'))||a.title.localeCompare(b.title,'ru')||a.id.localeCompare(b.id)})}))}
export function ganttWindow(anchor,months=3){const start=anchor.slice(0,7)+'-01',d=new Date(start+'T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+months);return {start,end:dateShift(d.toISOString().slice(0,10),-1),days:dayDistance(start,d.toISOString().slice(0,10))}}
export function timelinePosition(t,window,scale){const p=taskSpan(t);if(!p||p.end<window.start||p.start>window.end)return null;const begin=p.start<window.start?window.start:p.start,end=p.end>window.end?window.end:p.end;return {left:dayDistance(window.start,begin)*scale,width:Math.min((window.days-dayDistance(window.start,begin))*scale,Math.max(scale<12?1:p.milestone?18:24,(dayDistance(begin,end)+1)*scale-4)),milestone:p.milestone,clipped:p.start<window.start||p.end>window.end}}
export function assertGanttUnchanged(current,base){const t=current.find(t=>t.id===base.id);if(!t)throw Error('Задача удалена во время переноса.');if(['start','due'].some(k=>(t[k]||'')!==(base[k]||'')))throw Error('Период уже изменили на другом устройстве. Проверьте новую версию.');return t}
export function reorderGantt(tasks,id,target,after,group,visibleOrder){if(id===target)return tasks;const t=tasks.find(t=>t.id===id),other=tasks.find(t=>t.id===target);if(!t||!other)throw Error('Место вставки недоступно.');const displayed=new Map(visibleOrder.map(t=>[t.id,t]));const key=ganttKey(displayed.get(id)||t,group);if(key!==ganttKey(displayed.get(target)||other,group))throw Error('Порядок меняется внутри одной группы. Для назначения откройте карточку.');const items=visibleOrder.filter(x=>x.id!==id),targetIndex=items.findIndex(x=>x.id===target),index=targetIndex+(after?1:0);if(targetIndex<0)throw Error('Место вставки изменилось.');const orders=items.map((x,i)=>x.positions?.gantt?.group===group+':'+key&&x.positions.gantt.order?x.positions.gantt.order:null);if(orders.some(x=>!x)){let prev=null;for(let i=0;i<items.length;i++){orders[i]=generateKeyBetween(prev,null);prev=orders[i]}}
 const rank=generateKeyBetween(index?orders[index-1]:null,index<orders.length?orders[index]:null);const updates=new Map(items.map((x,i)=>[x.id,orders[i]]));updates.set(id,rank);return validateBoard(tasks.map(x=>updates.has(x.id)?{...x,positions:{...x.positions,gantt:{group:group+':'+key,x:0,y:0,order:updates.get(x.id)}}}:x))}

export function assertGanttOrder(current,before,group){for(const old of before){const t=current.find(x=>x.id===old.id),field={owner:'owner',unit:'unit',status:'status'}[group];if(!t||(field&&(t[field]||'')!==(old[field]||''))||JSON.stringify(t.positions?.gantt)!==JSON.stringify(old.positions?.gantt))throw Error('Очередь или группа изменились на другом устройстве. Проверьте новую версию.');}return true}

// Working dates never derive from or replace the immutable source timestamp.
export function setGanttDates(task,start='',due=''){
 if((task.start||'')===start&&(task.due||'')===due)return task;
 const next={...task,start,due,dueNote:'',positions:structuredClone(task.positions||{})};delete next.positions.time;return validateBoard([next])[0];
}
export function selectedGanttWindow(anchor,months=3,range={}){
 if(range.from&&range.to)return {start:range.from,end:range.to,days:dayDistance(range.from,range.to)+1};
 return ganttWindow(anchor,months);
}

export function drawGantt(task,delta,edge='draw'){
 const span=taskSpan(task);if(!span||!Number.isInteger(delta))return task;
 if(edge==='move')return shiftGantt(task,delta,'move');
 if(!span.milestone)return shiftGantt(task,delta,edge==='draw'?'move':edge);
 if(!delta)return task;
 const anchor=span.start,end=dateShift(anchor,delta),start=end<anchor?end:anchor,due=end<anchor?anchor:end;
 return setGanttDates(task,start,due);
}

export function fitGanttScale(width,labelWidth,days){return Math.max(.001,Math.min(64,Math.floor(Math.max(1,width-labelWidth-2)/Math.max(1,days)*10000)/10000))}
