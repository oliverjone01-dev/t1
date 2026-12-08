/* GLASS-MEMORY - квиз-смета в блоке «Обсудим ваше изделие».
   Вопросы и тексты - в assets/quiz.json, иконки - в assets/quiz/icons.json.
   Квиз только собирает параметры и подставляет их в существующую форму; форма по-прежнему
   готовит запрос на странице и ничего не отправляет. Без JavaScript видна обычная форма. */
(() => {
  'use strict';
  const d = document;
  const card = d.querySelector('[data-native-form]');
  const form = d.getElementById('request-form');
  const subject = d.getElementById('request-subject');
  const contact = d.getElementById('request-contact');
  const headline = d.querySelector('#contact [data-name="Contact headline"]');
  if (!card || !form || !subject || !headline) return;

  const V = '20261204g';
  const KEY = 'gm-quiz-v2';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const conn = navigator.connection || {};
  const lite = !!conn.saveData || /(^|-)2g$/.test(conn.effectiveType || '');
  const el = (tag, cls, text) => { const n = d.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs) => { const n = d.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); return n; };
  const goal = (name, detail) => {
    /* Цели для аналитики: счётчика на странице пока нет, событие слушается снаружи */
    window.dispatchEvent(new CustomEvent('gm:goal', { detail: { name, ...detail } }));
    if (typeof window.ym === 'function' && window.GM_YM_ID) window.ym(window.GM_YM_ID, 'reachGoal', name, detail);
  };

  let data = null;
  let icons = {};
  /* Состояние: изделие, ответы, номер шага */
  let st = { k: null, help: false, ans: {}, i: 0 };
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* приватный режим */ } };
  const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };

  /* ---------- Иконки: осевые линии из листа GPT, прорисовка пером через pathLength ---------- */
  const ICON = { item: 'stele', shape: 'stele', size: 'ruler', sides: 'panes', base: 'pedestal', portrait: 'portrait', kit: 'composition', when: 'calendar', stand: 'stand', mount: 'mount', material: 'glass', decor: 'brush', length: 'tape', pattern: 'ornament', finish: 'swatch', thick: 'glass', glass: 'glass', extra: 'swatch', kind: 'frame', help: 'question', contact: 'document' };
  const icon = (name, cls = '') => {
    const ic = icons[name];
    const w = el('span', 'm-ic ' + cls); w.setAttribute('aria-hidden', 'true');
    if (!ic) return w;
    const svg = sv('svg', { viewBox: ic.box || '0 0 100 100' });
    if (ic.sw) svg.style.strokeWidth = ic.sw;
    for (const p of ic.d) svg.append(sv('path', { d: p, pathLength: '1' }));
    w.append(svg);
    return w;
  };

  /* ---------- Каркас ---------- */
  const root = el('div', 'm-quiz'); root.id = 'quiz';
  const head = el('div', 'm-q-head');
  const back = el('button', 'm-q-back'); back.type = 'button'; back.setAttribute('aria-label', 'Предыдущий вопрос');
  back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  const count = el('span', 'm-q-count');
  const bar = el('span', 'm-q-bar'); bar.append(el('i'));
  head.append(back, count, bar);

  /* Помощница: видео без звука, подсказка текстом */
  const guide = el('div', 'm-q-guide');
  const ava = el('div', 'm-q-ava');
  const vid = el('video'); vid.muted = true; vid.defaultMuted = true; vid.playsInline = true; vid.setAttribute('playsinline', ''); vid.setAttribute('aria-hidden', 'true'); vid.preload = 'none';
  vid.poster = `assets/quiz/guide.webp?v=${V}`;
  ava.append(vid);
  const tip = el('p', 'm-q-tip');
  guide.append(ava, tip);

  const body = el('div', 'm-q-body');
  const chips = el('p', 'm-q-chips');
  root.append(head, guide, body, chips);

  const est = el('aside', 'm-est'); est.id = 'quiz-est'; est.setAttribute('aria-labelledby', 'm-est-title');
  const status = el('p', 'sr-only'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');

  /* Видео помощницы. Все клипы начинаются и кончаются в одной позе, поэтому склеиваются без шва.
     Реакция на ответ, жест на новом вопросе и два цикла ожидания выбираются из пулов без повторов подряд. */
  const POOLS = {
    idle: ['idle', 'idle2'],
    react: ['nod', 'good', 'smile'],
    ask: ['point', 'left', 'look'],
    size: ['think', 'look'],
    final: ['heart']
  };
  let clip = null, last = {}, queued = null, videoOk = !lite && !reduced, inView = false, greeted = false;
  const pick = pool => {
    const list = POOLS[pool].filter(n => n !== last[pool] && n !== clip);
    const n = (list.length ? list : POOLS[pool])[Math.floor(Math.random() * (list.length || POOLS[pool].length))];
    last[pool] = n; return n;
  };
  const busy = () => clip && !POOLS.idle.includes(clip) && !vid.paused && !vid.ended;
  const playClip = name => {
    if (!videoOk || !inView) return;
    if (clip === name && !vid.paused) return;
    clip = name; queued = null;
    vid.loop = false;
    vid.src = `assets/quiz/guide-${name}.mp4?v=${V}`;
    vid.play().catch(() => { /* автозапуск запрещён: остаётся постер */ });
  };
  const idle = () => playClip(pick('idle'));
  /* Жест к вопросу: если помощница ещё реагирует на ответ, жест идёт следом или пропускается */
  const cue = pool => {
    const n = pick(pool);
    if (busy()) { if (pool === 'final' || Math.random() < .5) queued = n; }
    else playClip(n);
  };
  vid.addEventListener('ended', () => { if (queued) playClip(queued); else idle(); });
  vid.addEventListener('error', () => { videoOk = false; vid.removeAttribute('src'); vid.load(); });
  const say = text => {
    tip.textContent = '';
    if (!text) { guide.hidden = true; return; }
    guide.hidden = false;
    if (reduced) { tip.textContent = text; return; }
    /* Подсказка появляется по словам */
    text.split(' ').forEach((w, i) => { const s = el('span', '', w + ' '); s.style.setProperty('--i', i); tip.append(s); });
    guide.classList.remove('m-q-talk'); void guide.offsetWidth; guide.classList.add('m-q-talk');
  };

  /* ---------- Шаги ---------- */
  const item = () => data.items.find(x => x.k === st.k);
  const shown = s => !s.if || Object.entries(s.if).every(([k, v]) => st.ans[k] === v);
  const steps = () => {
    if (st.help) return [{ id: 'item' }, data.when, { id: 'contact' }];
    const it = item();
    if (!it) return [{ id: 'item' }, { id: 'contact' }];
    return [{ id: 'item' }, ...it.steps.filter(shown), ...(it.kit ? [data.kit] : []), data.when, { id: 'contact' }];
  };

  const unitOf = s => s.fields[0].label.split(', ')[1] || '';
  const sizeText = (s, v) => {
    if (!v || v === data.unknown) return 'подобрать вместе';
    const vals = s.fields.map(f => v[f.id]).filter(Boolean);
    if (!vals.length) return 'подобрать вместе';
    const unit = unitOf(s);
    return vals.join(' × ') + (unit ? ' ' + unit : '');
  };
  const answerText = (s, v) => {
    if (s.kind === 'size') return sizeText(s, v);
    if (s.kind === 'many') return Array.isArray(v) && v.length ? v.map(x => x.charAt(0).toLowerCase() + x.slice(1)).join(', ') : (s.none || data.kit.none).toLowerCase();
    return v === data.unknown ? 'подобрать вместе' : String(v).toLowerCase();
  };
  /* Строки запроса: [подпись, значение, id шага] */
  const lines = () => {
    const out = [];
    if (st.help) out.push(['Изделие', 'нужна помощь с выбором', 'help']);
    const it = item();
    if (it) out.push(['Изделие', it.t, 'item']);
    for (const s of steps()) {
      if (!s.q || st.ans[s.id] === undefined) continue;
      out.push([s.label, answerText(s, st.ans[s.id]), s.id]);
    }
    return out;
  };
  /* ---------- Розничная цена (assets/quiz-price.js) ---------- */
  const PRICED = { memorial: 1, overlay: 1 };
  const price = () => {
    const it = item(), P = window.GMPrice;
    if (st.help || !it || !PRICED[it.k] || !P) return null;
    const a = st.ans, U = data.unknown, sz = a.size;
    if (!sz || sz === U) return null;
    /* Размер хранится строкой с запятой: «62,5». Вне сетки ползунка цену не показываем */
    const num = v => parseFloat(String(v || '').replace(',', '.'));
    const fs = (it.steps.find(x => x.id === 'size') || {}).fields || [];
    const [w, h] = fs.map(f => num(sz[f.id]));
    if (!(fs.length === 2 && fs.every((f, i) => [w, h][i] >= f.min && [w, h][i] <= f.max))) return { out: true };
    const ex = Array.isArray(a.extra) ? a.extra : [];
    const clar = ex.some(t => /^Осветл/.test(t));
    /* «от»: если что-то, влияющее на цену, ещё не выбрано или «Не знаю» */
    let from = false;
    const pickOpt = (id, map, def) => { const v = a[id]; if (!v || v === U) { from = true; return def; } return map(v); };
    if (it.k === 'memorial') {
      const t = pickOpt('thick', v => parseInt(v, 10), 22);
      /* Форма по правилу калькулятора сайта: есть угол 90° со сторонами от 38 см: ×1,4, без прямых углов: ×1,6.
         У арки прямые углы внизу; «Свой контур» показываем «от» по нижнему множителю */
      const straight = h - Math.min(w / 2, h);
      const shape = pickOpt('shape', v => v === 'Прямоугольник' ? 'rect' : v === 'Овал' ? 'curve'
        : v === 'Арка' ? (w >= 38 && straight >= 38 ? 'angle' : 'curve') : (from = true, 'angle'), 'rect');
      const dbl = pickOpt('sides', v => /^Разные/.test(v), false);
      if (a.extra === undefined) from = true;
      return { v: P.stele({ w: w * 10, h: h * 10, t, clar, dbl, white: ex.some(t => /^Белый/.test(t)), shape }), from };
    }
    const glass = pickOpt('glass', v => v === '10 мм' ? '10' : /^Триплекс/.test(v) ? 'tri' : '8', '8');
    const white = pickOpt('mount', v => !/расстоянии/.test(v), false);
    if (a.extra === undefined) from = true;
    return { v: P.overlay({ w: w * 10, h: h * 10, glass, clar, white }), from };
  };
  const rub = n => (Math.round(n / 100) * 100).toLocaleString('ru-RU') + '\u00a0₽';
  const priceText = p => (p.from ? 'от ' : '≈\u00a0') + rub(p.v);
  const priceLabel = () => (st.k === 'memorial' ? 'Цена стелы' : 'Цена накладки');
  const kitOn = () => Array.isArray(st.ans.kit) && st.ans.kit.length > 0;
  const priceNote = () => 'Розничная цена с НДС по калькулятору glass-memory.ru. Без основания, монтажа и доставки' +
    (kitOn() ? ', ' + st.ans.kit.join(' и ').toLowerCase() + ' считаем отдельно' : '') + '. Макет и цветопроба от 2\u00a0000\u00a0₽.';
  const OUT_NOTE = 'Размер вне стандартной сетки: цену рассчитаем в смете.';
  const summary = () => {
    const p = price();
    const pt = p && !p.out ? ` ${priceLabel()}, ориентир: ${priceText(p)} с НДС` + (kitOn() ? ', композиция считается отдельно.' : '.') : '';
    return lines().map(([a, b]) => a === 'Изделие' ? b.charAt(0).toUpperCase() + b.slice(1) : `${a}: ${b}`).join('. ') + '.' +
      pt;
  };

  /* ---------- Панель «Состав запроса» ---------- */
  let prevLines = 0;
  const renderEst = () => {
    est.textContent = '';
    const h = el('h3', 'm-est-title', 'Состав запроса'); h.id = 'm-est-title';
    est.append(h);
    const it0 = item(), p = price();
    if (p && p.out) est.append(el('p', 'm-est-note', OUT_NOTE));
    else if (p) {
      const box = el('div', 'm-est-price'); box.setAttribute('aria-live', 'polite');
      box.append(el('span', 'm-est-price-l', priceLabel()), el('strong', '', priceText(p)), el('small', '', priceNote()));
      est.append(box);
    } else {
      est.append(el('p', 'm-est-note', it0 && PRICED[it0.k] ? 'Укажите размер, и здесь появится розничная цена.' : 'Стоимость рассчитаем по вашим параметрам.'));
    }
    const ls = lines();
    const dl = el('dl', 'm-est-lines');
    if (!ls.length) dl.append(el('div', 'm-est-empty', 'Выберите изделие, и здесь соберётся ваш запрос.'));
    ls.forEach(([a, b, id], n) => {
      const row = el('div'); const dt = el('dt'); dt.append(icon(ICON[id] || 'stele', 'm-ic-s'), el('span', '', a));
      row.append(dt, el('dd', '', b));
      if (n >= prevLines && !reduced) row.classList.add('m-est-new');
      dl.append(row);
    });
    prevLines = ls.length;
    est.append(dl);
    const block = (title, arr) => { if (!arr || !arr.length) return; const w = el('div', 'm-est-block'); w.append(el('h4', '', title)); const ul = el('ul'); arr.forEach(t => ul.append(el('li', '', t))); w.append(ul); est.append(w); };
    const it = item();
    if (it) block('Что входит', it.inc);
    if (it || st.help) { block('Уточним вместе', data.clarify); block('Цена зависит от', data.price); }
    /* Короткая строка для телефона и для экранного диктора */
    chips.textContent = ls.length ? ls.map(([, b]) => b).join(' · ') : '';
    chips.hidden = !ls.length;
  };

  /* ---------- Вопрос ---------- */
  const optButton = (text, on, extra) => {
    const b = el('button', 'm-q-opt' + (extra ? ' ' + extra : '')); b.type = 'button';
    b.setAttribute('aria-pressed', String(!!on));
    b.append(el('span', '', text));
    return b;
  };
  const stagger = parent => [...parent.children].forEach((c, i) => c.style.setProperty('--i', i));
  let lastDir = 1;
  const go = (i, focus = true) => {
    const list = steps();
    lastDir = i >= st.i ? 1 : -1;
    st.i = Math.max(0, Math.min(list.length - 1, i));
    save(); render(focus);
  };
  const next = () => go(st.i + 1);
  const answered = () => { playClip(pick('react')); };

  /* Схема пропорций для ползунка */
  const preview = (s, vals) => {
    const svg = sv('svg', { viewBox: '0 0 220 214', class: 'm-q-prev', 'aria-hidden': 'true' });
    const f = s.fields;
    if (f.length === 1) {
      /* Ограждение: длина по периметру, столбики через ~2 м */
      const len = vals[f[0].id], max = f[0].max, w = 40 + 160 * (len - f[0].min) / (max - f[0].min);
      const x0 = 110 - w / 2, posts = Math.max(2, Math.min(16, Math.round(len / 2) + 1));
      svg.append(sv('path', { d: `M${x0} 120H${x0 + w}`, class: 'm-q-prev-line' }));
      for (let i = 0; i < posts; i++) { const x = x0 + w * i / (posts - 1); svg.append(sv('path', { d: `M${x} 70V140`, class: 'm-q-prev-shape' })); }
      svg.append(sv('path', { d: `M${x0} 160H${x0 + w}M${x0} 154V166M${x0 + w} 154V166`, class: 'm-q-prev-dim' }));
      const t = sv('text', { x: 110, y: 186, 'text-anchor': 'middle' }); t.textContent = `${String(len).replace('.', ',')} м`; svg.append(t);
      return svg;
    }
    const [fa, fb] = f;
    const A = vals[fa.id], B = vals[fb.id];
    const scale = 140 / Math.max(fa.max, fb.max);
    const w = Math.max(14, A * scale), h = Math.max(14, B * scale);
    /* Стелы стоят на каменном основании, остальные изделия рисуем плоско */
    const stele = st.k === 'memorial' || st.k === 'stacked';
    const G = stele ? 160 : 175, x = 100 - w / 2, y = G - h;
    const shape = st.k === 'memorial' ? st.ans.shape : null;
    let d, custom = false;
    if (shape === 'Арка') { const r = Math.min(w / 2, h); d = `M${x} ${G}V${y + r}A${w / 2} ${r} 0 0 1 ${x + w} ${y + r}V${G}Z`; }
    else if (shape === 'Овал') { const ry = h / 2 + 2.5; d = `M${x} ${G + 5 - ry}A${w / 2} ${ry} 0 1 1 ${x + w} ${G + 5 - ry}A${w / 2} ${ry} 0 1 1 ${x} ${G + 5 - ry}Z`; }
    else if (shape === 'Свой контур') { custom = true; d = `M${x} ${G}V${y + h * .42}Q${x + w * .12} ${y + h * .02} ${x + w * .48} ${y + h * .1}Q${x + w * .86} ${y + h * .18} ${x + w} ${y}V${G}Z`; }
    else d = `M${x} ${y}H${x + w}V${G}H${x}Z`;
    svg.append(sv('path', { d, class: 'm-q-prev-shape' + (custom ? ' m-q-prev-free' : '') }));
    if (stele) {
      const bw = w + 28;
      svg.append(sv('path', { d: `M${100 - bw / 2} ${G}H${100 + bw / 2}V${G + 15}H${100 - bw / 2}Z`, class: 'm-q-prev-base' }));
    }
    const yb = (stele ? G + 15 : G) + 12;
    svg.append(sv('path', { d: `M${x} ${yb}H${x + w}M${x} ${yb - 5}V${yb + 5}M${x + w} ${yb - 5}V${yb + 5}`, class: 'm-q-prev-dim' }));
    const xr = x + w + (stele ? 22 : 12);
    svg.append(sv('path', { d: `M${xr} ${y}V${G}M${xr - 5} ${y}H${xr + 5}M${xr - 5} ${G}H${xr + 5}`, class: 'm-q-prev-dim' }));
    const u = unitOf(s);
    const t1 = sv('text', { x: 100, y: yb + 16, 'text-anchor': 'middle' }); t1.textContent = `${A} ${u}`;
    const t2 = sv('text', { x: Math.min(212, xr + 8), y: y + h / 2 + 4, 'text-anchor': 'start' }); t2.textContent = `${B}`;
    svg.append(t1, t2);
    return svg;
  };

  const sizeStep = s => {
    const saved = (st.ans[s.id] && typeof st.ans[s.id] === 'object') ? st.ans[s.id] : {};
    const vals = {};
    for (const f of s.fields) { const n = parseFloat(String(saved[f.id] || '').replace(',', '.')); vals[f.id] = n > 0 ? n : f.def; }
    const wrap = el('div', 'm-q-sz');
    const ctl = el('div', 'm-q-sz-ctl');
    const prevBox = el('div', 'm-q-sz-prev');
    const redraw = () => { prevBox.textContent = ''; prevBox.append(preview(s, vals)); };
    /* Цена в панели пересчитывается при движении ползунка */
    const pack = () => { const val = {}; for (const f of s.fields) val[f.id] = String(vals[f.id]).replace('.', ','); return val; };
    const sync = () => { st.ans[s.id] = pack(); renderEst(); };
    const unit = unitOf(s);
    const rows = s.fields.map(f => {
      const row = el('div', 'm-q-range');
      const lab = el('label', 'm-q-range-top'); const id = 'q-' + s.id + '-' + f.id;
      const name = el('span', '', f.label.split(', ')[0]);
      const num = el('input', 'm-q-num'); num.type = 'number'; num.inputMode = 'decimal'; num.min = f.min; num.max = f.max * 3; num.step = f.step; num.id = id; num.value = vals[f.id];
      lab.htmlFor = id; lab.append(name);
      const out = el('span', 'm-q-range-val'); out.append(num, el('span', 'm-q-unit', unit));
      const top = el('div', 'm-q-range-head'); top.append(lab, out);
      const rng = el('input', 'm-q-slider'); rng.type = 'range'; rng.min = f.min; rng.max = f.max; rng.step = f.step; rng.value = Math.min(f.max, vals[f.id]);
      rng.setAttribute('aria-label', f.label);
      const paint = () => rng.style.setProperty('--p', ((Math.min(f.max, vals[f.id]) - f.min) / (f.max - f.min) * 100) + '%');
      rng.addEventListener('input', () => { vals[f.id] = +rng.value; num.value = rng.value; paint(); redraw(); sync(); });
      num.addEventListener('input', () => { const n = parseFloat(num.value); if (n > 0) { vals[f.id] = n; rng.value = Math.min(f.max, n); paint(); redraw(); sync(); } });
      paint();
      row.append(top, rng);
      ctl.append(row);
      return [f, rng, num];
    });
    if (s.presets) {
      const pr = el('div', 'm-q-presets'); pr.setAttribute('role', 'group'); pr.setAttribute('aria-label', 'Популярные размеры');
      for (const p of s.presets) {
        const b = el('button', 'm-q-preset', p + ' ' + unit); b.type = 'button';
        b.addEventListener('click', () => {
          const [a, c] = p.split(' × ').map(Number);
          [[rows[0], a], [rows[1], c]].forEach(([[f, rng, num], v]) => { vals[f.id] = v; rng.value = v; num.value = v; rng.dispatchEvent(new Event('input')); });
        });
        pr.append(b);
      }
      ctl.append(pr);
    }
    redraw();
    wrap.append(ctl, prevBox);
    const nb = el('button', 'button primary m-q-next', 'Дальше'); nb.type = 'button';
    nb.addEventListener('click', () => {
      st.ans[s.id] = pack(); goal('quiz_step', { step: s.id }); answered(); renderEst(); next();
    });
    const unk = optButton(data.unknown, st.ans[s.id] === data.unknown, 'm-q-muted m-q-wide');
    unk.addEventListener('click', () => { st.ans[s.id] = data.unknown; goal('quiz_step', { step: s.id }); answered(); renderEst(); next(); });
    return [wrap, nb, unk];
  };

  const render = (focus) => {
    const list = steps(), s = list[st.i], total = list.length;
    const final = s.id === 'contact';
    /* Пока изделие не выбрано, число шагов неизвестно: не обещаем «из 2» */
    const known = !!(st.k || st.help);
    count.textContent = known ? `Шаг ${st.i + 1} из ${total}` : 'Шаг 1';
    bar.firstChild.style.width = (known ? (st.i + 1) / total * 100 : 8) + '%';
    back.hidden = st.i === 0;
    card.classList.toggle('m-quiz-final', final);
    body.textContent = '';
    body.classList.remove('m-q-in'); void body.offsetWidth; if (!reduced) body.classList.add('m-q-in');
    body.style.setProperty('--m-dir', lastDir);

    const title = el('h3', 'm-q-title'); title.tabIndex = -1; title.id = 'm-q-title';
    const tRow = el('div', 'm-q-trow');
    const stepIcon = icon(final ? 'document' : (st.help && s.id === 'item' ? 'question' : ICON[s.id] || 'stele'), 'm-ic-step');
    tRow.append(stepIcon, title);
    if (s.id === 'item') {
      title.textContent = data.start.q;
      say(data.start.tip);
      body.append(tRow, el('p', 'm-q-hint', data.start.hint));
      const g = el('div', 'm-q-grid'); g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', 'm-q-title');
      for (const it of data.items) {
        const b = optButton('', st.k === it.k && !st.help, 'm-q-card');
        b.firstChild.remove();
        const img = el('img'); img.src = it.img; img.alt = ''; img.width = 400; img.height = 400; img.loading = 'lazy'; img.decoding = 'async';
        b.append(img, el('span', '', it.t));
        b.addEventListener('click', () => choose(it.k));
        g.append(b);
      }
      stagger(g);
      const help = optButton(data.start.help, st.help, 'm-q-wide');
      help.prepend(icon('question', 'm-ic-s'));
      help.addEventListener('click', () => { st = { k: null, help: true, ans: {}, i: 0 }; goal('quiz_item', { item: 'help' }); answered(); next(); });
      body.append(g, help);
    } else if (final) {
      title.textContent = 'Проверьте и оставьте контакт';
      say(st.help ? data.helpTip : data.contactTip);
      body.append(tRow, el('p', 'm-q-hint', 'Параметры уже подставлены в запрос. Их можно поправить в поле «Что вас интересует».'));
      subject.value = summary().slice(0, 600);
      goal('quiz_contact', { item: st.k || 'help' });
    } else {
      title.textContent = s.q;
      say(s.tip || s.hint);
      body.append(tRow);
      if (s.hint && s.kind !== 'size') body.append(el('p', 'm-q-hint', s.hint));
      if (s.kind === 'one') {
        const g = el('div', 'm-q-list' + (s.pics ? ' m-q-list-pics' : '')); g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', 'm-q-title');
        for (const o of [...s.opts, data.unknown]) {
          const b = optButton(o, st.ans[s.id] === o, o === data.unknown ? 'm-q-muted' : '');
          if (s.pics && s.pics[o]) { const im = el('img'); im.src = `${s.pics[o]}?v=${V}`; im.alt = ''; im.width = 480; im.height = 360; im.loading = 'lazy'; b.prepend(im); b.classList.add('m-q-pic'); }
          b.addEventListener('click', () => {
            st.ans[s.id] = o; goal('quiz_step', { step: s.id }); answered();
            [...g.children].forEach(x => x.setAttribute('aria-pressed', String(x === b)));
            renderEst(); setTimeout(next, reduced ? 0 : 320);
          });
          g.append(b);
        }
        stagger(g);
        body.append(g);
      } else if (s.kind === 'many') {
        const cur = new Set(Array.isArray(st.ans[s.id]) ? st.ans[s.id] : []);
        const g = el('div', 'm-q-list'); g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', 'm-q-title');
        for (const o of s.opts) {
          const b = optButton(o, cur.has(o), 'm-q-check');
          b.addEventListener('click', () => { cur.has(o) ? cur.delete(o) : cur.add(o); b.setAttribute('aria-pressed', String(cur.has(o))); st.ans[s.id] = [...cur]; save(); renderEst(); });
          g.append(b);
        }
        stagger(g);
        const nb = el('button', 'button primary m-q-next', 'Дальше'); nb.type = 'button';
        nb.addEventListener('click', () => { st.ans[s.id] = [...cur]; goal('quiz_step', { step: s.id }); answered(); next(); });
        body.append(g, nb);
      } else if (s.kind === 'size') {
        body.append(...sizeStep(s));
      }
    }
    renderEst();
    status.textContent = `${count.textContent}. ${title.textContent}`;
    if (focus) {
      cue(final ? 'final' : s.kind === 'size' ? 'size' : 'ask');
      if (final) { (contact || title).focus({ preventScroll: true }); }
      else title.focus({ preventScroll: true });
      const top = root.getBoundingClientRect().top;
      if (top < 80 || top > innerHeight * .6) root.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const choose = k => {
    if (st.k !== k) st = { k, help: false, ans: {}, i: 0 };
    st.help = false;
    goal('quiz_item', { item: k });
    answered();
    go(1);
  };

  back.addEventListener('click', () => go(st.i - 1));

  /* ---------- Контакт: телефон или почта, маска +7 ---------- */
  const contactSwitch = () => {
    if (!contact || form.querySelector('.m-q-ctype')) return;
    const label = contact.closest('label');
    const txt = [...label.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
    const sw = el('div', 'm-q-ctype'); sw.setAttribute('role', 'radiogroup'); sw.setAttribute('aria-label', 'Способ связи');
    const mk = (mode, text, ic) => {
      const b = el('button', 'm-q-ctab'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.mode = mode;
      b.append(icon(ic, 'm-ic-s'), el('span', '', text));
      return b;
    };
    const bTel = mk('tel', 'Телефон', 'phone'), bMail = mk('email', 'Email', 'mail');
    sw.append(bTel, bMail);
    label.before(sw);
    const fmt = digits => {
      let x = digits.replace(/\D/g, '');
      if (!x) return '';
      if (x[0] === '8') x = '7' + x.slice(1);
      if (x[0] !== '7') x = '7' + x;
      x = x.slice(0, 11);
      const p = [x.slice(1, 4), x.slice(4, 7), x.slice(7, 9), x.slice(9, 11)];
      let out = '+7';
      if (p[0]) out += ' (' + p[0] + (p[0].length === 3 ? ')' : '');
      if (p[1]) out += ' ' + p[1];
      if (p[2]) out += '-' + p[2];
      if (p[3]) out += '-' + p[3];
      return out;
    };
    let mode = 'tel', own = false;
    const set = (m, focus, keep) => {
      mode = m;
      [bTel, bMail].forEach(b => { const on = b.dataset.mode === m; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
      sw.style.setProperty('--x', m === 'tel' ? '0%' : '100%');
      const v = contact.value.trim();
      if (m === 'tel') {
        contact.type = 'tel'; contact.inputMode = 'tel'; contact.autocomplete = 'tel'; contact.placeholder = '+7 (___) ___-__-__';
        if (txt) txt.textContent = 'Телефон *';
        if (v.includes('@')) contact.value = ''; else contact.value = fmt(v);
      } else {
        contact.type = 'email'; contact.inputMode = 'email'; contact.autocomplete = 'email'; contact.placeholder = 'name@mail.ru';
        if (txt) txt.textContent = 'Email *';
        if (!keep && !v.includes('@')) contact.value = '';
      }
      if (focus) contact.focus();
    };
    [bTel, bMail].forEach(b => b.addEventListener('click', () => set(b.dataset.mode, true)));
    sw.addEventListener('keydown', e => {
      if (!/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
      e.preventDefault(); const m = mode === 'tel' ? 'email' : 'tel'; set(m, false); (m === 'tel' ? bTel : bMail).focus();
    });
    contact.addEventListener('keydown', e => {
      if (mode !== 'tel' || e.key !== 'Backspace') return;
      const { selectionStart: a, selectionEnd: b, value } = contact;
      if (a !== b || a !== value.length) return;
      /* Стираем цифру, а не скобку или дефис */
      e.preventDefault();
      const digits = value.replace(/\D/g, '').slice(0, -1);
      contact.value = digits.length > 1 ? fmt(digits) : '';
      own = true; contact.dispatchEvent(new Event('input', { bubbles: true })); own = false;
    });
    contact.addEventListener('input', e => {
      if (mode !== 'tel' || own) return;
      const v = contact.value;
      if (/[a-zа-я@]/i.test(v)) { set('email', false, true); return; }
      const atEnd = contact.selectionStart === v.length;
      contact.value = fmt(v);
      if (atEnd) contact.setSelectionRange(contact.value.length, contact.value.length);
    });
    set(contact.value.includes('@') ? 'email' : 'tel', false);
  };

  /* ---------- Экран «Запрос подготовлен» ---------- */
  const result = d.getElementById('request-result');
  const decorateResult = () => {
    if (!result || result.hidden) return;
    result.classList.add('m-res-on');
    const it = item();
    const ls = lines().filter(([a]) => a !== 'Изделие');
    /* Шапка: существующие заголовок и текст переезжают в тёмную полосу, фото изделия справа */
    let top = result.querySelector('.m-res-top');
    if (!top) {
      top = el('div', 'm-res-top');
      const txt = el('div', 'm-res-top-txt');
      txt.append(icon('document', 'm-ic-res'));
      [...result.children].filter(n => n.matches('.eyebrow, h3, p:not(.form-note)')).forEach(n => txt.append(n));
      top.append(txt, el('div', 'm-res-pic'));
      result.prepend(top);
      /* Кнопки в один ряд */
      const act = el('div', 'm-res-act');
      const dl = d.getElementById('download-request'), ed = d.getElementById('edit-request');
      if (dl && ed) { dl.before(act); act.append(dl, ed); const note = result.querySelector('.form-note'); if (note) act.after(note); }
    }
    const pic = top.querySelector('.m-res-pic'); pic.textContent = '';
    if (it) { const img = el('img'); img.src = it.img; img.alt = ''; img.width = 400; img.height = 400; pic.append(img); }
    else pic.append(icon('question', 'm-ic-big'));
    const name = el('p', 'm-res-name', it ? it.t : 'Поможем с выбором');
    top.querySelector('.m-res-name')?.remove();
    top.querySelector('.m-res-top-txt h3').after(name);

    result.querySelector('.m-res')?.remove();
    const box = el('div', 'm-res');
    /* Паспорт изделия: один лист, строки подпись-значение */
    const sheet = el('section', 'm-res-sheet'); sheet.setAttribute('aria-label', 'Параметры запроса');
    const sh = el('div', 'm-res-sheet-h');
    sh.append(el('h4', '', 'Параметры'));
    const dlist = el('dl', 'm-res-rows');
    const row = (ic, a, b, n) => {
      const r = el('div'); r.style.setProperty('--i', n);
      const dt = el('dt'); dt.append(icon(ic, 'm-ic-s'), el('span', '', a));
      r.append(dt, el('dd', '', b)); dlist.append(r);
    };
    ls.forEach(([a, b, id], n) => row(ICON[id] || 'stele', a, b, n));
    const c = contact ? contact.value.trim() : '';
    if (c) row(c.includes('@') ? 'mail' : 'phone', 'Контакт', c, ls.length);
    sheet.append(sh, dlist);
    const pr = price();
    if (pr && !pr.out) {
      const pb = el('div', 'm-res-price');
      pb.append(el('span', '', priceLabel()), el('strong', '', priceText(pr)), el('small', '', priceNote()));
      sheet.append(pb);
    }
    /* Что дальше: шкала из четырёх шагов */
    const nx = el('section', 'm-res-steps'); nx.setAttribute('aria-label', 'Что дальше');
    nx.append(el('h4', 'm-res-h', 'Что дальше'));
    const ol = el('ol', 'm-res-next');
    const printed = it && (it.inc || []).some(t => /600/.test(t));
    [['call', 'Свяжемся', 'и уточним детали'], ['pin', 'Согласуем размеры', 'при необходимости измерим на месте'],
     [printed ? 'kiln' : 'shield', 'Изготовим', printed ? 'печать с обжигом при 600 °C' : 'по согласованному макету'],
     ['truck', 'Обсудим перевозку', 'и монтаж']].forEach(([ic, t, sub], n) => {
      const li = el('li'); li.style.setProperty('--i', n);
      const dot = el('span', 'm-res-dot'); dot.append(icon(ic, 'm-ic-m'));
      const tx = el('span', 'm-res-tx'); tx.append(el('strong', '', t), el('span', '', sub));
      li.append(dot, tx); ol.append(li);
    });
    nx.append(ol);
    const gd = el('div', 'm-res-guide');
    const gi = el('img'); gi.src = vid.poster; gi.alt = ''; gi.width = 240; gi.height = 320;
    gd.append(gi, el('p', 'm-q-tip', 'Запрос собран. Сохраните его или нажмите «Изменить данные», если хотите что-то поправить.'));
    box.append(sheet, nx, gd);
    top.after(box);
  };
  if (result) new MutationObserver(() => {
    if (!result.hidden) { goal('request_ready', { item: st.k || 'help' }); if (data) decorateResult(); }
  }).observe(result, { attributes: true, attributeFilter: ['hidden'] });

  /* Кнопки «Обсудить …» и карточки каталога выбирают изделие в квизе */
  const fromSubject = text => {
    if (!data || !text) return null;
    const it = data.items.find(x => new RegExp(x.match, 'i').test(text));
    return it ? it.k : null;
  };
  d.addEventListener('click', e => {
    const a = e.target.closest('[data-subject]');
    if (!a || !data || root.contains(a)) return;
    const k = fromSubject(a.dataset.subject);
    if (k && k !== st.k) { st = { k, help: false, ans: {}, i: 1 }; save(); render(false); }
    else if (!k && /Пока выбираю|Изделие GLASS/i.test(a.dataset.subject) && !st.k) { st = { k: null, help: false, ans: {}, i: 0 }; save(); render(false); }
  });

  const iconsReq = fetch(`assets/quiz/icons.json?v=${V}`).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  fetch(`assets/quiz.json?v=${V}`, { cache: 'no-cache' }).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(async json => {
    data = json;
    icons = await iconsReq;
    const saved = load();
    if (saved && (saved.k === null || data.items.some(x => x.k === saved.k))) st = { ...st, ...saved };
    if (st.i >= steps().length) st.i = 0;
    card.prepend(root); card.append(status);
    const narrow = matchMedia('(max-width: 1023px)');
    const place = () => {
      card.style.gridColumnStart = narrow.matches ? '' : '1';
      est.style.marginTop = '0';
      if (narrow.matches) card.before(est);
      else card.after(est);
    };
    place(); narrow.addEventListener('change', place);
    card.classList.add('m-quiz-on');
    contactSwitch();
    render(false);
    /* Видео помощницы грузим, только когда квиз на экране */
    new IntersectionObserver(es => {
      inView = es[0].isIntersecting;
      if (!inView) { vid.pause(); return; }
      if (!greeted) { greeted = true; playClip('wave'); } else if (vid.paused) idle();
    }, { threshold: .2 }).observe(root);
    goal('quiz_open', {});
  }).catch(() => { /* нет данных - остаётся обычная форма */ });
})();
