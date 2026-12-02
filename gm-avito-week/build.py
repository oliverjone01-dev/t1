#!/usr/bin/env python3
"""«Неделя собственника» GLASS MEMORY по каналу Авито: генератор данных.

Запуск:  python3 -I build.py RAW1.json RAW2.json [RAW3.json ...] [--out public/data.js]
RAW - выгрузки Авито (getChats v5 + history v2) по кабинетам OLD-G и NEW-B, любые периоды.
Кабинет файла определяется по имени аккаунта (GLASS MEMORY → OLD-G, иначе NEW-B).

На выходе public/data.js: только сводные цифры по периодам, без имён, телефонов и текстов.
data.js в репозиторий не коммитится (.gitignore): это деловые данные, репозиторий публичный.
"""
import json, re, sys, os, datetime, statistics, collections, math

TZ = datetime.timezone(datetime.timedelta(hours=3))
AUTO = re.compile(r'(?i)(первый освободившийся|в данный момент мы не можем вам ответить|спасибо за обращение в компанию)')
EMAIL = re.compile(r'[\w.+-]+@[\w-]+\.[a-zA-Z]{2,}')   # почта клиента = контакт (решение заказчика 01.12.2026)
PH = re.compile(r'(?:\+7|8|7)[\s\-\(]*9\d{2}[\s\-\)]*\d{3}[\s\-]*\d{2}[\s\-]*\d{2}')
OWN_PH = re.compile(r'(?:\+7|8|7)[\s\-\(]*9\d{2}[\s\-\)]*\d{3}[\s\-]*\d{2}[\s\-]*\d{2}|8\s?\(?495\)?|8\s?\(?800\)?')
ASK_PHONE = re.compile(r'(?i)(напишите|оставьте|пришлите|скиньте)\S*\s+(свой |ваш )?(номер|телефон|контакт)')
ASK = re.compile(r'(?i)(напишите|пришлите|отправьте|уточните|подскажите|сообщите|скиньте|укажите)')
PRICE_A = re.compile(r'(?i)((?<!\d)\d{1,3}\s\d{3}(?!\d)|(?<!\d)\d{4,6}\s*(руб|₽|р\b|тыс)|\d{1,3}\s*тыс)')
PRICE_Q = re.compile(r'(?i)(сколько|стоим|цен[аыуе]|прайс|почём|почем|бюджет)')
VENDOR = re.compile(r'(?i)(предлага(ю|ем)\b|устроиться на работу|ищу работу|ретуш[её]р|студия ретуши|услуги по ретуши|бригада монтажников|не требуется художник|монтажники не нужны|закупаете|коллтрекинг|услугу продвижения)')
B2B = re.compile(r'(?i)(ритуальн\S* (агентств|служб|услуг|компан|бюро|салон|магазин|бизнес)|ритуалк|ритуальщик|похоронн\S* (бюро|агентств|дом)|благоустро|облагора|у меня мастерская|мастерская по камню|гранитн\S* мастерск|мы (сами )?занимаемся (памятник|гранит)|производство памятник|сами занимаемся памятник|работаем с гранитом|камнеобработ|дилер|диллер|оптом|\bопт\b|оптов|для перепродаж|сотрудни|представительств|партн[её]р|расширить ассортимент|с ип\b|для ритуального магазина)')
TOPICS = [('price', 'Цена', PRICE_Q), ('size', 'Размер', re.compile(r'(?i)(\d{2,3}\s*(см)?\s*[xх×*на]\s*\d{2,3}|размер)')),
          ('where', 'Где находитесь', re.compile(r'(?i)(где (вы )?наход|адрес|филиал|офис|приехать|вживую|в живую|посмотреть образ|из какого города)')),
          ('full', 'Памятник целиком', re.compile(r'(?i)(памятник\S* из стекла|стеклянн\S* памятник|стел[аыу]|полностью стеклянн|памятник целиком|комплект)')),
          ('install', 'Установка', re.compile(r'(?i)(установк|установить|установите|монтаж|(?<![а-яё])ставите|поставить)')),
          ('material', 'Материал', re.compile(r'(?i)(керамогранит|керамик|триплекс|закал\S*|толщин|осветл|бесцветн)')),
          ('delivery', 'Доставка', re.compile(r'(?i)(доставк|отправ\S* в|транспортн|сдэк|пэк|почтой)')),
          ('timing', 'Сроки', re.compile(r'(?i)(срок|как быстро|сколько делается|сколько по времени|успеете|когда будет готов)'))]
