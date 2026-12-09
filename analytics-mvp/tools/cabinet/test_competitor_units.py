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
        for k,v in {'Динамика':.195,'Конверсия из показа в карточку':.0528,'Конверсия из показа в заказ':.0004,'Конверсия из поиска и каталога в корзину':.0008,'Конверсия из карточки в корзину':.0381,'Скидка':.001,'Доля суммы заказов по акциям':.229,'Доля локальных продаж':0,'Доля выкупа':90.654545,'ДРР':6.08}.items():row[headers.index(k)]=v
        return {'captured_at':'2026-11-09T09:00:00Z','source_updated_at':'2026-11-08T20:00:00Z','exports':[{'kind':kind,'days':days,'sha256':'a'*64,'headers':headers,'rows':[copy.deepcopy(row)]} for kind in ['genglass-all','tables','mirrors'] for days in [7,28]],'watch':[]}

    def corrected(self,old):
        new=copy.deepcopy(old);new['units']='percentage-points-v2'
        from competitor_units import DECEMBER_PERCENT_FIELDS
        for e in new['exports']:
            for i,h in enumerate(e['headers']):
                if h in DECEMBER_PERCENT_FIELDS:e['rows'][0][i]=percentage_points(e['rows'][0][i])
        return new

    def test_exact_unit_correction_preserves_observation_and_nonfraction_fields(self):
        old=self.fixture();new=self.corrected(old);self.assertTrue(repair_december_units(old,new))
        h=new['exports'][0]['headers'];r=new['exports'][0]['rows'][0]
        for label,value in {'Динамика':19.5,'Конверсия из показа в карточку':5.28,'Конверсия из показа в заказ':.04,'Доля суммы заказов по акциям':22.9,'Доля выкупа':90.654545,'ДРР':6.08}.items():self.assertEqual(r[h.index(label)],value)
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

    def test_v1_migration_changes_only_dynamics_without_fake_new_capture(self):
        raw=self.fixture();v1=self.corrected(raw);v1['units']='percentage-points-v1'
        for e in v1['exports']:e['rows'][0][e['headers'].index('Динамика')]=.195
        fixed=self.corrected(raw)
        self.assertTrue(repair_december_units(v1,fixed))
        actual,_=accept({'snapshots':[],'competitors':v1},{'snapshots':[],'competitors':fixed},NOW)
        self.assertEqual(actual['competitors'],fixed)
        broken=copy.deepcopy(fixed)
        h=broken['exports'][0]['headers'];broken['exports'][0]['rows'][0][h.index('Конверсия из показа в карточку')]=528
        self.assertFalse(repair_december_units(v1,broken))
        fresh=copy.deepcopy(v1);fresh['captured_at']='2026-11-09T10:00:00Z'
        with self.assertRaisesRegex(ValueError,'provenance'):
            accept({'snapshots':[],'competitors':fixed},{'snapshots':[],'competitors':fresh},NOW)

    def test_dynamics_is_signed_change_and_can_exceed_one_hundred_percent(self):
        self.assertEqual(percentage_points('1.275'),127.5)
        self.assertEqual(percentage_points('-.5'),-50)
        for raw,expected in [(1.275,127.5),(-.5,-50)]:
            previous=self.fixture()
            for e in previous['exports']:e['rows'][0][e['headers'].index('Динамика')]=raw
            fixed=self.corrected(previous)
            self.assertTrue(repair_december_units(previous,fixed))
            self.assertEqual(fixed['exports'][0]['rows'][0][fixed['exports'][0]['headers'].index('Динамика')],expected)

    def test_native_format_inventory_catches_an_omitted_or_new_percentage_field(self):
        import tempfile
        from pathlib import Path
        from openpyxl import Workbook
        from openpyxl.utils import get_column_letter
        from competitor_units import DECEMBER_PERCENT_FIELDS, validate_native_percent_fields
        labels=sorted(DECEMBER_PERCENT_FIELDS|{'Доля выкупа'})+['Заказано на сумму']
        columns={get_column_letter(i+1):name for i,name in enumerate(labels)}
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'native.xlsx';book=Workbook();sheet=book.active
            for i,label in enumerate(labels,1):
                sheet.cell(5,i,label);cell=sheet.cell(8,i,.195)
                cell.number_format='0%' if label=='Динамика' else '0.00%' if label!='Заказано на сумму' else 'General'
            book.save(path)
            self.assertEqual(validate_native_percent_fields(path,columns,True),set(labels[:-1]))
            dynamic=sheet.cell(8,labels.index('Динамика')+1);dynamic.number_format='General';book.save(path)
            with self.assertRaisesRegex(ValueError,'schema mismatch'):validate_native_percent_fields(path,columns,True)
            dynamic.number_format='0%';sheet.cell(8,len(labels)).number_format='0.00%';book.save(path)
            with self.assertRaisesRegex(ValueError,'schema mismatch'):validate_native_percent_fields(path,columns,True)

    def test_legacy_general_format_and_bad_dimension_are_checked_without_hiding_rows(self):
        import tempfile,zipfile,re
        from pathlib import Path
        from openpyxl import Workbook
        from openpyxl.utils import get_column_letter
        from competitor_units import DECEMBER_PERCENT_FIELDS, validate_native_percent_fields
        labels=sorted(DECEMBER_PERCENT_FIELDS|{'Доля выкупа'})
        columns={get_column_letter(i+1):name for i,name in enumerate(labels)}
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/'native.xlsx';book=Workbook();sheet=book.active
            for i,label in enumerate(labels,1):sheet.cell(5,i,label);sheet.cell(8,i,19.5)
            book.save(path);self.assertEqual(validate_native_percent_fields(path,columns,False),set())
            for i in range(1,len(labels)+1):sheet.cell(8,i).number_format='0.00%'
            book.save(path)
            with zipfile.ZipFile(path) as archive:parts={name:archive.read(name) for name in archive.namelist()}
            parts['xl/worksheets/sheet1.xml']=re.sub(rb'<dimension ref="[^"]+"/>',b'<dimension ref="A1:A1"/>',parts['xl/worksheets/sheet1.xml'])
            with zipfile.ZipFile(path,'w') as archive:
                for name,content in parts.items():archive.writestr(name,content)
            self.assertEqual(validate_native_percent_fields(path,columns,True),set(labels))
