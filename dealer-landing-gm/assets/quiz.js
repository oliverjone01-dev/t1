/* GLASS-MEMORY - квиз-смета в блоке «Обсудим ваше изделие».
   Вопросы и тексты - в assets/quiz.json. Квиз только собирает параметры и подставляет их
   в существующую форму; форма по-прежнему готовит запрос на странице и ничего не отправляет.
   Без JavaScript видна обычная форма. */
(() => {
  'use strict';
  const d = document;
  const card = d.querySelector('[data-native-form]');
  const form = d.getElementById('request-form');
  const subject = d.getElementById('request-subject');
  const headline = d.querySelector('#contact [data-name="Contact headline"]');
  if (!card || !form || !subject || !headline) return;

  const KEY = 'gm-quiz-v1';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const el = (tag, cls, text) => { const n = d.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const goal = (name, detail) => {
    /* Цели для аналитики: счётчика на странице пока нет, событие слушается снаружи */
    window.dispatchEvent(new CustomEvent('gm:goal', { detail: { name, ...detail } }));
    if (typeof window.ym === 'function' && window.GM_YM_ID) window.ym(window.GM_YM_ID, 'reachGoal', name, detail);
  };

  let data = null;
  /* Состояние: изделие, ответы, номер шага */
  let st = { k: null, help: false, ans: {}, i: 0 };
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* приватный режим */ } };
  const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };

  /* ---------- Каркас ---------- */
  const root = el('div', 'm-quiz'); root.id = 'quiz';
  const head = el('div', 'm-q-head');
  const back = el('button', 'm-q-back'); back.type = 'button'; back.setAttribute('aria-label', 'Предыдущий вопрос');
  back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  const count = el('span', 'm-q-count');
  const bar = el('span', 'm-q-bar'); bar.append(el('i'));
  head.append(back, count, bar);
  const body = el('div', 'm-q-body');
  const chips = el('p', 'm-q-chips');
  root.append(head, body, chips);

  const est = el('aside', 'm-est'); est.id = 'quiz-est'; est.setAttribute('aria-labelledby', 'm-est-title');
  const status = el('p', 'sr-only'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');

  /* ---------- Шаги ---------- */
  const item = () => data.items.find(x => x.k === st.k);
  const shown = s => !s.if || Object.entries(s.if).every(([k, v]) => st.ans[k] === v);
  const steps = () => {
    if (st.help) return [{ id: 'item' }, data.when, { id: 'contact' }];
    const it = item();
    if (!it) return [{ id: 'item' }, { id: 'contact' }];
    return [{ id: 'item' }, ...it.steps.filter(shown), ...(it.kit ? [data.kit] : []), data.when, { id: 'contact' }];
  };

  const sizeText = (s, v) => {
    if (!v || v === data.unknown) return 'подобрать вместе';
    const vals = s.fields.map(f => v[f.id]).filter(Boolean);
    if (!vals.length) return 'подобрать вместе';
    const unit = s.fields[0].label.split(', ')[1] || '';
    return vals.join(' × ') + (unit ? ' ' + unit : '');
  };
  const answerText = (s, v) => {
    if (s.kind === 'size') return sizeText(s, v);
    if (s.kind === 'many') return Array.isArray(v) && v.length ? v.join(', ').toLowerCase() : data.kit.none.toLowerCase();
    return v === data.unknown ? 'подобрать вместе' : String(v).toLowerCase();
  };
  const lines = () => {
    const out = [];
    if (st.help) out.push(['Изделие', 'нужна помощь с выбором']);
    const it = item();
    if (it) out.push(['Изделие', it.t]);
    for (const s of steps()) {
      if (!s.q || st.ans[s.id] === undefined) continue;
      out.push([s.label, answerText(s, st.ans[s.id])]);
    }
    return out;
  };
  const summary = () => lines().map(([a, b]) => a === 'Изделие' ? b.charAt(0).toUpperCase() + b.slice(1) : `${a}: ${b}`).join('. ') + '.';

  /* ---------- Панель «Состав запроса» ---------- */
  const renderEst = () => {
    est.textContent = '';
    const h = el('h3', 'm-est-title', 'Состав запроса'); h.id = 'm-est-title';
    const note = el('p', 'm-est-note', 'Без цен: стоимость рассчитаем по вашим параметрам.');
    est.append(h, note);
    const ls = lines();
    const dl = el('dl', 'm-est-lines');
    if (!ls.length) dl.append(el('div', 'm-est-empty', 'Выберите изделие, и здесь соберётся ваш запрос.'));
    for (const [a, b] of ls) { const row = el('div'); row.append(el('dt', '', a), el('dd', '', b)); dl.append(row); }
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
  let lastDir = 1;
  const go = (i, focus = true) => {
    const list = steps();
    lastDir = i >= st.i ? 1 : -1;
    st.i = Math.max(0, Math.min(list.length - 1, i));
    save(); render(focus);
  };
  const next = () => go(st.i + 1);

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
    if (s.id === 'item') {
      title.textContent = data.start.q;
      body.append(title, el('p', 'm-q-hint', data.start.hint));
      const g = el('div', 'm-q-grid'); g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', 'm-q-title');
      for (const it of data.items) {
        const b = optButton('', st.k === it.k && !st.help, 'm-q-card');
        b.firstChild.remove();
        const img = el('img'); img.src = it.img; img.alt = ''; img.width = 400; img.height = 400; img.loading = 'lazy'; img.decoding = 'async';
        b.append(img, el('span', '', it.t));
        b.addEventListener('click', () => choose(it.k));
        g.append(b);
      }
      const help = optButton(data.start.help, st.help, 'm-q-wide');
      help.addEventListener('click', () => { st = { k: null, help: true, ans: {}, i: 0 }; goal('quiz_item', { item: 'help' }); next(); });
      body.append(g, help);
    } else if (final) {
      title.textContent = 'Проверьте и оставьте контакт';
      body.append(title, el('p', 'm-q-hint', 'Параметры уже подставлены в запрос. Их можно поправить в поле «Что вас интересует».'));
      subject.value = summary().slice(0, 600);
      goal('quiz_contact', { item: st.k || 'help' });
    } else {
      title.textContent = s.q;
      body.append(title);
      if (s.hint) body.append(el('p', 'm-q-hint', s.hint));
      if (s.kind === 'one') {
        const g = el('div', 'm-q-list'); g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', 'm-q-title');
        for (const o of [...s.opts, data.unknown]) {
          const b = optButton(o, st.ans[s.id] === o, o === data.unknown ? 'm-q-muted' : '');
          b.addEventListener('click', () => { st.ans[s.id] = o; goal('quiz_step', { step: s.id }); setTimeout(next, reduced ? 0 : 180); renderEst(); [...g.children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
          g.append(b);
        }
        body.append(g);
      } else if (s.kind === 'many') {
        const cur = new Set(Array.isArray(st.ans[s.id]) ? st.ans[s.id] : []);
        const g = el('div', 'm-q-list'); g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', 'm-q-title');
        for (const o of s.opts) {
          const b = optButton(o, cur.has(o), 'm-q-check');
          b.addEventListener('click', () => { cur.has(o) ? cur.delete(o) : cur.add(o); b.setAttribute('aria-pressed', String(cur.has(o))); st.ans[s.id] = [...cur]; save(); renderEst(); });
          g.append(b);
        }
        const nb = el('button', 'button primary m-q-next', 'Дальше'); nb.type = 'button';
        nb.addEventListener('click', () => { st.ans[s.id] = [...cur]; goal('quiz_step', { step: s.id }); next(); });
        body.append(g, nb);
      } else if (s.kind === 'size') {
        const v = (st.ans[s.id] && typeof st.ans[s.id] === 'object') ? st.ans[s.id] : {};
        const row = el('div', 'm-q-size');
        const inputs = s.fields.map(f => {
          const lab = el('label', 'field m-q-field'); lab.append(f.label);
          const inp = el('input'); inp.type = 'number'; inp.inputMode = 'decimal'; inp.min = '1'; inp.step = 'any'; inp.value = v[f.id] || ''; inp.name = 'quiz-' + f.id;
          lab.append(inp); row.append(lab); return [f.id, inp];
        });
        const nb = el('button', 'button primary m-q-next', 'Дальше'); nb.type = 'button';
        nb.addEventListener('click', () => {
          const val = {}; inputs.forEach(([id, inp]) => { const n = parseFloat(String(inp.value).replace(',', '.')); if (n > 0) val[id] = String(n).replace('.', ','); });
          st.ans[s.id] = Object.keys(val).length ? val : data.unknown; goal('quiz_step', { step: s.id }); renderEst(); next();
        });
        const unk = optButton(data.unknown, st.ans[s.id] === data.unknown, 'm-q-muted m-q-wide');
        unk.addEventListener('click', () => { st.ans[s.id] = data.unknown; goal('quiz_step', { step: s.id }); renderEst(); next(); });
        body.append(row, nb, unk);
      }
    }
    renderEst();
    status.textContent = `${count.textContent}. ${title.textContent}`;
    if (focus) {
      if (final) { (d.getElementById('request-contact') || title).focus({ preventScroll: true }); }
      else title.focus({ preventScroll: true });
      const top = root.getBoundingClientRect().top;
      if (top < 80 || top > innerHeight * .6) root.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const choose = k => {
    if (st.k !== k) st = { k, help: false, ans: {}, i: 0 };
    st.help = false;
    goal('quiz_item', { item: k });
    go(1);
  };

  back.addEventListener('click', () => go(st.i - 1));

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

  /* Запрос подготовлен: цель и возврат к началу по «Изменить данные» не ломаем */
  const result = d.getElementById('request-result');
  if (result) new MutationObserver(() => { if (!result.hidden) goal('request_ready', { item: st.k || 'help' }); }).observe(result, { attributes: true, attributeFilter: ['hidden'] });

  fetch('assets/quiz.json?v=20261204', { cache: 'no-cache' }).then(r => r.ok ? r.json() : Promise.reject(r.status)).then(json => {
    data = json;
    const saved = load();
    if (saved && (saved.k === null || data.items.some(x => x.k === saved.k))) st = { ...st, ...saved };
    if (st.i >= steps().length) st.i = 0;
    card.prepend(root); card.append(status);
    /* Панель запроса: на компьютере слева под заголовком, на телефоне под карточкой */
    const narrow = matchMedia('(max-width: 1023px)');
    const place = () => { if (narrow.matches) card.after(est); else headline.append(est); };
    place(); narrow.addEventListener('change', place);
    card.classList.add('m-quiz-on');
    render(false);
    goal('quiz_open', {});
  }).catch(() => { /* нет данных - остаётся обычная форма */ });
})();
