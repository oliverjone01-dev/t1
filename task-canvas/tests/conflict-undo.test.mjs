import test from 'node:test';
import assert from 'node:assert/strict';
import {SyncEngine} from '../public/sync-engine.mjs';
import {validateBoard} from '../public/model.mjs';
import {revertRecord} from '../public/undo-model.mjs';
import {applyDock} from '../public/dock-model.mjs';

// Feniks F1 (2026-12-03): a dock move, a parallel date change in the sheet, then «Отменить».
// The conflict dialog must show what «Предложенная версия» really writes, and a choice made
// on an outdated dialog must not be applied.
const clone = v => structuredClone(v);
const X = validateBoard([{id: 'x', title: 'Задача X', status: 'В работе', start: '2026-12-01', due: '2026-12-05', owner: 'Иван'}])[0];
const board = t => ({tasks: [clone(t)], owners: []});
const dates = t => ({start: t.start, due: t.due});

async function conflictAfterUndo() {
  const before = board(X);
  const after = {tasks: applyDock(before.tasks, ['x'], {field: 'due', value: '2026-12-10'}), owners: []};
  let here = clone(after), there = board({...X, start: '2026-12-02', due: '2026-12-08'});
  const writes = [];
  const api = {
    async read() { return {board: clone(there)} },
    async write(snapshot, ws) {
      for (const w of ws) { writes.push(clone(w)); there.tasks = there.tasks.filter(t => t.id !== w.id); if (w.task) there.tasks.push(clone(w.task)) }
    },
  };
  const engine = new SyncEngine({api, getLocal: () => here, apply: b => { here = clone(b) },
    cache: {enabled: true, base: before}, schedule: () => 0, cancel: () => {}});
  await engine.connect();
  assert.ok(engine.conflicts.length, 'parallel date change must be a conflict');
  const shownBeforeUndo = clone(engine.liveConflicts());
  const r = revertRecord(clone(here), {before: clone(before), after: clone(after)});
  here = {tasks: validateBoard(r.tasks), owners: r.owners};
  await engine.flush();
  return {engine, writes, shownBeforeUndo, get here() { return here }, get there() { return there }, set here(v) { here = v }};
}

test('the conflict dialog shows the dates that «Предложенная версия» will write after an undo', async () => {
  const h = await conflictAfterUndo();
  const shown = Object.fromEntries(h.engine.liveConflicts().map(c => [c.field, c.local]));
  assert.deepEqual(shown, dates(h.here.tasks[0]));
  assert.deepEqual(shown, {start: '2026-12-01', due: '2026-12-05'});
  const review = h.engine.liveConflicts();
  const result = h.engine.resolve(Object.fromEntries(review.map((c, i) => [i, 'local'])), review);
  assert.equal(result?.stale, undefined);
  await h.engine.flush();
  assert.deepEqual(dates(h.there.tasks[0]), shown, 'the sheet gets exactly what the dialog showed');
});

test('a choice made on a dialog opened before the undo is refused as stale and writes nothing', async () => {
  const h = await conflictAfterUndo();
  const old = h.shownBeforeUndo;
  assert.notDeepEqual(old.map(c => c.local), h.engine.liveConflicts().map(c => c.local));
  const writes = h.writes.length;
  assert.deepEqual(h.engine.resolve(Object.fromEntries(old.map((c, i) => [i, 'local'])), old), {stale: true});
  assert.ok(h.engine.conflicts.length, 'conflicts stay open for a fresh comparison');
  await h.engine.flush();
  assert.equal(h.writes.length, writes);
  assert.deepEqual(dates(h.there.tasks[0]), {start: '2026-12-02', due: '2026-12-08'}, 'the colleague version is untouched');
});

test('choosing the shared version after an undo keeps the colleague dates', async () => {
  const h = await conflictAfterUndo();
  const review = h.engine.liveConflicts();
  h.engine.resolve(Object.fromEntries(review.map((c, i) => [i, 'remote'])), review);
  await h.engine.flush();
  assert.deepEqual(dates(h.here.tasks[0]), {start: '2026-12-02', due: '2026-12-08'});
  assert.deepEqual(dates(h.there.tasks[0]), {start: '2026-12-02', due: '2026-12-08'});
});

test('a task removed here after a field conflict shows as removed, not as an empty field', async () => {
  const h = await conflictAfterUndo();
  h.here = {tasks: [], owners: []};
  assert.ok(h.engine.liveConflicts().every(c => c.local === null));
});

test('the conflict dialog is fed by liveConflicts, otherwise every choice after an undo is refused as stale', async () => {
  const {readFile} = await import('node:fs/promises');
  const app = await readFile(new URL('../public/app.mjs', import.meta.url), 'utf8');
  const open = app.slice(app.indexOf('function openConflicts('), app.indexOf('$("#cloud-conflicts").onclick'));
  assert.match(open, /conflictReview = structuredClone\(cloudEngine\.liveConflicts\?\.\(\) \?\? cloudEngine\.conflicts\)/);
  assert.match(app, /cloudEngine\.resolve\(choices, conflictReview\)/);
});
