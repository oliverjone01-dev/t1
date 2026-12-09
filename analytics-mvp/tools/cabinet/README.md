# Штатные отчёты кабинета GENGLASS

Этот адаптер публикует отдельный оперативный блок на `katya-voronka.html`.
Он не заменяет ряды Seller/Performance API, `reakciya.json`, цены или денежные расчёты.

Контракт v1: один день отчёта, компания GENGLASS, Europe/Moscow; сегодняшний
день неполный. Ключ строки: SKU + схема, ключ снимка: день + фаза
(`утро`, `вечер`, `once`). Повтор идемпотентен; уменьшение измеренного набора
того же снимка запрещено. Отсутствующая строка не означает нулевое значение.

Источник: штатный XLSX «Отчёт по дням», группировка по товарам. Поля отчёта
Q/S/W/AA/AC/P: показы всего, показы поиска/каталога, посещения карточки,
добавления в корзину, заказано штук, позиция поиска. Это наблюдаемые поля
отчёта, без расчёта конверсии, выручки, прибыли или рекламной атрибуции.
Суммы пяти счётчиков должны совпадать с итоговой строкой XLSX.

Ожидаемый список: полный свежий каталог всех статусов (количество сверяется
с интерфейсом) + SKU из последних 14 дней старых выгрузок и предыдущих
снимков. Полученные, совпавшие, пропущенные и дополнительные SKU показываются
отдельно. Неполный отчёт можно опубликовать только с явным охватом.

`prepare.py` принимает два свежих XLSX, видимое количество каталога, день,
время формирования отчёта с зоной и предыдущий публичный JSON из main.
Снимок старше трёх часов, другая компания/дата, повторные ключи,
неполный каталог, несходящиеся итоги и нечисловые значения блокируют пакет.
`prepared/` устанавливается атомарно после всех проверок. `manifest.json`
и `READY.json` остаются локальными. Публикуется только
`analytics-mvp/data/cabinet_capture.json` после строгого TS-валидатора,
предварительной сборки и smoke. При конфликте main пакет собирают заново
из последнего файла, а не затирают чужие снимки.

Цены, цена по карте, соинвест, компоненты бустинга, фактические тарифы FBS,
CPO, группы карточек и список конкурентов этим адаптером не обновляются.
Выгрузки этих семейств можно архивировать, но нельзя выдавать их за
проверенную замену старых данных. Нулевые K–N в шаблоне цен не являются
воронкой, вторая цена интерфейса не является ценой по карте.

Проверки: `python3 -B -m unittest discover -s tools/cabinet -p 'test_*.py'`
и `vitest run src/scripts/ozon/cabinet-capture.test.ts`.
Доступ, навигация, скачивание и расписание исполняются агентом во встроенном
браузере по локальному RUNBOOK.md; этот модуль не хранит сессию или секреты.


## Extended catalog and competitor adapter

The extended adapter includes additional fields: seller/buyer prices, stocks,
commercial conditions, names and complete competitor export metrics. Check the
existing permission scope for the destination before submitting this package.
The prior financial-plan permission does not expand cabinet_capture.json.
Raw XLSX, cost inputs, credentials and personal data remain local.

`prepare.py` retains the catalog downloaded during normal capture. Once catalogs
exist in the accepted payload, fresh funnel changes require a catalog from the
same phase and collection session. `supplement_package.py` restores archived
catalogs and six competitor exports. Historical submission needs the explicit
`--backfill-since` window. Operational instructions are at repository root:
`knowledge/episodes/2026-11/ozon-complete-data-operation.md`.

Before publication the workflow runs `verify_supplements.ts` on staged pages:
full latest catalog count, exact displayed prices, shared price history,
competitor windows and missing watchlist coverage. Source health checks
commissions, logistics and acquiring separately. Missing values never become zero.

## December native layouts

Daily reports accept historical position P and observed December position O.
Consumed metric headers are checked before mapping; additive controls match
the native total. Competitors accept exact historical 32/35-column and December
37-column native schemas, plus derived SKU. Locality and promotion remain
visible, and comparison readers resolve metrics by header. The November Tests
price table verifies its dated November observation; the catalog verifies the
latest realization price. Native files and personal order fields stay private.

December competitor conversions, discount, promotion share and locality use
source fractions and are normalized to percentage points. Buyout and DRR already
use percentage points and are retained. Historical 32/35-column formats retain
their existing units. `competitors.units=percentage-points-v1` records the new
basis. A one-time exact repair may normalize an unmarked December observation
with identical timestamps, hashes, identities and all other cells. Marked data
cannot be normalized again or changed under that same-observation exception.

December Dynamics uses a fraction with native format0% as well. V2 normalizes
this signed change to percentage points; it can be negative or exceed100%.
Legacy32/35-column Dynamics already uses percentage points. Raw imports now
record percentage-points-v2. An exact V1-to-V2 repair changes only Dynamics and
the marker, retaining observation timestamps, hashes, identities and all other
cells. Changed December inputs require V2; unchanged V1 remains readable for
migration. V2 cannot be normalized again. Source-unit evidence must enumerate
ALL percent-formatted source columns, with the explicit buyout exception.
The raw adapter inventories every used percent-formatted cell in the XLSX XML
(including native0% Dynamics), then compares the full set of columns to the
observed schema. December expects nine formatted percentage columns, with the
explicit buyout exception; legacy exports expect General formats. Missing or
new percentage columns fail before package generation. The check ignores the
unreliable worksheet dimension, so A1:A1 cannot hide the source data.
