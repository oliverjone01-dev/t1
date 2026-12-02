import {dockTargets,dockSummary} from './dock-model.mjs?rev=20261203-conflict-24';
import {QUADRANTS,statusGroup} from './model.mjs?rev=20261203-conflict-24';
import {icon} from './icons.mjs?rev=20261203-conflict-24';
// Speed for a manager (references: Linear keys and triage, Raycast palette, Superhuman one-at-a-time):
// shortcuts on the focused or hovered card, palette actions with key hints, a lasso and the morning triage.
// Every change goes through the dock's write path, so it is one undo step with the same no-op guard.
const CARD='.matrix-card,.task-card,.map-task,.day-board-card,.calendar-task-wrap,tr[data-row],.gantt-row';
const TYPING='input,textarea,select,[contenteditable],[contenteditable=""]';
const idOf=card=>{const v=card?.querySelector('[data-quick-id]')?.dataset.quickId;return v?decodeURIComponent(v):null};
export function shortcutTargets(today){
 const [due,priority]=dockTargets(today),byLabel=(g,label)=>g.targets.find(t=>t.label===label);
 return {
  Digit1:{...priority.targets[0]},Digit2:{...priority.targets[1]},Digit3:{...priority.targets[2]},Digit4:{...priority.targets[3]},KeyI:byLabel(priority,'Входящие'),
  KeyT:due.targets.find(t=>t.label==='Сегодня'),KeyN:due.targets.find(t=>t.label==='Завтра'),
  KeyW:due.targets.find(t=>t.label==='До конца недели')||null,KeyM:due.targets.find(t=>t.label==='До конца месяца')||null,
 };
}
export const KEY_HINTS={Digit1:'1',Digit2:'2',Digit3:'3',Digit4:'4',KeyI:'I',KeyT:'T',KeyN:'N',KeyW:'W',KeyM:'M'};
export function installSpeedKeys(host){
 let lastCard=null;
 const track=card=>{if(card)lastCard=card};
 document.addEventListener('focusin',e=>track(e.target.closest?.(CARD)));
 document.addEventListener('pointerover',e=>{if(e.pointerType==='mouse')track(e.target.closest?.(CARD))});
 // The task(s) a key acts on: the focused card, else the one under the mouse; a selection containing it acts as a whole.
 function context(){const card=document.activeElement?.closest?.(CARD)||(lastCard?.isConnected&&lastCard.matches(':hover')?lastCard:null);const id=idOf(card);
  const sel=host.selection();if(!id)return {ids:[],card:null};return {ids:sel.includes(id)&&sel.length>1?sel:[id],card}}
 const busy=()=>document.querySelector('dialog[open]')||document.documentElement.dataset.dragging;
 const apply=(ids,target)=>target&&ids.length&&host.apply(ids,target);
 // J / K walk the visible cards in reading order and focus them.
 function walk(step){const cards=[...document.querySelectorAll(CARD)].filter(c=>c.getClientRects().length&&idOf(c));if(!cards.length)return;
  const current=document.activeElement?.closest?.(CARD),i=cards.indexOf(current),next=cards[i<0?(step>0?0:cards.length-1):Math.max(0,Math.min(cards.length-1,i+step))];
  const focusable=next.matches('[tabindex],button,a[href]')?next:next.querySelector('.matrix-title,.row-open,.calendar-task,h3[tabindex],button,[tabindex]')||next;
  focusable.focus({preventScroll:true});next.scrollIntoView({block:'nearest',inline:'nearest'})}
 // After a key changes a card it is re-rendered (often in another quadrant): focus follows the same task.
 // React may commit the new board a moment later, so focus is retried a few times until the card is back.
 function refocus(id,tries=6){setTimeout(()=>{if(document.activeElement?.closest?.(CARD)&&idOf(document.activeElement.closest(CARD))===id)return;
  const card=[...document.querySelectorAll(CARD)].find(c=>idOf(c)===id&&c.getClientRects().length);if(!card){if(tries>1)refocus(id,tries-1);return}
  const f=card.matches('[tabindex],button,a[href]')?card:card.querySelector('.matrix-title,.row-open,.calendar-task,h3[tabindex],button,[tabindex]')||card;f.focus({preventScroll:true});card.scrollIntoView({block:'nearest',inline:'nearest'});
  if(tries>1&&!card.contains(document.activeElement))refocus(id,tries-1)},60)}
 document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||busy()||e.target.closest?.(TYPING))return;
  if(e.key==='?'){e.preventDefault();help();return}
  if(e.code==='KeyJ'||e.code==='KeyK'){e.preventDefault();walk(e.code==='KeyJ'?1:-1);return}
  if(!host.canEdit())return;
  const {ids,card}=context();if(!ids.length)return;
  if(e.code==='KeyE'){e.preventDefault();const r=card.getBoundingClientRect();host.openQuick(ids[0],r.left+16,r.top+16);return}
  if(e.code==='KeyX'){e.preventDefault();host.toggleSelect(ids[0]);return}
  const target=shortcutTargets(host.today())[e.code];if(!target)return;
  const keyboard=!!document.activeElement?.closest?.(CARD);
  e.preventDefault();Promise.resolve(apply(ids,target)).then(()=>{if(keyboard)refocus(ids[0])});
 });
 // Lasso: dragging on empty board space selects every card the frame touches (Shift adds to the selection).
 const lassoRoots='#board-ui,#task-list,#calendar-view,#grouped-board';let lasso=null;
 document.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='mouse'||e.button!==0||!host.canEdit()||busy())return;
  const root=e.target.closest?.(lassoRoots);if(!root||e.target.closest(CARD+',button,input,select,textarea,label,a,[role=tab],.matrix-drop-tray,.map-mode,.drop-dock,.board-zoom,summary'))return;
  lasso={x:e.clientX,y:e.clientY,root,add:e.shiftKey,box:null,hit:new Set()};
 },true);
 document.addEventListener('pointermove',e=>{
  if(!lasso)return;const dx=e.clientX-lasso.x,dy=e.clientY-lasso.y;
  if(!lasso.box){if(Math.hypot(dx,dy)<6)return;lasso.box=document.createElement('div');lasso.box.className='lasso-box';document.body.append(lasso.box);document.documentElement.dataset.lasso='true'}
  const l=Math.min(e.clientX,lasso.x),t=Math.min(e.clientY,lasso.y),w=Math.abs(dx),h=Math.abs(dy);
  Object.assign(lasso.box.style,{left:l+'px',top:t+'px',width:w+'px',height:h+'px'});
  const hit=new Set();for(const c of lasso.root.querySelectorAll(CARD)){const r=c.getBoundingClientRect();if(r.width&&r.right>l&&r.left<l+w&&r.bottom>t&&r.top<t+h){const id=idOf(c);if(id){hit.add(id);c.classList.add('is-lassoed')}}else c.classList.remove('is-lassoed')}
  lasso.hit=hit;
 },{passive:true});
 const endLasso=()=>{if(!lasso)return;const l=lasso;lasso=null;if(!l.box)return;l.box.remove();delete document.documentElement.dataset.lasso;
  document.querySelectorAll('.is-lassoed').forEach(c=>c.classList.remove('is-lassoed'));getSelection()?.removeAllRanges();
  if(l.hit.size){host.setSelection([...l.hit],l.add);host.toast(`Выбрано: ${l.add?host.selection().length:l.hit.size}. Перетащите любую из них, чтобы перенести все`)}};
 document.addEventListener('pointerup',endLasso,true);document.addEventListener('pointercancel',endLasso,true);
 // Shortcut sheet («?»).
 const sheet=document.createElement('dialog');sheet.className='modal small-modal shortcut-sheet';sheet.setAttribute('aria-labelledby','shortcut-title');
 sheet.innerHTML=`<div class="dialog-top"><h2 id="shortcut-title">Клавиши</h2><button class="icon-button" data-close-sheet aria-label="Закрыть">${icon('close')}</button></div>
 <p class="source-meta">Действуют на карточку в фокусе или под мышью; если она выбрана вместе с другими, на все выбранные.</p>
 <dl>${[['J / K','следующая и предыдущая карточка'],['1 2 3 4','Сделать сейчас, Развитие, Сделать позже, Отложить'],['I','во Входящие'],['T / N','срок сегодня / завтра'],['W / M','до конца недели / месяца'],['E','быстрая правка'],['X','выбрать карточку'],['Enter','открыть полностью'],['Cmd+K','команды и поиск'],['Cmd+Z / Shift','отменить / повторить'],['?','эта подсказка']].map(([k,v])=>`<dt><kbd>${k}</kbd></dt><dd>${v}</dd>`).join('')}</dl>`;
 document.body.append(sheet);sheet.querySelector('[data-close-sheet]').onclick=()=>sheet.close();sheet.addEventListener('click',e=>{if(e.target===sheet)sheet.close()});
 function help(){if(!sheet.open)sheet.showModal()}
 // Palette actions over the current task, with key hints.
 let paletteContext={ids:[],title:''};
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.code==='KeyK'){const c=context();paletteContext={ids:c.ids,title:c.ids.length>1?`Выбрано: ${c.ids.length}`:host.tasks().find(t=>t.id===c.ids[0])?.title||''}}},true);
 document.querySelector('#commands-open')?.addEventListener('pointerdown',()=>{const c=context();paletteContext={ids:c.ids,title:c.ids.length>1?`Выбрано: ${c.ids.length}`:host.tasks().find(t=>t.id===c.ids[0])?.title||''}},true);
 function commands(){
  const list=[{title:'Утренний разбор входящих',detail:`По одной карточке: ${inbox().length} во Входящих`,keys:'',run:()=>triage()},{title:'Клавиши доски',detail:'Шпаргалка',keys:'?',run:help}];
  const {ids,title}=paletteContext;if(!ids.length||!host.canEdit())return list;
  const keyed=shortcutTargets(host.today()),hint=t=>Object.entries(keyed).find(([,v])=>v&&v.field===t.field&&v.value===t.value)?.[0];
  for(const group of dockTargets(host.today()))for(const t of group.targets)list.push({title:`${group.title}: ${t.label}`,detail:`Для: ${title}`,keys:KEY_HINTS[hint(t)]||'',run:()=>apply(ids,t)});
  for(const name of host.people())list.push({title:`Назначить: ${name}`,detail:`Для: ${title}`,keys:'',run:()=>apply(ids,{field:'owner',value:name,label:name})});
  if(ids.length===1)list.push({title:'Быстрая правка',detail:`Для: ${title}`,keys:'E',run:()=>host.openQuick(ids[0],innerWidth/2-200,120)});
  return list;
 }
 // Morning triage: Inbox one card at a time, keys decide.
 const inbox=()=>host.tasks().filter(t=>!t.priority&&!statusGroup(t));
 const dlg=document.createElement('dialog');dlg.className='triage-dialog';dlg.setAttribute('aria-labelledby','triage-title');document.body.append(dlg);
 let queue=[],at=0,note='';
 function draw(){const id=queue[at],t=id&&host.tasks().find(x=>x.id===id);
  if(!t){dlg.innerHTML=`<div class="td-done"><h2 id="triage-title">Входящие разобраны</h2><p>${queue.length?`Разобрано задач: ${queue.length}.`:'Во Входящих пусто.'} Все изменения можно отменить: Cmd+Z после закрытия.</p><button type="button" class="button primary" data-td="close">Готово</button></div>`;dlg.querySelector('[data-td=close]').focus();return}
  const esc=host.esc,meta=[t.owner||'не назначен',t.due?`срок ${t.due.split('-').reverse().join('.')}`:'без срока',t.unit].filter(Boolean).join(', ');
  dlg.innerHTML=`<header><span class="eyebrow">Утренний разбор: ${at+1} из ${queue.length}</span><button type="button" class="icon-button" data-td="close" aria-label="Закрыть">${icon('close')}</button></header>
  <h2 id="triage-title">${esc(t.title)}</h2><p class="td-meta">${esc(meta)}</p>${t.description?`<p class="td-desc">${esc(t.description)}</p>`:''}
  <div class="td-group"><span>Приоритет</span>${QUADRANTS.map((q,i)=>`<button type="button" data-td="Digit${i+1}"><kbd>${i+1}</kbd>${esc(q.title)}</button>`).join('')}</div>
  <div class="td-group"><span>Срок</span>${[['KeyT','T','Сегодня'],['KeyN','N','Завтра'],['KeyW','W','До конца недели'],['KeyM','M','До конца месяца']].filter(([c])=>shortcutTargets(host.today())[c]).map(([c,k,l])=>`<button type="button" data-td="${c}"><kbd>${k}</kbd>${l}</button>`).join('')}</div>
  <div class="td-group"><span>Ответственный</span><input data-td-owner list="td-people" value="${esc(t.owner||'')}" placeholder="Имя и Enter" autocomplete="off"><datalist id="td-people">${host.people().map(p=>`<option value="${esc(p)}"></option>`).join('')}</datalist></div>
  <p class="td-note" role="status">${esc(note)}</p>
  <footer><button type="button" data-td="back" ${at?'':'disabled'}><kbd>←</kbd>Назад</button><button type="button" data-td="undo">Отменить последнее</button><button type="button" data-td="skip"><kbd>→</kbd>Пропустить</button></footer>`;
  note='';dlg.querySelector('[data-td=Digit1]')?.focus({preventScroll:true})}
 async function act(code){const id=queue[at];if(!id)return;const target=shortcutTargets(host.today())[code];if(!target)return;
  await host.apply([id],target);note=dockSummary(target,1);if(target.field==='priority')at++;draw()}
 function triage(){queue=host.ordered(inbox()).map(t=>t.id);at=0;note='';draw();if(!dlg.open)dlg.showModal()}
 dlg.addEventListener('click',async e=>{const b=e.target.closest('[data-td]');if(!b)return;const a=b.dataset.td;
  if(a==='close')dlg.close();else if(a==='skip'){at++;draw()}else if(a==='back'){at=Math.max(0,at-1);draw()}else if(a==='undo'){await host.undo();note='Последнее изменение отменено';draw()}else await act(a)});
 dlg.addEventListener('keydown',async e=>{if(e.target.matches('[data-td-owner]')){if(e.key==='Enter'&&!e.isComposing){e.preventDefault();const id=queue[at],name=e.target.value.trim();if(id){await host.apply([id],{field:'owner',value:name,label:name});note=name?`Ответственный: ${name}`:'Ответственный снят';draw()}}return}
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  if(e.key==='ArrowRight'){e.preventDefault();at++;draw()}else if(e.key==='ArrowLeft'){e.preventDefault();at=Math.max(0,at-1);draw()}
  else if(e.code==='KeyA'){e.preventDefault();const f=dlg.querySelector('[data-td-owner]');f?.focus();f?.select()}
  else if(shortcutTargets(host.today())[e.code]&&e.code!=='KeyI'){e.preventDefault();await act(e.code)}});
 // A «Разобрать» button sits next to the Inbox chip whenever there is something to sort.
 const chips=document.querySelector('#triage-chips');
 if(chips){const run=document.createElement('button');run.type='button';run.className='triage-run';run.hidden=true;run.onclick=()=>triage();chips.after(run);
  const sync=()=>{const n=host.canEdit()?inbox().length:0;run.hidden=!n;run.textContent=n?`Разобрать входящие: ${n}`:''};
  new MutationObserver(sync).observe(chips,{subtree:true,childList:true,characterData:true});sync()}
 return {commands,triage,help,inboxCount:()=>inbox().length};
}
