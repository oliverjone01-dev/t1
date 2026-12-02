import test from 'node:test';
import assert from 'node:assert/strict';
import {shortcutTargets,KEY_HINTS} from '../public/speed-keys.mjs';
test('keys map to the same targets as the dock: quadrants, inbox and deadlines',()=>{
  const k=shortcutTargets('2026-12-02');
  assert.deepEqual([k.Digit1.value,k.Digit2.value,k.Digit3.value,k.Digit4.value,k.KeyI.value],['do','plan','delegate','later','']);
  assert.deepEqual([k.KeyT.value,k.KeyN.value,k.KeyW.value,k.KeyM.value],['2026-12-02','2026-12-03','2026-12-06','2026-12-31']);
  const sunday=shortcutTargets('2026-12-06');assert.equal(sunday.KeyW,null);
  for(const code of Object.keys(k))assert.ok(KEY_HINTS[code],code);
});
