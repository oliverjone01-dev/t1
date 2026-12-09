import copy
import unittest
from competitor_units import percentage_points, repair_december_units
from accept_capture import accept
from test_catalog_capture import NOW

class CompetitorUnitsTests(unittest.TestCase):
    def fixture(self):
        # Full exact source headers are contract-validated in TypeScript.
        from pathlib import Path
        import json,re
        src=(Path(__file__).parents[2]/'src/scripts/ozon/cabinet-supplements.ts').read_text()
        headers=json.loads(re.search(r'export const competitorHeadersDecember=(\[.*?\]);',src).group(1))
        row=[None]*len(headers);row[0]='123'
        for k,v in {'Конверсия из показа в карточку':.0528,'Конверсия из показа в заказ':.0004,'Конверсия из поиска и каталога в корзину':.0008,'Конверсия из карточки в корзину':.0381,'Скидка':.001,'Доля суммы заказов по акциям':.229,'Доля локальных продаж':0,'Доля выкупа':90.654545,'ДРР':6.08}.items():row[headers.index(k)]=v
        return {'captured_at':'2026-11-09T09:00:00Z','source_updated_at':'2026-11-08T20:00:00Z','exports':[{'kind':kind,'days':days,'sha256':'a'*64,'headers':headers,'rows':[copy.deepcopy(row)]} for kind in ['genglass-all','tables','mirrors'] for days in [7,28]],'watch':[]}

    def corrected(self,old):
        new=copy.deepcopy(old);new['units']='percentage-points-v1'
        from competitor_units import DECEMBER_PERCENT_FIELDS
        for e in new['exports']:
            for i,h in enumerate(e['headers']):
                if h in DECEMBER_PERCENT_FIELDS:e['rows'][0][i]=percentage_points(e['rows'][0][i])
        return new

    def test_exact_unit_correction_preserves_observation_and_nonfraction_fields(self):
        old=self.fixture();new=self.corrected(old);self.assertTrue(repair_december_units(old,new))
        h=new['exports'][0]['headers'];r=new['exports'][0]['rows'][0]
        for label,value in {'Конверсия из показа в карточку':5.28,'Конверсия из показа в заказ':.04,'Доля суммы заказов по акциям':22.9,'Доля выкупа':90.654545,'ДРР':6.08}.items():self.assertEqual(r[h.index(label)],value)
        result,_=accept({'snapshots':[],'competitors':old},{'snapshots':[],'competitors':new},NOW)
        self.assertEqual(result['competitors'],new)

    def test_repair_cannot_repeat_or_change_timestamp_sha_or_other_metrics(self):
        old=self.fixture();new=self.corrected(old)
        self.assertFalse(repair_december_units(new,self.corrected(new)))
        for field in ['captured_at','source_updated_at','sha256','ДРР']:
            bad=copy.deepcopy(new)
            if field in ['captured_at','source_updated_at']:bad[field]='2026-11-08T09:00:00Z'
            elif field=='sha256':bad['exports'][0]['sha256']='b'*64
            else:bad['exports'][0]['rows'][0][bad['exports'][0]['headers'].index(field)]=608
            self.assertFalse(repair_december_units(old,bad))
        with self.assertRaisesRegex(ValueError,'roll back'):
            accept({'snapshots':[],'competitors':new},{'snapshots':[],'competitors':self.corrected(new)},NOW)

    def test_fresh_timestamp_cannot_remove_or_omit_unit_provenance(self):
        old=self.fixture();marked=self.corrected(old)
        for previous in [old,marked]:
            bad=copy.deepcopy(old);bad['captured_at']='2026-11-09T10:00:00Z'
            with self.assertRaisesRegex(ValueError,'provenance'):
                accept({'snapshots':[],'competitors':previous},{'snapshots':[],'competitors':bad},NOW)
        unchanged,_=accept({'snapshots':[],'competitors':old},{'snapshots':[],'competitors':old},NOW)
        self.assertEqual(unchanged['competitors'],old)
