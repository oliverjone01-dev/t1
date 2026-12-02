import test from 'node:test';
import assert from 'node:assert/strict';
import {TRIAGE,focusCounts,matchesFocus,FOCUS} from '../public/productivity-model.mjs';

const today='2026-11-20';
const tasks=[
  {id:'a',title:'Просрочена',status:'В работе',priority:'do',owner:'Иван',due:'2026-11-10'},
  {id:'b',title:'Сегодня',status:'В ожидании',priority:'plan',owner:'',due:today},
  {id:'c',title:'Без приоритета',status:'Не указан',priority:null,owner:'Софа',due:''},
  {id:'d',title:'Готова и без приоритета',status:'Готово',priority:null,owner:'',due:'2026-11-01'},
];

test('every triage chip is a real focus and the strip starts with all tasks',()=>{
  assert.equal(TRIAGE[0][0],'all');
  for(const [id] of TRIAGE)assert.ok(FOCUS.some(([f])=>f===id),id);
});

test('triage counts match what the focus opens and skip finished tasks',()=>{
  const counts=focusCounts(tasks,today,['c'],id=>id==='b');
  assert.deepEqual(counts,{all:4,today:0,overdue:1,inbox:1,unassigned:1,waiting:1,unread:1,pinned:1});
  for(const [id] of TRIAGE)assert.equal(counts[id],tasks.filter(t=>matchesFocus(t,id,today,['c'],t.id==='b')).length,id);
  assert.equal(matchesFocus(tasks[3],'inbox',today),false);
});

test('overdue delta is rebuilt from deadlines, creation and closing dates (no snapshots)',async()=>{
  const {overdueOn,overdueDelta}=await import('../public/productivity-model.mjs');
  const today='2026-12-02';
  const tasks=[
    {id:'a',status:'В работе',due:'2026-12-01'},
    {id:'b',status:'В работе',due:'2026-11-20'},
    {id:'c',status:'Готово',due:'2026-11-25',closedAt:'2026-12-02T09:00:00Z'},
    {id:'d',status:'Готово',due:'2026-11-25',closedAt:'2026-11-30T09:00:00Z'},
    {id:'e',status:'В работе',due:'2026-11-28',createdAt:'2026-12-02T08:00:00Z'},
  ];
  assert.equal(overdueOn(tasks,today),3);
  assert.equal(overdueOn(tasks,'2026-12-01'),2);
  assert.equal(overdueDelta(tasks,today),1);
});

test('overdue delta uses Moscow days: a task closed at 01:30 MSK counts on that day (Feniks F2)',async()=>{
  const {overdueOn}=await import('../public/productivity-model.mjs');
  const t={id:'x',status:'Готово',due:'2026-11-25',closedAt:'2026-12-01T22:30:00Z'};
  assert.equal(overdueOn([t],'2026-12-01'),1);
  assert.equal(overdueOn([t],'2026-12-02'),0);
});
