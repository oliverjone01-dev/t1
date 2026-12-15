"""Observed December fractions -> percentage points; historical schemas stay pp."""
import copy
from decimal import Decimal

DECEMBER_PERCENT_FIELDS = frozenset([
    'Динамика', 'Доля локальных продаж', 'Конверсия из показа в карточку',
    'Конверсия из показа в заказ', 'Конверсия из поиска и каталога в корзину',
    'Конверсия из карточки в корзину', 'Скидка', 'Доля суммы заказов по акциям',
])


UNIT_VERSION = 'percentage-points-v2'
LEGACY_UNIT_VERSION = 'percentage-points-v1'


def percentage_points(value):
    return float(Decimal(str(value)) * 100)


def is_december(headers):
    return len(headers) == 38 and DECEMBER_PERCENT_FIELDS <= set(headers)


def canonical_competitor_headers(headers):
    """Normalize only the observed December volume-label punctuation variant."""
    result = list(headers)
    if is_december(result) and result[21] == 'Объем товара,':
        result[21] = 'Объем товара'
    return result


def repair_december_units(previous, incoming):
    """Only a deterministic correction of the exact same immutable observation.

    No timestamp, source SHA, identity, other cell or family may change. This
    supports repairing the initial fraction-valued import without a fake capture.
    TypeScript validates the complete header contract before this merge gate.
    """
    previous_units = previous.get('units')
    if previous_units not in (None, LEGACY_UNIT_VERSION) or incoming.get('units') != UNIT_VERSION:
        return False
    # V1 already normalized seven fields. Correct only the omitted Dynamics.
    fields = {'Динамика'} if previous_units == LEGACY_UNIT_VERSION else DECEMBER_PERCENT_FIELDS
    expected = copy.deepcopy(previous)
    expected['units'] = UNIT_VERSION
    if len(expected.get('exports', [])) != 6:
        return False
    for exported in expected['exports']:
        headers = exported.get('headers', [])
        if not is_december(headers):
            return False
        indexes = [i for i, label in enumerate(headers) if label in fields]
        for row in exported['rows']:
            for i in indexes:
                if isinstance(row[i], (int, float)) and not isinstance(row[i], bool):
                    row[i] = percentage_points(row[i])
    return expected == incoming


def validate_native_percent_fields(path, columns, december):
    """Check every used percent-formatted source column, independently of selection.

    Source buyout has a percent format but already carries percentage points;
    it is the explicit observed exception. Dimensions are deliberately ignored.
    """
    import zipfile
    import xml.etree.ElementTree as ET
    import re
    import posixpath
    ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    with zipfile.ZipFile(path) as archive:
        styles = ET.fromstring(archive.read('xl/styles.xml'))
        formats = {9: '0%', 10: '0.00%'}
        formats.update({int(x.get('numFmtId')): x.get('formatCode')
                        for x in styles.findall('m:numFmts/m:numFmt', ns)})
        percentage_styles = set()
        xfs = styles.findall('m:cellXfs/m:xf', ns)
        for i, xf in enumerate(xfs):
            code = formats.get(int(xf.get('numFmtId', '0')), '')
            code = re.sub(r'"[^"]*"|\\.', '', code)
            if '%' in code:
                percentage_styles.add(i)
        book = ET.fromstring(archive.read('xl/workbook.xml'))
        sheet = book.find('m:sheets/m:sheet', ns)
        rid = sheet.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id')
        rels = {x.get('Id'): x.get('Target') for x in ET.fromstring(archive.read('xl/_rels/workbook.xml.rels'))}
        target = rels[rid]
        target = target.lstrip('/') if target.startswith('/') else posixpath.normpath('xl/'+target)
        found = set()
        for row in ET.fromstring(archive.read(target)).findall('m:sheetData/m:row', ns):
            if int(row.get('r')) < 7:
                continue
            for cell in row.findall('m:c', ns):
                style = int(cell.get('s', '0'))
                if style >= len(xfs):
                    raise ValueError('Unknown native cell format')
                if style in percentage_styles:
                    column = re.sub(r'[0-9]', '', cell.get('r'))
                    found.add(columns.get(column, '<unknown column>'))
        expected = DECEMBER_PERCENT_FIELDS | {'Доля выкупа'} if december else set()
        if found != expected:
            raise ValueError('Native percentage-format schema mismatch: '+repr(sorted(found ^ expected)))
        return found
