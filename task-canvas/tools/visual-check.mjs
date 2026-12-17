// Start visual-lab.mjs first. Requires Playwright and local Chrome.
// Optional PLAYWRIGHT_PATH points to an existing Playwright ESM entry.
const {chromium}=await import(process.env.PLAYWRIGHT_PATH||'playwright');
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chrome',headless:true});
const errors=[];
async function run(width){
 const p=await browser.newPage({viewport:{width,height:width<500?740:820},isMobile:width<500,hasTouch:width<800,reducedMotion:width<500?'reduce':'no-preference',timezoneId:'Europe/Moscow'});
 const base='http://127.0.0.1:4198/',kind=width===320?'worst':'demo';
 const shot=name=>process.env.SHOTS?p.screenshot({path:process.env.SHOTS+'/'+name+width+'.png'}):undefined;
 const go=async path=>{await p.goto(base+path+'&theme='+(width===320?'dark':'light'));await p.waitForTimeout(360)};
 const check=async name=>{
   const result=await p.evaluate(()=>{
    let d=document.querySelector('dialog[open]');
    const a=Array.from(document.querySelectorAll('.topbar,.week-header,.segments,.report-task,.report-headings,.report-task-actions,.calendar-period,.calendar-toolbar,.gantt-toolbar,.workspace .board-zoom,dialog[open],.week-main #table,.work-context,.triage-strip,.workspace-summary-rail,.calendar-day,.calendar-grid,.matrix-navigation,#report-settings,.report-tools,.list-task-tools')).filter(e=>e.clientWidth&&e.scrollWidth-e.clientWidth>3).map(e=>[e.id||e.className,e.scrollWidth-e.clientWidth]);
    return [document.documentElement.scrollWidth-innerWidth,...a.slice(0,4)]
   }); assert.deepEqual(result,[0],name+' overflow '+JSON.stringify(result))
 };
 p.setDefaultTimeout(10000);
 p.on('pageerror',e=>errors.push([width,e.message.slice(0,90)]));
 try{
 await go('weekly/?mode=report&data='+kind);
 const plan=p.locator('.report-side[aria-label^="План"] .report-task:has(a)').first();
 await plan.waitFor();await check('open');
 const input=p.locator('#search');
 await input.fill('zzzz-test-none');await p.locator('#report-grid .empty').waitFor();
 await input.fill('');await plan.waitFor();
 for(const z of ['75','150','100']){await p.selectOption('#report-zoom',z);await check(z)}
 await p.click('#report-settings');await p.fill('#report-find',kind==='worst'?'Согласование':'медиа');await check('settings');await shot('options');
 await p.locator('#report-dialog [value=apply]').click();
 await plan.locator('.report-task-title a').click({button:'right'});
 const frame=p.frameLocator('#report-editor-frame');
 const menu=frame.locator('.quick-menu[open]');
 await menu.waitFor();await p.waitForTimeout(300);
 assert(await menu.locator('textarea').isEditable());await menu.locator('textarea').fill('Новая задача '+width);
 if(width===1440){
  await p.setViewportSize({width:375,height:660});await p.waitForTimeout(300);
  assert((await menu.boundingBox()).x===0);
  await p.setViewportSize({width,height:820});await p.waitForTimeout(300)
 }
 await shot('menu');
 await menu.locator('[data-qm-open]').click();
 const editor=frame.locator('#editor[open]');await editor.waitFor();
 assert.equal(await editor.locator('[name=title]').inputValue(),'Новая задача '+width);
 await editor.locator('[name=description]').fill('Проверено '+width);
 await shot('drawer');
 await editor.locator('#save-task').click();
 await p.getByText('Новая задача '+width,{exact:true}).first().waitFor();
 console.log(width,'saved');await p.reload();await p.getByText('Новая задача '+width,{exact:true}).first().waitFor();
 await p.locator('#sidebar-toggle').click();await p.locator('#controls-toggle').click();
 await p.reload();await p.waitForTimeout(350);
 assert.equal(await p.locator('html').getAttribute('data-sidebar-folded'),'true');
 await p.click('#sidebar-toggle'); if(width>=768)await p.click('#controls-toggle');
 await go('?mode=calendar&data='+kind);await check('month');
 const peek=p.locator('.calendar-day-count:visible').first();
 if(await peek.count()){await peek.click();await p.locator('.calendar-peek').waitFor();await shot('peek');await check('peek')}
 await p.click('[data-calendar-today]');await p.waitForTimeout(400);await check('day');await shot('day');
 for(const id of ['ctx-period','ctx-view','ctx-filters']){
  const trigger=p.locator('.ctx-trigger[aria-controls="'+id+'"]');
  if(!await trigger.isVisible())continue;
  await trigger.click();
  const panel=p.locator('#'+id);await panel.waitFor();await p.waitForTimeout(250);
  const box=await panel.boundingBox();
  assert(box.x>=0&&box.x+box.width<=width+1,id+' off screen');
  await p.keyboard.press('Escape');await panel.waitFor({state:'hidden'});
 }
 await p.locator('[data-calendar-view=week]').first().click();await p.waitForTimeout(350);await check('week');await shot('week');
 for(const mode of ['list','owners','time','gantt','priority']){
 await p.locator('[data-mode='+mode+']').click();await p.waitForTimeout(340);await check(mode);
 const zoom=p.locator('.workspace > :is(.board-zoom,.zoom-controls):visible').first();
 if(await zoom.count()){const z=await zoom.boundingBox(),b=await p.locator('.board-area').boundingBox();assert(z.y>=b.y+b.height-1,'zoom overlap')}
 }
 await go('weekly/?mode=report&data=error');await p.locator('#retry-load:visible').waitFor();await p.click('#retry-load');await check('offline');await shot('offline');
 console.log('passed flows',width);
 }catch(e){errors.push([width,e.message.slice(0,280)]);await shot('flowfail')}
 finally{await p.close()}
}
try{await Promise.all([320,390,768,1440].map(run));console.log('errors',errors)}finally{await browser.close()}
process.exitCode=errors.length?1:0
