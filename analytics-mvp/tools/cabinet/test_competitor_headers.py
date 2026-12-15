import copy
import unittest
import test_competitor_units
from competitor_units import canonical_competitor_headers


class CompetitorHeadersTests(unittest.TestCase):
    def headers(self):
        return copy.deepcopy(test_competitor_units.CompetitorUnitsTests().fixture()['exports'][0]['headers'])

    def test_observed_volume_comma_is_canonical_without_mutating_source(self):
        canonical = self.headers()
        native = canonical.copy()
        native[21] = 'Объем товара,'
        self.assertEqual(canonical_competitor_headers(native), canonical)
        self.assertEqual(native[21], 'Объем товара,')
        self.assertEqual(canonical_competitor_headers(canonical), canonical)

    def test_other_units_and_unknown_labels_are_not_silently_rewritten(self):
        for label in ['Объем товара, мл', 'Объем товара, л', 'Объем товара,,']:
            native = self.headers()
            native[21] = label
            self.assertEqual(canonical_competitor_headers(native), native)
        native = self.headers()
        native[8] = 'Заказано на сумму,'
        self.assertEqual(canonical_competitor_headers(native)[8], native[8])

    def test_historical_and_misplaced_headers_are_not_remapped(self):
        for size in [33, 36]:
            native = self.headers()[:size]
            native[21] = 'Объем товара,'
            self.assertEqual(canonical_competitor_headers(native), native)
        native = self.headers()
        native[20], native[21] = native[21], native[20]
        native[20] = 'Объем товара,'
        self.assertEqual(canonical_competitor_headers(native), native)

    def test_duplicates_are_preserved_for_strict_schema_rejection(self):
        native = self.headers()
        native[21] = 'Объем товара,'
        native[22] = 'Объем товара'
        result = canonical_competitor_headers(native)
        self.assertEqual(len(result), 38)
        self.assertLess(len(set(result)), len(result))


if __name__ == '__main__':
    unittest.main()
