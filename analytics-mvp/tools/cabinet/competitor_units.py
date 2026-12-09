"""Observed December fractions -> percentage points; historical schemas stay pp."""
import copy
from decimal import Decimal

DECEMBER_PERCENT_FIELDS = frozenset([
    'Доля локальных продаж', 'Конверсия из показа в карточку',
    'Конверсия из показа в заказ', 'Конверсия из поиска и каталога в корзину',
    'Конверсия из карточки в корзину', 'Скидка', 'Доля суммы заказов по акциям',
])


def percentage_points(value):
    return float(Decimal(str(value)) * 100)


def is_december(headers):
    return len(headers) == 38 and DECEMBER_PERCENT_FIELDS <= set(headers)


def repair_december_units(previous, incoming):
    """Only a deterministic correction of the exact same immutable observation.

    No timestamp, source SHA, identity, other cell or family may change. This
    supports repairing the initial fraction-valued import without a fake capture.
    TypeScript validates the complete header contract before this merge gate.
    """
    if 'units' in previous or incoming.get('units') != 'percentage-points-v1':
        return False
    expected = copy.deepcopy(previous)
    expected['units'] = 'percentage-points-v1'
    if len(expected.get('exports', [])) != 6:
        return False
    for exported in expected['exports']:
        headers = exported.get('headers', [])
        if not is_december(headers):
            return False
        indexes = [i for i, label in enumerate(headers) if label in DECEMBER_PERCENT_FIELDS]
        for row in exported['rows']:
            for i in indexes:
                if isinstance(row[i], (int, float)) and not isinstance(row[i], bool):
                    row[i] = percentage_points(row[i])
    return expected == incoming