GAP = (datetime.date(2026, 9, 22), datetime.date(2026, 10, 4))   # окно без выгрузки
PAUSE = (datetime.date(2026, 10, 12), datetime.date(2026, 10, 19))  # реальная пауза притока (NEW-B 12-19.10, OLD-G 15-19.10), сверено с живым Авито 01.12.2026
MAIL = (datetime.datetime(2026, 11, 3, tzinfo=TZ), datetime.datetime(2026, 11, 7, tzinfo=TZ))  # массовая рассылка
START = datetime.date(2026, 4, 1)
NOT_NAME = {'Пользователь', 'Покупатель', 'Клиент', 'Компания', 'Магазин', 'Ритуал'}   # имя профиля по умолчанию, не имя

def load(paths):
    H, META = {}, {}
    for p in paths:
        d = json.load(open(p)); OS = set(d.get('ownerIds') or [d['ownerId']]); O = d['ownerId']   # склеенный файл: ownerIds
        cab = d.get('cabinet') or ('OLD-G' if (d.get('account') or '').strip() == 'GLASS MEMORY' else 'NEW-B')   # склеенный файл несёт cabinet
        for c in d['chats']:
            nm = ''
            for u in (c.get('users') or []):
                if u.get('id') not in OS: nm = (u.get('name') or '').strip()
            META[c['channelId']] = (cab, ((c.get('context') or {}).get('value') or {}).get('title') or '', nm)
        for ch, v in d['history'].items():
            h = H.setdefault(ch, {'O': set(), 'cab': cab, 'm': {}}); h['O'].update(OS)
            for m in (v.get('result') or {}).get('items', []): h['m'][m['id']] = m
    return H, META

def txt(m): return ((m.get('body') or {}).get('text') or '')

