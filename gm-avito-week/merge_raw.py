#!/usr/bin/env python3
"""Склейка выгрузок Авито в один полный файл на кабинет (для передачи аналитику).

Запуск:  python3 -I merge_raw.py OUT_DIR RAW1.json RAW2.json ...

Кабинет файла: имя аккаунта «GLASS MEMORY» → OLD-G, иначе NEW-B (как в build.py).
Сообщения склеиваются без повторов по ключу (время до миллисекунды с отбрасыванием, тип, текст): в декабре 2026
Авито сменил формат id сообщений (hex → ULID) и округлил created до миллисекунды, поэтому по id одни и те же
сообщения из старых и новых выгрузок не совпадают. При совпадении остаётся версия из самой свежей выгрузки.
Сортировка по времени. Метаданные чата берутся из самой свежей выгрузки.
ownerId у кабинета в разных выгрузках разный, поэтому в результате список ownerIds (все id владельца кабинета).
Формат совместим с build.py: chats, history[channelId].result.items.
"""
import json, sys, os, hashlib, datetime

def mkey(m): return (int(m['created']) // 10000, m.get('type'), ((m.get('body') or {}).get('text') or ''))   # миллисекунды отбрасываются, как у Авито

TZ = datetime.timezone(datetime.timedelta(hours=3))
out_dir, paths = sys.argv[1], sys.argv[2:]
docs = sorted(((json.load(open(p)), p) for p in paths), key=lambda x: x[0].get('exported') or '')   # старые первыми, свежие перекрывают
cabs = {}
for d, p in docs:
    cab = 'OLD-G' if (d.get('account') or '').strip() == 'GLASS MEMORY' else 'NEW-B'
    C = cabs.setdefault(cab, {'accounts': set(), 'owners': set(), 'sources': [], 'chats': {}, 'msgs': {}, 'count': {}, 'from': [], 'to': []})
    C['accounts'].add((d.get('account') or '').strip()); C['owners'].update(d.get('ownerIds') or [d['ownerId']])
    C['from'].append(d.get('periodFrom')); C['to'].append(d.get('periodTo'))
    C['sources'].append({'file': os.path.basename(p), 'exported': d.get('exported'), 'periodFrom': d.get('periodFrom'), 'periodTo': d.get('periodTo'),
                         'chats': len(d['chats']), 'sha256': hashlib.sha256(open(p, 'rb').read()).hexdigest()})
    for c in d['chats']:
        old = C['chats'].get(c['channelId'])
        if not old or c.get('updated', 0) >= old.get('updated', 0): C['chats'][c['channelId']] = c
    for ch, v in d['history'].items():
        M = C['msgs'].setdefault(ch, {})
        seen = {}   # одинаковые сообщения в одну миллисекунду (двойная отправка) различаются порядковым номером
        for m in sorted((v.get('result') or {}).get('items', []), key=lambda m: m['created']):
            k = mkey(m); seen[k] = seen.get(k, 0) + 1; M[k + (seen[k],)] = m
        cnt = (v.get('result') or {}).get('count')
        if cnt is not None: C['count'][ch] = max(C['count'].get(ch, 0), cnt)

os.makedirs(out_dir, exist_ok=True)
summary = {}
for cab, C in sorted(cabs.items()):
    hist = {ch: {'result': {'items': sorted(M.values(), key=lambda m: m['created']), 'count': C['count'].get(ch)}} for ch, M in C['msgs'].items()}
    short = [ch for ch, h in hist.items() if h['result']['count'] and len(h['result']['items']) < h['result']['count']]
    no_hist = [ch for ch in C['chats'] if ch not in hist]
    ts = [m['created'] for h in hist.values() for m in h['result']['items']]
    days = sorted({datetime.datetime.fromtimestamp(t / 1e7, TZ).date() for t in ts if t / 1e7 >= datetime.datetime(2026, 4, 1, tzinfo=TZ).timestamp()})
    holes = [(a.isoformat(), b.isoformat()) for a, b in zip(days, days[1:]) if (b - a).days > 2]
    doc = {'cabinet': cab, 'accounts': sorted(C['accounts']), 'ownerIds': sorted(C['owners']), 'ownerId': sorted(C['owners'])[0],
           'merged': datetime.datetime.now(TZ).isoformat(timespec='seconds'), 'periodFrom': min(x for x in C['from'] if x),
           'periodTo': max(x for x in C['to'] if x), 'sources': C['sources'], 'chats': sorted(C['chats'].values(), key=lambda c: -c.get('updated', 0)),
           'history': hist}
    fn = os.path.join(out_dir, f'avito-{cab}-full.json')
    json.dump(doc, open(fn, 'w'), ensure_ascii=False)
    summary[cab] = {'file': os.path.basename(fn), 'chats': len(doc['chats']), 'messages': len(ts), 'history_short': len(short), 'chats_without_history': len(no_hist),
                    'first_message': datetime.datetime.fromtimestamp(min(ts) / 1e7, TZ).isoformat(timespec='minutes'),
                    'last_message': datetime.datetime.fromtimestamp(max(ts) / 1e7, TZ).isoformat(timespec='minutes'),
                    'days_without_messages_gt2_since_0104': holes, 'sha256': hashlib.sha256(open(fn, 'rb').read()).hexdigest()}
json.dump(summary, open(os.path.join(out_dir, 'manifest.json'), 'w'), ensure_ascii=False, indent=2)
print(json.dumps(summary, ensure_ascii=False, indent=1))
