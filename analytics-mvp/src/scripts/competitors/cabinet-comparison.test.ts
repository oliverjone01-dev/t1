import {it,expect} from 'vitest';
import {JSDOM} from 'jsdom';
import {cabinetComparisonPage} from './cabinet-comparison.js';
import {competitorHeadersDecember as headers} from '../ozon/cabinet-supplements.js';
it('December comparison reads native named metrics after inserted/reordered columns',()=>{
 const row:any[]=headers.map(()=>null);row[0]='123';row[1]='Own';row[3]='Seller';
 for(const [name,value] of [['Заказано товаров',12],['Заказано на сумму',900],['Средняя цена',75],['Остаток на конец периода, штуки',4],['Показы всего',1000],['Посещения карточки товара',100],['Конверсия из показа в заказ',1.2],['Доля выкупа',80],['ДРР',6]] as const)row[headers.indexOf(name)]=value;
 row[headers.indexOf('Доля локальных продаж')]=99;
 const c={source_updated_at:'2026-12-07T22:05:00+03:00',captured_at:'2026-12-08T12:29:00+03:00',watch:[{sku:'123',role:'own',model:'Own',seller:'Seller',pair_own:''},{sku:'999',role:'comp',model:'Rival',seller:'Other',pair_own:'123'}],exports:[7,28].map(days=>({days,kind:'genglass-all',headers,rows:[row]}))};
 const dom=new JSDOM(cabinetComparisonPage(c),{runScripts:'dangerously'});
 const cells=[...dom.window.document.querySelectorAll('#compare-rows tr:first-child td')].slice(1).map(e=>e.textContent);
 expect(cells).toEqual(['12','900','75','4','1 000','100','1,2','80','6']);
 expect(dom.window.document.querySelector('#compare-rows tr:last-child')?.textContent).toContain('Нет данных');dom.window.close();
});