def rows_of(H, META):
    # рассылка: одинаковый наш текст, отправленный 3-6.11 в 20+ чатов
    cnt = collections.Counter()
    for x in H.values():
        for m in x['m'].values():
            t = m['created'] / 1e7
            if m['fromUid'] in x['O'] and MAIL[0].timestamp() <= t < MAIL[1].timestamp(): cnt[txt(m).strip()[:200]] += 1
    mail_txt = {k for k, v in cnt.items() if v >= 20 and k}
    out = []
    for ch, x in H.items():
        O = x['O']; M = sorted(x['m'].values(), key=lambda m: m['created'])
        cl = [m for m in M if m['fromUid'] not in O and m['type'] not in ('system', 'appCall')]
        if not cl: continue
        t0 = cl[0]['created'] / 1e7; dt = datetime.datetime.fromtimestamp(t0, TZ)
        if dt.date() < START: continue
        ctext = ' '.join(txt(m) for m in cl)
        if VENDOR.search(ctext): continue
        mg_all = [m for m in M if m['fromUid'] in O and m['type'] not in ('system', 'appCall') and (m.get('body') or {}).get('randomId') and not AUTO.search(txt(m))]
        mg = [m for m in mg_all if txt(m).strip()[:200] not in mail_txt]            # без рассылки
        after = [m for m in mg if m['created'] / 1e7 > t0]
        lag = (after[0]['created'] / 1e7 - t0) if after else None
        mtext = ' '.join(txt(m) for m in after)
        calls = [m for m in M if m['type'] == 'appCall' and (m.get('body') or {}).get('status') == 'success']
        cli_ts = [m['created'] / 1e7 for m in cl]; mg_ts = [m['created'] / 1e7 for m in after]
        # дожим: наше повторное сообщение, когда клиент молчит больше суток после нашего прошлого ответа
        # (поздний первый ответ дожимом не считается)
        lc = max(cli_ts)   # только финальный отрезок: после последнего сообщения клиента
        follow = any(lc < s < t and t - s > 86400 for s in mg_ts for t in mg_ts)
        last_ours = bool(mg_ts) and max(mg_ts) > max(cli_ts)
        cn = (META.get(ch, ('', '', ''))[2].split() or [''])[0]
        name_ok = None
        if re.fullmatch(r'[А-ЯЁ][а-яё]{2,}', cn) and cn not in NOT_NAME and mtext:
            name_ok = bool(re.search(r'\b' + re.escape(cn[:-1]) + r'[а-яё]{0,2}\b', mtext, re.I))
        pq = bool(PRICE_Q.search(ctext))
        out.append(dict(
            ch=ch, cab=x['cab'], date=dt.date().isoformat(), wd=dt.weekday(), h=dt.hour,
            work=dt.weekday() < 5 and 9 <= dt.hour < 18,
            b2b=bool(B2B.search(ctext)), topics=[k for k, _, rx in TOPICS if rx.search(ctext)],
            nc=len(cl), answered=bool(after), lag=lag,
            engaged=len(cl) >= 3, contact=bool(PH.search(ctext)) or bool(EMAIL.search(ctext)) or bool(calls),
            asked=bool(ASK_PHONE.search(mtext)), own=bool(OWN_PH.search(mtext)),
            q=('?' in mtext) or bool(ASK.search(mtext)), name_ok=name_ok,
            nofollow=last_ours and not follow, pq=pq, price_num=bool(PRICE_A.search(PH.sub(' ', mtext))) if pq else None))
    return out

def pct(a, b): return round(100 * a / b, 1) if b else None
def med(xs): return round(statistics.median(xs) / 60) if xs else None

def agg(rs, days):
    n = len(rs); ans = [r for r in rs if r['answered']]; L = [r['lag'] for r in rs if r['lag'] is not None]
    W = [r for r in rs if r['work']]; LW = [r['lag'] for r in W if r['lag'] is not None]
    nm = [r for r in rs if r['name_ok'] is not None]; pq = [r for r in rs if r['pq']]
    def cnt(f, base): return [sum(1 for r in base if f(r)), len(base)]
    m = dict(
        # в день: диалоги вне окна без выгрузки / дни вне окна (иначе неполные дни окна завышают)
        n=n, per_day=round(sum(1 for r in rs if not (GAP[0].isoformat() <= r['date'] <= GAP[1].isoformat())) / days, 1) if days else None,
        b2b=cnt(lambda r: r['b2b'], rs), w15=cnt(lambda r: r['lag'] is not None and r['lag'] <= 900, rs),
        w60=cnt(lambda r: r['lag'] is not None and r['lag'] <= 3600, rs),
        w15_work=cnt(lambda r: r['lag'] is not None and r['lag'] <= 900, W), w60_work=cnt(lambda r: r['lag'] is not None and r['lag'] <= 3600, W),
        med_work=med(LW), med_off=med([r['lag'] for r in rs if r['lag'] is not None and not r['work']]), med_all=med(L),
        med_work_n=len(LW), med_off_n=sum(1 for r in rs if r['lag'] is not None and not r['work']),
        engaged=cnt(lambda r: r['engaged'], rs), asked=cnt(lambda r: r['asked'], ans), own=cnt(lambda r: r['own'], ans),
        contact=cnt(lambda r: r['contact'], rs), q=cnt(lambda r: r['q'], ans), name=cnt(lambda r: r['name_ok'], nm),
        nofollow=cnt(lambda r: r['nofollow'], rs), price_num=cnt(lambda r: r['price_num'], pq),
        off=cnt(lambda r: not r['work'], rs), noanswer=cnt(lambda r: not r['answered'], rs))
    m['topics'] = {k: cnt(lambda r, k=k: k in r['topics'], rs) for k, _, _ in TOPICS}
    b = [900, 3600, 10800, 43200, 86400, 1e12]; dist = [0] * 7
    for r in rs:
        if r['lag'] is None: dist[6] += 1; continue
        for i, lim in enumerate(b):
            if r['lag'] <= lim: dist[i] += 1; break
    m['dist'] = dist
    m['cab'] = {c: {k: cnt(f, [r for r in rs if r['cab'] == c]) for k, f in (('w60', lambda r: r['lag'] is not None and r['lag'] <= 3600), ('contact', lambda r: r['contact']), ('engaged', lambda r: r['engaged']))}
                for c in ('OLD-G', 'NEW-B')}
    for c in ('OLD-G', 'NEW-B'):
        sub = [r for r in rs if r['cab'] == c]
        m['cab'][c]['n'] = len(sub); m['cab'][c]['med_work'] = med([r['lag'] for r in sub if r['lag'] is not None and r['work']])
        sa = [r for r in sub if r['answered']]; m['cab'][c]['asked'] = cnt(lambda r: r['asked'], sa)
    m['seg'] = {}
    for s, f in (('b2c', lambda r: not r['b2b']), ('b2b', lambda r: r['b2b'])):
        sub = [r for r in rs if f(r)]; sa = [r for r in sub if r['answered']]
        m['seg'][s] = dict(n=len(sub), contact=cnt(lambda r: r['contact'], sub), asked=cnt(lambda r: r['asked'], sa),
                           engaged=cnt(lambda r: r['engaged'], sub), w60=cnt(lambda r: r['lag'] is not None and r['lag'] <= 3600, sub))
    return m

