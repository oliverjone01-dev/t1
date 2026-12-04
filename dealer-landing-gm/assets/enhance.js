/* GLASS-MEMORY - движение и UX-доработки. Прогрессивное улучшение: без этого файла
   страница работает как раньше. Ничего не отправляет и не сохраняет. */
(() => {
  'use strict';
  const d = document;
  d.documentElement.classList.add('m-js'); /* без скрипта кнопки паузы не показываем */
  const $ = (s, r = d) => r.querySelector(s);
  const $$ = (s, r = d) => [...r.querySelectorAll(s)];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const header = $('.site-header'), home = $('#home'), contact = $('#contact'), cta = $('.m-cta');

  /* ---------- Мёртвые стрелки галереи: прячем, если листать нечего ---------- */
  for (const viewport of $$('[data-carousel]')) {
    const button = $(`[data-gallery-target="${viewport.id}"]`);
    const controls = button && button.closest('.gallery-controls');
    const sync = () => {
      const scrollable = viewport.scrollWidth > viewport.clientWidth + 2;
      if (controls) controls.hidden = !scrollable;
      viewport.classList.toggle('m-drag', scrollable && fine);
    };
    new ResizeObserver(sync).observe(viewport); sync();
    if (!fine) continue;
    /* Перетаскивание мышью */
    let startX = 0, startLeft = 0, down = false, moved = false;
    viewport.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !viewport.classList.contains('m-drag')) return;
      down = true; moved = false; startX = e.clientX; startLeft = viewport.scrollLeft;
    });
    addEventListener('pointermove', e => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) < 6) return;
      moved = true; viewport.classList.add('is-dragging'); viewport.scrollLeft = startLeft - dx;
    });
    const end = () => { if (!down) return; down = false; setTimeout(() => viewport.classList.remove('is-dragging'), 0); };
    addEventListener('pointerup', end); addEventListener('pointercancel', end);
    viewport.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
    viewport.addEventListener('dragstart', e => e.preventDefault());
  }

  /* ---------- Каталог: при наведении рисунок сменяется фотокопией изделия ---------- */
  /* ---------- Каталог: изделие разворачивается к зрителю ----------
     Компьютер: при наведении. Телефон: пока палец зажат на карточке (короткое касание
     по-прежнему открывает раздел). Кадры разворота (спрайт) грузятся при первом
     наведении на каталог, на телефоне по первому касанию карточки.
     Рукописная подсказка со стрелкой к первой карточке появляется один раз за сессию,
     когда каталог в кадре, и исчезает после первого поворота. */
  const TURN_FRAMES = 16, TURN_MS = reduced ? 1 : 750, HOLD_MS = 350;
  const catalog = $('.m-catalog');
  const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
  if (catalog && (fine || touch)) {
    const cards = $$('.m-cat', catalog);
    const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const turners = new Map();
    const makeTurner = card => {
      if (turners.has(card)) return turners.get(card);
      const media = $('.m-cat-media', card), layer = $('.m-cat-turn', card);
      const url = 'assets/catalog/turn-' + media.dataset.turn + '.webp';
      let ready = false, t = 0, target = 0, last = 0, raf = 0;
      const draw = () => {
        const f = Math.round(ease(t) * (TURN_FRAMES - 1));
        layer.style.backgroundPosition = `${(f / (TURN_FRAMES - 1)) * 100}% 0`;
        media.classList.toggle('is-turning', t > 0);
      };
      const step = now => {
        const dt = last ? now - last : 16; last = now;
        t = clamp(t + (target ? 1 : -1) * dt / TURN_MS, 0, 1); draw();
        raf = t !== target ? requestAnimationFrame(step) : 0;
        if (!raf) last = 0;
      };
      const go = v => {
        target = v;
        if (v) card.classList.add('m-cat-seen');
        if (ready && !raf) raf = requestAnimationFrame(step);
      };
      const img = new Image();
      img.onload = () => { layer.style.backgroundImage = `url("${url}")`; ready = true; if (target) go(1); };
      img.src = url;
      const api = { go };
      turners.set(card, api);
      return api;
    };
    if (fine) {
      const arm = () => cards.forEach(card => {
        const tr = makeTurner(card);
        card.addEventListener('pointerenter', () => tr.go(1));
        card.addEventListener('pointerleave', () => tr.go(0));
        card.addEventListener('focus', () => tr.go(1));
        card.addEventListener('blur', () => tr.go(0));
        if (card.matches(':hover')) tr.go(1);
      });
      catalog.addEventListener('pointerenter', arm, { once: true });
    } else {
      for (const card of cards) {
        let timer = 0, held = false, x0 = 0, y0 = 0;
        const release = () => { clearTimeout(timer); timer = 0; if (held) makeTurner(card).go(0); card.classList.remove('m-cat-hold'); };
        card.addEventListener('touchstart', e => {
          const p = e.touches[0]; x0 = p.clientX; y0 = p.clientY; held = false;
          makeTurner(card); /* начинаем грузить кадры сразу */
          timer = setTimeout(() => { held = true; card.classList.add('m-cat-hold'); makeTurner(card).go(1); }, HOLD_MS);
        }, { passive: true });
        card.addEventListener('touchmove', e => {
          const p = e.touches[0];
          if (!held && Math.hypot(p.clientX - x0, p.clientY - y0) > 10) release(); /* это прокрутка */
        }, { passive: true });
        card.addEventListener('touchend', release);
        card.addEventListener('touchcancel', release);
        /* После удержания ссылка не открывается, меню «Открыть ссылку» не появляется */
        card.addEventListener('click', e => { if (held) { e.preventDefault(); held = false; } });
        card.addEventListener('contextmenu', e => e.preventDefault());
      }
    }
    /* Каталог в кадре: рукописная подсказка в свободном месте, стрелка к первой карточке */
    const conn0 = navigator.connection || {};
    const lite0 = !!conn0.saveData || /(^|-)2g$/.test(conn0.effectiveType || '');
    if ('IntersectionObserver' in window && cards[0]) {
      const section = catalog.parentElement, head = $('h2', section), first = cards[0];
      let aim = first;
      const NS = 'http://www.w3.org/2000/svg';
      const note = d.createElement('div'); note.className = 'm-cat-note'; note.setAttribute('aria-hidden', 'true');
      const tx = d.createElement('span'); tx.className = 'm-note-tx';
      const verb = fine ? 'Наведите' : 'Зажмите';
      const TWO = verb + '<br>– измените ракурс', THREE = verb + '<br>– измените<br>ракурс';
      tx.innerHTML = TWO;
      const svg = d.createElementNS(NS, 'svg'); svg.setAttribute('class', 'm-note-arrow');
      const line = d.createElementNS(NS, 'path'), tip = d.createElementNS(NS, 'path');
      line.setAttribute('class', 'm-note-line'); tip.setAttribute('class', 'm-note-tip');
      line.setAttribute('pathLength', '1'); tip.setAttribute('pathLength', '1');
      svg.append(line, tip); note.append(svg, tx);
      /* Раскладка: текст прижат вправо над сеткой; если там заголовок, текст уходит в верх второй карточки */
      const layout = () => {
        const S = section.getBoundingClientRect(), G = catalog.getBoundingClientRect(), C = $('.m-cat-media', first).getBoundingClientRect();
        tx.innerHTML = TWO;
        let T = tx.getBoundingClientRect(), tw = T.width, th = T.height;
        /* Прямоугольники только текста заголовка (обёртки слов бывают блоками на всю ширину) */
        const lines = [], tw0 = d.createTreeWalker(head, NodeFilter.SHOW_TEXT);
        for (let n = tw0.nextNode(); n; n = tw0.nextNode()) { if (!n.data.trim()) continue; const r = d.createRange(); r.selectNodeContents(n); lines.push(...r.getClientRects()); }
        const box = el => $('.m-cat-media', el).getBoundingClientRect();
        const free = (x, y) => x + tw <= G.right && !lines.some(l => l.right > x - 12 && l.bottom > y - 4 && l.top < y + th + 4);
        let x, y, a, b, c1, c2;
        /* Широкий экран: текст сразу за заголовком над сеткой, дуга к первой карточке */
        const headRight = lines.reduce((m, l) => Math.max(m, l.right), 0);
        x = Math.min(G.right - tw - 4, Math.max(headRight + 56, C.right + 48)); y = G.top - th - 10;
        if (free(x, y)) {
          aim = first;
          a = [x - 4, y + th * .9]; b = [C.right - C.width * .22, C.top + C.height * .2];
          c1 = [a[0] - (a[0] - b[0]) * .55, a[1] + 2]; c2 = [b[0] + 18, b[1] - (b[1] - a[1]) * .7 - 10];
        } else {
          /* Узкий экран: текст справа от коротких строк заголовка, стрелка по правому краю ко второй карточке */
          aim = cards[1] || first;
          tx.innerHTML = THREE; T = tx.getBoundingClientRect(); tw = T.width; th = T.height;
          const D = box(aim), top = lines.length ? Math.min(...lines.map(l => l.top)) : G.top - th - 10;
          y = top + 4;
          x = lines.filter(l => l.bottom > y - 4 && l.top < y + th + 4).reduce((m, l) => Math.max(m, l.right), G.left) + 18;
          if (!free(x, y)) { x = D.right - tw - 10; y = D.top + 8; }
          a = [Math.min(x + tw * .8, G.right - 10), y + th + 2]; b = [D.right - D.width * .2, D.top + D.height * .18];
          c1 = [G.right + 4, a[1] + 26]; c2 = [b[0] + 34, b[1] - 34];
        }
        note.style.left = (x - S.left) + 'px'; note.style.top = (y - S.top) + 'px';
        const xs = [a[0], b[0], c1[0], c2[0]], ys = [a[1], b[1], c1[1], c2[1]];
        const L = Math.min(...xs) - 16, Tt = Math.min(...ys) - 16, W = Math.max(...xs) - L + 16, H = Math.max(...ys) - Tt + 16;
        svg.style.left = (L - x) + 'px'; svg.style.top = (Tt - y) + 'px';
        svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        [a, b, c1, c2].forEach(p => { p[0] -= L; p[1] -= Tt; });
        line.setAttribute('d', `M${a[0]} ${a[1]}C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${b[0]} ${b[1]}`);
        /* Наконечник по направлению последнего отрезка кривой */
        const ang = Math.atan2(b[1] - c2[1], b[0] - c2[0]), k = 11;
        const p1 = [b[0] - k * Math.cos(ang - .5), b[1] - k * Math.sin(ang - .5)], p2 = [b[0] - k * Math.cos(ang + .5), b[1] - k * Math.sin(ang + .5)];
        tip.setAttribute('d', `M${p1[0]} ${p1[1]}L${b[0]} ${b[1]}L${p2[0]} ${p2[1]}`);
      };
      /* Показ на каждой загрузке страницы, когда каталог задержался в кадре. Пролистал
         раньше, чем успел прочитать (меньше 3 с), - покажем ещё раз при возврате, всего до 3 раз. */
      let done = false, on = false, t0 = 0, tries = 0, wait = 0, timers = [];
      const later = (f, ms) => timers.push(setTimeout(f, ms));
      const hide = final => {
        if (!on) return; on = false; timers.forEach(clearTimeout); timers = [];
        if (final || ++tries >= 3) done = true;
        note.classList.add('is-out');
        later(() => { if (!on) note.remove(); }, 700);
        removeEventListener('resize', layout);
      };
      const show = () => {
        if (on || done) return; on = true; t0 = Date.now();
        note.classList.remove('is-on', 'is-out'); section.append(note);
        layout(); addEventListener('resize', layout);
        requestAnimationFrame(() => requestAnimationFrame(() => note.classList.add('is-on')));
        /* Первая карточка поворачивается, когда стрелка дорисована */
        if (!lite0) {
          const card = aim, tr = makeTurner(card);
          later(() => {
            if (!on || card.classList.contains('m-cat-seen')) return;
            tr.go(1); card.classList.remove('m-cat-seen');
            /* Не разворачиваем обратно, если человек уже навёл или зажал эту карточку */
            later(() => { if (!card.matches(':hover, .m-cat-hold')) tr.go(0); }, 1400);
          }, reduced ? 600 : 1900);
        }
        later(() => hide(true), 6500);
      };
      /* Пользователь сам повернул карточку: подсказка выполнила задачу */
      new MutationObserver((m, mo) => {
        if (!catalog.querySelector('.m-cat-seen')) return;
        mo.disconnect(); if (on) later(() => hide(true), 900); else done = true;
      }).observe(catalog, { subtree: true, attributes: true, attributeFilter: ['class'] });
      const fontReady = d.fonts && d.fonts.load ? d.fonts.load('600 20px "Caveat Hint"').catch(() => {}) : Promise.resolve();
      const io = new IntersectionObserver(es => {
        const e = es[es.length - 1], vis = e.isIntersecting && e.intersectionRatio >= .3;
        clearTimeout(wait);
        if (vis) { if (!on && !done) wait = setTimeout(() => fontReady.then(show), 350); }
        else if (on) hide(Date.now() - t0 > 3000);
        if (done) io.disconnect();
      }, { threshold: [0, .3] });
      io.observe(catalog);
    }
  }

  /* ---------- Приглашение в подбор: страница темнеет ----------
     Линия на 55 % высоты экрана. Пока её пересекает секция подбора, у body класс m-dark:
     фон страницы и секций перетекает в тёмный тон (переход в CSS). Секции другого тона,
     чей верх ближе 0,6 экрана к линии, гаснут (m-tone-off), как гаснет и сама секция подбора,
     пока страница светлая. Заголовок и шаги появляются один раз, фото чуть плывёт. */
  const inv = $('.m-inv');
  /* Пока секция подбора на экране, нижняя кнопка «Обсудить изделие» не нужна: там своя кнопка */
  const invOver = vh => { if (!inv) return false; const r = inv.getBoundingClientRect(); return r.top < vh * .6 && r.bottom > vh * .4; };
  if (inv) {
    inv.addEventListener('click', e => {
      const a = e.target.closest('a[data-subject]');
      if (a) window.dispatchEvent(new CustomEvent('gm:goal', { detail: { name: 'invite_click', item: a.dataset.subject } }));
    });
    const secs = $$('#landing > section, #landing > footer');
    const ph = $('.m-inv-ph', inv), vis = $('.m-inv-vis', inv);
    let dark = null, raf = 0;
    const tone = () => {
      raf = 0;
      const vh = innerHeight, line = vh * .55, r = inv.getBoundingClientRect();
      const on = r.top <= line && r.bottom > line;
      if (on !== dark) { dark = on; d.body.classList.toggle('m-dark', on); }
      for (const sec of secs) {
        const t = sec.getBoundingClientRect().top;
        const other = (sec === inv) !== on;
        const near = sec === inv ? r.bottom > 0 && r.top < vh : Math.abs(t - line) < vh * .6;
        sec.classList.toggle('m-tone-off', other && near);
      }
      if (!reduced && ph && r.bottom > 0 && r.top < vh) {
        const v = vis.getBoundingClientRect();
        ph.style.setProperty('--py', (((v.top + v.height / 2) - vh / 2) * -.08).toFixed(1) + 'px');
      }
    };
    const req = () => { if (!raf) raf = requestAnimationFrame(tone); };
    addEventListener('scroll', req, { passive: true });
    addEventListener('resize', req);
    tone();
    /* Слова заголовка: номер для задержки, появление при входе в кадр */
    $$('.m-inv-title .w', inv).forEach((w, i) => w.style.setProperty('--d', i));
    const io = new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }), { threshold: .3 });
    $$('.m-inv-title, .m-inv-steps', inv).forEach(el => io.observe(el));

    /* Фото по чипам: наведение или фокус меняет кадр и подпись. При первом входе в тёмную
       секцию варианты один раз проходят сами (около 6 с) и останавливаются на первом;
       любое касание, наведение или фокус в секции останавливает показ. */
    const chips = $$('.m-inv-chips a[data-img]', inv), cap = $('.m-inv-cap', inv), capTx = cap && $('span', cap);
    const defImg = ph && { src: ph.currentSrc || ph.src, pos: '50% 40%', cap: capTx ? capTx.textContent : '' };
    let curImg = defImg && defImg.src, swapT = 0, front = ph;
    const pre = new Set();
    const preload = () => chips.forEach(c => { if (!pre.has(c.dataset.img)) { pre.add(c.dataset.img); const i = new Image(); i.decoding = 'async'; i.src = c.dataset.img; } });
    const show = (src, pos, text) => {
      const abs = new URL(src, location.href).href; if (!front || abs === curImg) return; curImg = abs;
      const next = front.cloneNode(false);
      next.removeAttribute('srcset'); next.removeAttribute('sizes'); next.removeAttribute('loading');
      next.src = src; next.alt = ''; next.style.objectPosition = pos;
      next.classList.add('is-in');
      front.after(next);
      const old = front; front = next;
      const go = () => requestAnimationFrame(() => { next.classList.remove('is-in'); old.classList.add('is-out'); setTimeout(() => old.remove(), 800); });
      next.decode ? next.decode().then(go, go) : go();
      if (cap) {
        cap.classList.add('is-swap'); clearTimeout(swapT);
        swapT = setTimeout(() => { capTx.textContent = text; cap.classList.remove('is-swap'); }, 250);
      }
    };
    const pick = c => { chips.forEach(x => x.classList.toggle('is-cur', x === c)); show(c.dataset.img, c.dataset.pos, c.dataset.cap); };
    let tour = 0, toured = false;
    const stopTour = () => { if (tour) { clearInterval(tour); tour = 0; } };
    chips.forEach(c => {
      c.addEventListener('pointerenter', () => { stopTour(); pick(c); });
      c.addEventListener('focus', () => { stopTour(); pick(c); });
    });
    $('.m-inv-chips', inv).addEventListener('pointerleave', () => { if (!tour) pick(chips[1] || chips[0]); });
    ['pointerdown', 'focusin', 'wheel'].forEach(t => inv.addEventListener(t, e => { if (t !== 'wheel') stopTour(); }, { passive: true }));
    new IntersectionObserver(es => {
      if (!es[0].isIntersecting) { stopTour(); return; }
      preload();
      if (toured || reduced || !!(navigator.connection || {}).saveData || chips.length < 2) return;
      toured = true;
      let k = 0;
      setTimeout(() => {
        if (inv.matches(':hover')) return;
        pick(chips[0]);
        tour = setInterval(() => {
          k++;
          if (k >= chips.length) { stopTour(); pick(chips[1] || chips[0]); return; }
          pick(chips[k]);
        }, 1300);
      }, 900);
    }, { threshold: .45 }).observe(inv);

    /* Наклон карточки за курсором и блик (только мышь) */
    if (fine && !reduced && vis) {
      vis.addEventListener('pointermove', e => {
        const b = vis.getBoundingClientRect(), x = (e.clientX - b.left) / b.width, y = (e.clientY - b.top) / b.height;
        vis.classList.add('is-tilt');
        vis.style.setProperty('--ry', ((x - .5) * 8).toFixed(2) + 'deg');
        vis.style.setProperty('--rx', ((.5 - y) * 6).toFixed(2) + 'deg');
        vis.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
        vis.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
      });
      vis.addEventListener('pointerleave', () => { vis.classList.remove('is-tilt'); vis.style.setProperty('--rx', '0deg'); vis.style.setProperty('--ry', '0deg'); });
    }
    /* Кнопка тянется к курсору; блик по ней, когда шаги дорисованы */
    const goBtn = $('.m-inv-go', inv);
    if (goBtn && fine && !reduced) {
      goBtn.addEventListener('pointermove', e => {
        const b = goBtn.getBoundingClientRect();
        goBtn.classList.add('is-mag');
        goBtn.style.setProperty('--mx', ((e.clientX - b.left - b.width / 2) * .06).toFixed(1) + 'px');
        goBtn.style.setProperty('--my', ((e.clientY - b.top - b.height / 2) * .18).toFixed(1) + 'px');
      });
      goBtn.addEventListener('pointerleave', () => { goBtn.classList.remove('is-mag'); goBtn.style.setProperty('--mx', '0px'); goBtn.style.setProperty('--my', '0px'); });
    }
    if (goBtn && !reduced) new IntersectionObserver((es, o) => {
      if (es[0].isIntersecting) { o.disconnect(); setTimeout(() => goBtn.classList.add('is-shine'), 900); }
    }, { threshold: 1 }).observe(goBtn);
  }

  /* ---------- Видео: грузим только рядом с экраном, играем только в кадре ---------- */
  const conn = navigator.connection || {};
  /* Экономия трафика или 2G: только постер, ролик по кнопке.
     Оценку «3g» Chrome часто даёт на нормальной сети (VPN, высокий rtt), поэтому её не учитываем. */
  const lite = !!conn.saveData || /(^|-)2g$/.test(conn.effectiveType || '');
  const phone = matchMedia('(max-width: 767px)').matches;
  for (const box of $$('[data-film]')) {
    const v = $('video', box), btn = $('.m-vbtn', box);
    const frame = box.matches('[data-film-frame]') ? box : $('[data-film-frame]', box);
    if (!v || !btn) continue;
    let wanted = !reduced && !lite, loaded = false, visible = false;
    const load = () => {
      if (loaded) return; loaded = true;
      v.src = phone && v.dataset.srcM ? v.dataset.srcM : v.dataset.src; v.preload = 'auto';
    };
    const sync = () => {
      box.classList.toggle('is-paused', !wanted);
      btn.setAttribute('aria-label', wanted ? 'Остановить видео' : 'Включить видео');
      if (wanted && visible) { load(); v.play().catch(() => {}); } else v.pause();
    };
    btn.addEventListener('click', () => { wanted = !wanted; sync(); });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && wanted) load(); }, { rootMargin: '900px 0px' }).observe(frame);
      new IntersectionObserver(es => { for (const e of es) visible = e.isIntersecting; sync(); }, { threshold: .15 }).observe(frame);
    }
    sync();
  }
  const reel = $('[data-reel]');
  if (reel && !reduced) { reel.style.setProperty('--m-t', '0'); reel.style.setProperty('--m-e', '1'); }

  /* ---------- Шапка, прогресс, активный раздел, мобильная кнопка ---------- */
  const navLinks = $$('.desktop-nav a[href^="#"]').map(a => ({ a, s: $(a.getAttribute('href')) })).filter(x => x.s);
  let fullH = header.offsetHeight, compact = false, lastY = scrollY, current = null;
  function setCompact(v) {
    if (v === compact) return;
    compact = v; header.style.marginBottom = '';
    header.classList.toggle('is-scrolled', v);
    if (v) { const delta = fullH - header.offsetHeight; if (delta > 0) header.style.marginBottom = delta + 'px'; }
  }
  function measureHeader() {
    const was = compact; if (was) { header.classList.remove('is-scrolled'); header.style.marginBottom = ''; }
    fullH = header.offsetHeight; compact = false; if (was) setCompact(true);
  }
  function chrome(y, vh) {
    setCompact(y > fullH + 20);
    if (y < fullH + 200 || y < lastY - 4) header.classList.remove('is-hidden');
    else if (y > lastY + 4 && !d.body.classList.contains('dialog-open')) header.classList.add('is-hidden');
    lastY = y;
    const max = d.documentElement.scrollHeight - vh;
    header.style.setProperty('--m-progress', max > 0 ? clamp(y / max, 0, 1).toFixed(4) : '0');
    let now = null;
    for (const x of navLinks) if (x.s.getBoundingClientRect().top <= vh * .4) now = x;
    if (now !== current) {
      if (current) current.a.removeAttribute('aria-current');
      if (now) now.a.setAttribute('aria-current', 'true');
      current = now;
    }
    if (cta) {
      const el = d.activeElement;
      /* Не закрываем поле ввода и элемент в фокусе клавиатуры */
      const typing = el && el !== cta && (el.matches('input, textarea') || el.matches(':focus-visible'));
      cta.classList.toggle('is-on', y > home.offsetHeight * .8 && contact.getBoundingClientRect().top > vh * .85 && !typing && !invOver(vh));
    }
  }

  /* ---------- Параллакс и заполнение текста ---------- */
  const active = new Set();
  const parallax = new Map();
  let fill = null, fillWords = [];
  function motion(y, vh) {
    if (home.getBoundingClientRect().bottom > 0) home.style.setProperty('--m-sy', y.toFixed(1));
    if (reel) {
      const r = reel.getBoundingClientRect();
      if (r.bottom > 0 && r.top < vh) {
        const u = (vh - r.top) / r.height; /* 0 - блок входит снизу, 1 - уходит */
        const open = 1 - Math.pow(1 - clamp((u - .12) / .42, 0, 1), 3);
        reel.style.setProperty('--m-e', (1 - open).toFixed(4));
        reel.style.setProperty('--m-t', clamp((u - .5) / .18, 0, 1).toFixed(3));
      }
    }
    for (const el of active) {
      const r = el.getBoundingClientRect();
      const p = clamp((r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2), -1, 1);
      el.style.setProperty('--m-p', (p * parallax.get(el)).toFixed(2));
    }
    if (fill) {
      const r = fill.getBoundingClientRect();
      if (r.top < vh && r.bottom > 0) {
        const n = Math.round(clamp((vh * .88 - r.top) / (vh * .45 + r.height), 0, 1) * fillWords.length);
        fillWords.forEach((w, i) => w.classList.toggle('on', i < n));
      }
    }
  }
  let ticking = false;
  function frame() { ticking = false; const y = scrollY, vh = innerHeight; chrome(y, vh); if (!reduced) motion(y, vh); }
  function request() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', () => { measureHeader(); request(); });
  d.addEventListener('focusin', request); d.addEventListener('focusout', request);
  frame();
  if (reduced || !('IntersectionObserver' in window)) return;

  /* ---------- Разбиение текста на слова ---------- */
  function words(el, outer, inner) {
    const walker = d.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [], made = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      if (!node.nodeValue.trim()) continue;
      const f = d.createDocumentFragment();
      for (const part of node.nodeValue.split(/([ \n\t]+)/)) {
        if (!part) continue;
        if (/^[ \n\t]+$/.test(part)) { f.append(' '); continue; }
        const w = d.createElement('span'); w.className = outer;
        if (inner) { const wi = d.createElement('span'); wi.className = inner; wi.textContent = part; wi.style.setProperty('--m-i', made.length); w.append(wi); made.push(wi); }
        else { w.textContent = part; made.push(w); }
        f.append(w);
      }
      if (node.parentElement === el && inner) { const line = d.createElement('span'); line.className = 'm-l'; line.append(f); node.replaceWith(line); }
      else node.replaceWith(f);
    }
    return made;
  }

  /* ---------- Появление по прокрутке ---------- */
  const vh0 = innerHeight;
  const io = new IntersectionObserver(entries => {
    let i = 0;
    for (const e of entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)) {
      const el = e.target; io.unobserve(el);
      if (!el.classList.contains('m-split')) el.style.setProperty('--m-i', i++);
      el.classList.remove('m-wait'); el.classList.add('m-in');
    }
  }, { rootMargin: '0px 0px -7% 0px', threshold: .01 });
  function arm(selector, kind) {
    for (const el of $$(selector)) {
      if (el.classList.contains('m-up') || el.classList.contains('m-reveal') || el.classList.contains('m-split')) continue;
      if (el.closest('.m-up, .m-reveal')) continue;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      if (kind === 'm-split') words(el, 'm-w', 'm-wi');
      el.classList.add(kind);
      if (r.top < vh0 && r.left < innerWidth) continue; /* уже на экране или выше - не прячем */
      el.classList.add('m-wait'); io.observe(el);
    }
  }
  arm('main h2', 'm-split');
  arm('main .photo-open, [data-name="MEDIA / installers-corrected"]', 'm-reveal');
  arm([
    'main > section > p', '[data-name="Product benefits"] > div', '.m-catalog > .m-cat', '.promo',
    '[data-gallery-card]', '[data-name="Flowerbed / details"] > *', '[data-name="Fence / details"] > *',
    '[data-name="Consumer value"] > *', '[data-name="Mounting options"] > div', '[data-name^="Photo /"] > p',
    '[data-name="Exploded layers"]', '[data-name="Strength text"] > p', '.material-note',
    '[data-name="Order sequence"] > div', '[data-name="Questions"] > div', '[data-name="Installation / visual"] > p',
    '[data-name="Contact headline"] > p', '[data-native-form]', '[data-name="Gallery controls"]', '#ready > a', '#ready > .gallery-controls'
  ].join(','), 'm-up');
  /* Пропущенное при прыжке по якорю показываем сразу, когда оно осталось выше экрана */
  let swept = 0;
  addEventListener('scroll', () => {
    const now = performance.now(); if (now - swept < 250) return; swept = now;
    for (const el of $$('.m-wait')) if (el.getBoundingClientRect().bottom < 0) { io.unobserve(el); el.classList.remove('m-wait'); el.classList.add('m-in'); }
  }, { passive: true });
  /* Фокус с клавиатуры не должен попадать в невидимый блок */
  d.addEventListener('focusin', e => { for (let el = e.target.closest('.m-wait'); el; el = el.parentElement.closest('.m-wait')) { io.unobserve(el); el.classList.remove('m-wait'); el.classList.add('m-in'); } });

  /* ---------- Параллакс: фото, силуэт в блоке заявки ---------- */
  const near = new IntersectionObserver(entries => { for (const e of entries) { e.isIntersecting ? active.add(e.target) : active.delete(e.target); } request(); }, { rootMargin: '10% 0px 10% 0px' });
  for (const el of $$('main .photo-open')) { el.classList.add('m-par'); parallax.set(el, 3); near.observe(el); }
  const silhouette = $('#contact [data-name^="Background"]');
  if (silhouette) { silhouette.classList.add('m-drift'); parallax.set(silhouette, -60); near.observe(silhouette); }

  /* ---------- Текст о триплексе проявляется по мере чтения ---------- */
  fill = $('[data-node-id="94:340"]');
  if (fill) fillWords = words(fill, 'm-f');
  request();

  if (!fine) return;
  /* ---------- Глубина первого экрана и повтор блика ---------- */
  let px = 0, py = 0, tx = 0, ty = 0, raf = 0;
  const settle = () => {
    px += (tx - px) * .08; py += (ty - py) * .08;
    home.style.setProperty('--m-px', px.toFixed(2)); home.style.setProperty('--m-py', py.toFixed(2));
    raf = Math.abs(tx - px) + Math.abs(ty - py) > .05 ? requestAnimationFrame(settle) : 0;
  };
  home.addEventListener('pointermove', e => {
    const r = home.getBoundingClientRect();
    tx = ((e.clientX - r.left) / r.width - .5) * -16; ty = ((e.clientY - r.top) / r.height - .5) * -8;
    if (!raf) raf = requestAnimationFrame(settle);
  });
  home.addEventListener('pointerleave', () => { tx = ty = 0; if (!raf) raf = requestAnimationFrame(settle); });
  const stele = $('#home .n8');
  let glareAt = performance.now();
  home.addEventListener('pointerenter', () => {
    if (!stele || performance.now() - glareAt < 6000) return;
    glareAt = performance.now(); home.classList.remove('is-glare'); void home.offsetWidth; home.classList.add('is-glare');
  });

  /* ---------- Наклон слоёв триплекса за курсором ---------- */
  const layers = $('[data-name="Exploded layers"]');
  if (layers) {
    layers.classList.add('m-tilt');
    layers.addEventListener('pointermove', e => {
      const r = layers.getBoundingClientRect();
      layers.style.setProperty('--m-ry', (((e.clientX - r.left) / r.width - .5) * 14).toFixed(2) + 'deg');
      layers.style.setProperty('--m-rx', (((e.clientY - r.top) / r.height - .5) * -9).toFixed(2) + 'deg');
    });
    layers.addEventListener('pointerleave', () => { layers.style.removeProperty('--m-ry'); layers.style.removeProperty('--m-rx'); });
  }
})();
