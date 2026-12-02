import { validateBoard } from './model.mjs?rev=20261203-conflict-24';
export function dataSignature(state) {
  return JSON.stringify({tasks: validateBoard(state), owners: Array.isArray(state?.owners) ? state.owners : []});
}
export function writeBoard(storage, key, state, expectedSignature) {
  try {
    const raw = storage.getItem(key);
    if (dataSignature(raw ? JSON.parse(raw) : {tasks:[],owners:[]}) !== expectedSignature) return {ok:false, reason:'conflict'};
    const signature = dataSignature(state);
    storage.setItem(key, JSON.stringify(state));
    return {ok:true, signature};
  } catch (error) { return {ok:false, reason:'storage', message:error.message}; }
}

export function recoverBoard(storage, key, expectedRaw, state) {
  const signature = dataSignature(state);
  const raw = storage.getItem(key);
  if (raw == null || raw !== expectedRaw)
    throw new Error('Локальная копия изменилась. Обновите страницу и проверьте её снова.');
  const backupKey = key + '.recovery.' + new Date().toISOString();
  storage.setItem(backupKey, raw);
  if (storage.getItem(backupKey) !== raw || storage.getItem(key) !== raw)
    throw new Error('Не удалось подтвердить резервную копию. Восстановление остановлено.');
  storage.setItem(key, JSON.stringify(state));
  return signature;
}
