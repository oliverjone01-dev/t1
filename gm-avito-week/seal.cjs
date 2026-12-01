#!/usr/bin/env node
/* «Неделя собственника»: запечатанная копия страницы под паролем.

   GMW_PW=... node seal.cjs [папка_вывода]      (по умолчанию dist/)

   Берёт public/index.html и public/data.js, шифрует данные (gzip + AES-256-GCM, ключ PBKDF2 250 000,
   та же схема и нормализация пароля, что на сайте ОП ГМ) и пишет index.html с формой входа.
   Код страницы до входа не выполняется: он лежит как текст и запускается после расшифровки.
   Пароль задаётся только переменной окружения, в файлы и историю он не попадает. */
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const PW = process.env.GMW_PW; if(!PW){ console.error('Нужна переменная GMW_PW'); process.exit(1); }
const normPw = x => x.normalize('NFC').trim().toLowerCase().replace(/ё/g, 'е').replace(/[\s_]+/g, '-');
if(normPw(PW).length < 10){ console.error('Пароль короче 10 символов: слишком слабый для страницы в открытом интернете'); process.exit(1); }
const GATE = `<div id="gate" style="min-height:100vh;display:grid;place-items:center;padding:16px;background:var(--bg)">
  <section class="ks-card" style="max-width:420px;width:100%">
    <div class="ks-brand-mark" style="background:#00804D"><svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 15l4-5 3 3 4-6 3 4"/></svg></div>
    <h1 class="ks-h1" style="margin-top:12px">Неделя собственника</h1>
    <p class="ks-page-sub">Канал Авито GLASS MEMORY. Доступ по паролю.</p>
    <form id="gateForm" style="display:grid;gap:12px;margin-top:16px">
      <label class="ks-field"><span class="ks-field-label">Пароль</span>
        <input class="ks-input" type="password" id="pw" autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false" autofocus></label>
      <button type="submit" class="ks-btn ks-btn--primary" id="gateBtn">Войти</button>
      <div id="gateErr" role="alert" style="color:var(--crit);min-height:1.2em"></div>
    </form>
    <p class="ks-muted" style="font-size:var(--fs-caption);margin-top:8px">Данные зашифрованы и расшифровываются в браузере после ввода пароля. Не пересылайте ссылку и пароль за пределы руководства.</p>
  </section>
</div>`;
const GATE_JS = `
KS.theme.init();
const normPw = x => x.normalize('NFC').trim().toLowerCase().replace(/ё/g, 'е').replace(/[\\s_]+/g, '-');
async function decryptData(pw){
  const E = window.GMW_ENC, b = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const bk = await crypto.subtle.importKey('raw', new TextEncoder().encode(normPw(pw)), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name:'PBKDF2', salt:b(E.salt), iterations:E.iter, hash:'SHA-256' }, bk, { name:'AES-GCM', length:256 }, false, ['decrypt']);
  const u = new Uint8Array(await crypto.subtle.decrypt({ name:'AES-GCM', iv:b(E.iv) }, key, b(E.ct)));
  return JSON.parse(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
document.getElementById('gateForm').addEventListener('submit', async e => {
  e.preventDefault();
  const pw = document.getElementById('pw'), btn = document.getElementById('gateBtn'), err = document.getElementById('gateErr');
  err.textContent = ''; btn.disabled = true; btn.textContent = 'Расшифровка...';
  try{ window.GMW = await decryptData(pw.value); }
  catch(ex){ err.textContent = 'Неверный пароль'; pw.value = ''; btn.disabled = false; btn.textContent = 'Войти'; pw.focus(); return; }
  document.getElementById('gate').remove(); document.getElementById('app').hidden = false;
  const s = document.createElement('script'); s.textContent = document.getElementById('appsrc').textContent; document.body.appendChild(s);
});`;
const PUB = path.join(__dirname, 'public'), OUT = path.resolve(process.argv[2] || path.join(__dirname, 'dist'));

const src = fs.readFileSync(path.join(PUB, 'data.js'), 'utf8');
const m = src.match(/^window\.GMW = (\{.*\});?\s*$/s); if(!m) throw new Error('data.js: неожиданный формат');
const D = JSON.parse(m[1]);
const plain = zlib.gzipSync(Buffer.from(JSON.stringify(D), 'utf8'), { level: 9 });
const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), key = crypto.pbkdf2Sync(normPw(PW), salt, 250000, 32, 'sha256');
const c = crypto.createCipheriv('aes-256-gcm', key, iv), ct = Buffer.concat([c.update(plain), c.final(), c.getAuthTag()]);
const ENC = JSON.stringify({ salt: salt.toString('base64'), iv: iv.toString('base64'), ct: ct.toString('base64'), iter: 250000 });

let html = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
const parts = html.split('<script>'); if(parts.length !== 2) throw new Error('index.html: ожидался один встроенный <script>');
const [appCode, tail] = parts[1].split('</script>\n</body>'); if(tail === undefined) throw new Error('index.html: скрипт страницы не в конце body');
if(!html.includes('<script src="data.js"></script>')) throw new Error('index.html: нет подключения data.js');
const robots = '<meta name="robots" content="noindex,nofollow">\n';
html = parts[0].replace('<meta charset="utf-8">\n', '<meta charset="utf-8">\n' + robots)
  .replace('<script src="data.js"></script>\n', '')
  .replace('<div class="ks-app">', GATE + '\n<div class="ks-app" id="app" hidden>')
  + '<script type="text/plain" id="appsrc">' + appCode.replace(/<\/script/gi, '<\\/script') + '</script>\n'
  + '<script>window.GMW_ENC=' + ENC + ';</script>\n<script>' + GATE_JS + '</script>\n</body>' + tail;

/* проверки: данных в открытом виде нет, ключевые части на месте */
const bad = ['window.GMW = {', '"agg"', '"periods"', 'data.js'].filter(s => html.includes(s));
if(bad.length) throw new Error('в выходе остались открытые данные: ' + bad.join(', '));
for(const s of ['id="gate"', 'id="appsrc"', 'window.GMW_ENC=', 'noindex']) if(!html.includes(s)) throw new Error('нет ' + s);
/* контрольная расшифровка тем же путём, что в браузере */
const E = JSON.parse(ENC), k2 = crypto.pbkdf2Sync(normPw(PW), Buffer.from(E.salt, 'base64'), E.iter, 32, 'sha256');
const all = Buffer.from(E.ct, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', k2, Buffer.from(E.iv, 'base64'));
d.setAuthTag(all.subarray(all.length - 16));
const back = JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(all.subarray(0, all.length - 16)), d.final()])).toString('utf8'));
if(JSON.stringify(back) !== JSON.stringify(D)) throw new Error('контрольная расшифровка не совпала');

fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
fs.cpSync(path.join(PUB, 'kontur-ds'), path.join(OUT, 'kontur-ds'), { recursive: true });
console.log('готово:', path.join(OUT, 'index.html'), html.length, 'байт, данные от', D.built, 'по', D.last);