def periods(last):
    """Все периоды: недели (пн–вс), месяцы, кварталы, всё время. last - дата последних данных."""
    P = []
    d = START - datetime.timedelta(days=START.weekday())
    while d <= last:
        e = d + datetime.timedelta(days=6); iso = d.isocalendar()
        P.append(dict(type='week', id='%d-W%02d' % (iso[0], iso[1]), a=d, b=e, label='Неделя %d · %s–%s' % (iso[1], d.strftime('%d.%m'), e.strftime('%d.%m'))))
        d += datetime.timedelta(days=7)
    MN = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь']
    y, mo = START.year, START.month
    while datetime.date(y, mo, 1) <= last:
        a = datetime.date(y, mo, 1); b = (datetime.date(y + (mo == 12), mo % 12 + 1, 1) - datetime.timedelta(days=1))
        P.append(dict(type='month', id='%d-%02d' % (y, mo), a=a, b=b, label=MN[mo - 1].capitalize() + ' ' + str(y)))
        y, mo = y + (mo == 12), mo % 12 + 1
    for q in range(1, 5):
        a = datetime.date(START.year, 3 * q - 2, 1); b = datetime.date(START.year + (q == 4), (3 * q) % 12 + 1, 1) - datetime.timedelta(days=1)
        if b < START or a > last: continue
        P.append(dict(type='quarter', id='%d-Q%d' % (START.year, q), a=max(a, START), b=b, label='%d квартал %d' % (q, START.year)))
    P.append(dict(type='all', id='all', a=START, b=last, label='Всё время · с 01.04'))
    return P

