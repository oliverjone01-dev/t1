// Motion that answers an action and never lives on its own (references: View Transitions, Smooth Tab,
// Number Ticker, Magic Card, all toned down). Every piece turns itself off under «reduce motion».
const reduced=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;

// View switch and theme: only the board area cross-fades; header and rail stay put.
export function withTransition(kind,update){
 if(!document.startViewTransition||reduced()){update();return}
 const root=document.documentElement;root.dataset.vt=kind;
 try{const t=document.startViewTransition(update);t.ready.catch(()=>{});t.finished.catch(()=>{}).finally(()=>{if(root.dataset.vt===kind)delete root.dataset.vt})}
 catch{delete root.dataset.vt;update()}
}

// A number goes to its new value in 450 ms only when data changed; on first show it is simply there.
const tweens=new WeakMap();
export function tweenNumber(el,value){
 const next=Number(value)||0,shown=el.dataset.n===undefined?null:Number(el.dataset.n);el.dataset.n=String(next);
 cancelAnimationFrame(tweens.get(el)||0);
 if(shown===null||shown===next||reduced()||!el.isConnected){el.textContent=String(next);return}
 const start=performance.now(),from=shown;
 const step=now=>{const k=Math.min(1,(now-start)/450),e=1-Math.pow(1-k,3);el.textContent=String(Math.round(from+(next-from)*e));if(k<1)tweens.set(el,requestAnimationFrame(step))};
 tweens.set(el,requestAnimationFrame(step));
}

// The selected item's backdrop slides to the new item via clip-path (no width animation, no spring).
export function installSlidingPill(container,activeSelector,className){
 if(!container||container.querySelector(':scope>.sliding-pill'))return;
 const pill=document.createElement('span');pill.className='sliding-pill '+className;pill.setAttribute('aria-hidden','true');
 container.classList.add('has-sliding-pill');container.prepend(pill);
 let first=true;
 function place(){const active=container.querySelector(activeSelector);if(!active||!active.offsetWidth){pill.style.opacity='0';return}
  const W=container.scrollWidth,H=container.scrollHeight,l=active.offsetLeft,t=active.offsetTop,r=W-l-active.offsetWidth,b=H-t-active.offsetHeight;
  pill.style.width=W+'px';pill.style.height=H+'px';
  if(first||reduced())pill.style.transition='none';
  pill.style.clipPath=`inset(${t}px ${r}px ${b}px ${l}px round var(--pill-radius,8px))`;pill.style.opacity='1';
  if(first){first=false;requestAnimationFrame(()=>{pill.style.transition=''})}}
 new MutationObserver(()=>requestAnimationFrame(place)).observe(container,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-pressed','class','hidden']});
 new ResizeObserver(()=>requestAnimationFrame(place)).observe(container);
 place();
 return {place};
}

// A quiet accent glow follows the mouse over a card: 7 % of the accent, mouse only, never on touch.
const CARD='.matrix-card,.task-card,.map-task,.day-board-card,.calendar-task-wrap';
export function installPointerGlow(){
 let card=null,frame=0,x=0,y=0;
 document.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse'||reduced())return;const next=e.target.closest?.(CARD);
  if(next!==card){card?.classList.remove('has-glow');card=next;card?.classList.add('has-glow')}
  if(!card)return;x=e.clientX;y=e.clientY;if(frame)return;
  frame=requestAnimationFrame(()=>{frame=0;if(!card)return;const r=card.getBoundingClientRect();card.style.setProperty('--mx',(x-r.left)+'px');card.style.setProperty('--my',(y-r.top)+'px')})},{passive:true});
 document.addEventListener('pointerleave',()=>{card?.classList.remove('has-glow');card=null},true);
}
