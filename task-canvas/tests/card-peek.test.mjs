import test from 'node:test';
import assert from 'node:assert/strict';
import {peekLines} from '../public/card-peek.mjs';
const today='2026-12-02';
test('the peek names the deadline in words, the period and the closing date',()=>{
  const map=t=>Object.fromEntries(peekLines(t,today));
  assert.equal(map({due:'2026-12-06',priority:'plan',status:'В работе'})['Срок'],'вс, 6 дек., через 4 дня');
  assert.equal(map({due:'2026-11-30',status:'В работе'})['Срок'],'пн, 30 нояб., просрочено на 2 дня');
  assert.equal(map({due:today,status:'В работе'})['Срок'].endsWith('сегодня'),true);
  assert.equal(map({status:'В работе'})['Срок'],'не задан');
  assert.equal(map({start:'2026-12-01',due:'2026-12-05',status:'В работе'})['Период'],'1 дек. - 5 дек., 5 дней');
  const done=map({due:'2026-11-20',status:'Готово',closedAt:'2026-11-21T10:00:00Z'});
  assert.equal(done['Приоритет'],'Готово');assert.equal(done['Закрыта'],'21 ноября');assert.ok(!done['Срок'].includes('просрочено'));
  assert.equal(map({status:'В работе',priority:null})['Приоритет'],'Входящие');
});