def check(data, R, P):
    """Инварианты (data-guard, шаг 4): падение сборки, а не тихая ошибка на экране."""
    errs = []
    ids = [p['id'] for p in P]
    if len(ids) != len(set(ids)): errs.append('повтор id периода')
    for sl, A in data['agg'].items():
        for pid, m in A.items():
            for k, v in m.items():
                if isinstance(v, list) and len(v) == 2 and all(isinstance(x, int) for x in v) and k != 'dist':
                    if v[0] > v[1] or v[0] < 0: errs.append(f'{sl}/{pid}/{k}: числитель {v[0]} > знаменатель {v[1]}')
            if sum(m['dist']) != m['n']: errs.append(f'{sl}/{pid}: корзины ожидания {sum(m["dist"])} != диалогов {m["n"]}')
            if m['seg']['b2c']['n'] + m['seg']['b2b']['n'] != m['n']: errs.append(f'{sl}/{pid}: b2c+b2b != n')
            if m['cab']['OLD-G']['n'] + m['cab']['NEW-B']['n'] != m['n']: errs.append(f'{sl}/{pid}: кабинеты != n')
        for t in ('week', 'month'):
            s = sum(A[p['id']]['n'] for p in P if p['type'] == t)
            if s != A['all']['n']: errs.append(f'{sl}: сумма по {t} {s} != всего {A["all"]["n"]}')
    if errs: sys.exit('СТОП, инварианты:\n' + '\n'.join(errs[:20]))
    print('инварианты: ок')

def main(argv):
    out = 'public/data.js'
    if '--out' in argv: i = argv.index('--out'); out = argv[i + 1]; argv = argv[:i] + argv[i + 2:]
    paths = argv[1:]
    if not paths: sys.exit(__doc__)
    H, META = load(paths)
    R = rows_of(H, META)
    last = max(datetime.date.fromisoformat(r['date']) for r in R)
    P = periods(last)
    def sel(rs, a, b): return [r for r in rs if a.isoformat() <= r['date'] <= b.isoformat()]
    def days(a, b): return (min(b, last) - a).days + 1 - max(0, (min(b, GAP[1]) - max(a, GAP[0])).days + 1)
    def flags(a, b, n):
        f = []
        if a <= GAP[1] and b >= GAP[0]: f.append('gap')
        if a <= PAUSE[1] and b >= PAUSE[0]: f.append('pause')
        if b > last: f.append('partial')
        if n < 30: f.append('small')
        return f
    data = {'built': datetime.datetime.now(TZ).strftime('%Y-%m-%d %H:%M'), 'last': last.isoformat(), 'gap': [GAP[0].isoformat(), GAP[1].isoformat()],
            'topics': [[k, t] for k, t, _ in TOPICS], 'periods': [], 'agg': {}}
    base_a, base_b = datetime.date(2026, 4, 1), datetime.date(2026, 5, 31)
    for slice_ in ('all', 'OLD-G', 'NEW-B', 'b2c', 'b2b'):
        rs = R if slice_ == 'all' else [r for r in R if (r['cab'] == slice_ if slice_ in ('OLD-G', 'NEW-B') else (r['b2b'] == (slice_ == 'b2b')))]
        A = data['agg'][slice_] = {}
        for p in P:
            sub = sel(rs, p['a'], p['b']); A[p['id']] = agg(sub, days(p['a'], p['b'])); A[p['id']]['flags'] = flags(p['a'], p['b'], len(sub))
        sub = sel(rs, base_a, base_b); A['base'] = agg(sub, 61); A['base']['flags'] = []
        # средние: 8 недель до недели и 3 месяца до месяца (объединённые выборки)
        for p in P:
            if p['type'] == 'week':
                a = p['a'] - datetime.timedelta(days=56); b = p['a'] - datetime.timedelta(days=1)
            elif p['type'] == 'month':
                a = (p['a'] - datetime.timedelta(days=92)).replace(day=1); b = p['a'] - datetime.timedelta(days=1)
            else: continue
            if a < START: a = START
            if b < START: continue
            sub = sel(rs, a, b); A['avg:' + p['id']] = agg(sub, days(a, b)); A['avg:' + p['id']]['flags'] = flags(a, b, len(sub))
    for p in P:
        data['periods'].append({k: (v.isoformat() if isinstance(v, datetime.date) else v) for k, v in p.items()})
    data['n_rows'] = len(R)
    check(data, R, P)
    os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
    open(out, 'w').write('window.GMW = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print('диалогов', len(R), 'периодов', len(P), 'последняя дата', last, '->', out)

if __name__ == '__main__':
    main(sys.argv)
