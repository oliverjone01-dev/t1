'use strict';
const $ = s => document.querySelector(s);
const all = s => [...document.querySelectorAll(s)];
const menu = $('#menuBtn'), nav = $('#navigation'), viewer = $('#viewer'), request = $('#request');
function toggleMenu(open) {
  nav.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
  menu.querySelector('use').setAttribute('href', open ? '#close' : '#menu');
}
menu.onclick = () => toggleMenu(!nav.classList.contains('open'));
document.addEventListener('click', e => { if (!menu.contains(e.target)) toggleMenu(false); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && nav.classList.contains('open')) { toggleMenu(false); menu.focus(); }
});
for (const modal of [request,viewer]) {
  modal.querySelector('.dismiss').onclick = () => modal.close();
  modal.onclick = e => { const r = modal.getBoundingClientRect(); if (e.target === modal && (modal === viewer || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) modal.close(); };
}
const thumbs = all('.thumbs button'), photo = $('#photo'), big = $('#big'), expand = $('#expand');
let current = 0;
function choose(index) {
  current = (index + thumbs.length) % thumbs.length;
  const item = thumbs[current], {photo:id,desc} = item.dataset;
  photo.srcset = 'assets/'+id+'-s.webp 800w, assets/'+id+'.webp '+(id==='plan'?1920:id==='seat'?1497:1536)+'w';
  photo.src = 'assets/'+id+'.webp';
  photo.alt = desc; photo.classList.toggle('wide', ['plan','seat'].includes(id));
  $('.count').textContent = (current+1)+' / '+thumbs.length;
  thumbs.forEach(t => t.setAttribute('aria-pressed',String(t===item)));
  const rail = $('.thumbs'), left = item.getBoundingClientRect().left - rail.getBoundingClientRect().left;
  if (left < 0 || left + item.offsetWidth > rail.clientWidth + 1) rail.scrollLeft += left;
}
thumbs.forEach((t,i) => { t.onclick = () => choose(i); });
const details = [
  ['07','Портрет и надпись',$('#detailText').textContent,'Портрет на стекле'],
  ['flowers','Белая магнолия','Крупный цветок занимает нижнюю часть стеклянной панели. Выше можно разместить короткую памятную надпись.','Цветок и памятная надпись на панели цветника'],
  ['seat','Скамья и столик','На спинке скамьи и по краю столика вырезаны лепестки. Оба изделия из нержавеющей стали можно добавить к заказу отдельно.','Скамья и столик у стеклянной ограды'],
  ['entry','Стеклянная ограда','Между каменными столбиками стоят прозрачные секции с цветочным рисунком. Ограждение подбираем по размерам участка и рассчитываем отдельно.','Стеклянная ограда со стороны входа']
];
let detail = 0, mode = 'gallery', slide = 0;
function showSlide(index) {
  const count = mode === 'gallery' ? thumbs.length : details.length;
  slide = (index + count) % count;
  const t = thumbs[slide], d = details[slide];
  big.src = 'assets/' + (mode==='gallery' ? t.dataset.photo : d[0]) + '.webp';
  big.alt = mode==='gallery' ? t.dataset.desc : d[3];
  $('#viewer p').textContent = (slide+1)+' / '+count+' · '+ (mode==='gallery' ? t.textContent : d[1]);
}
function openPhoto(type, index) {
  mode = type;
  showSlide(index);
  viewer.showModal();
}
expand.onclick = () => openPhoto('gallery',current);
$('#detailOpen').onclick = () => openPhoto('detail',detail);
function selectDetail(index) {
  detail = index;
  const [id,title,copy,alt] = details[index];
  $('#detailPhoto').src = 'assets/'+id+'-s.webp';
  $('#detailPhoto').alt = alt;
  $('#detailTitle').textContent = title;
  $('#detailText').textContent = copy;
  all('[data-detail]').forEach(t => t.setAttribute('aria-pressed',String(Number(t.dataset.detail) === index)));
}
all('[data-detail]').forEach(t => t.onclick = () => { selectDetail(Number(t.dataset.detail)); if(innerWidth<=760 && $('.detail').getBoundingClientRect().bottom>innerHeight-70) $('.parts').scrollIntoView({block:'start'}); });
viewer.addEventListener('close', () => mode==='gallery' ? choose(slide) : selectDetail(slide));
for(const area of [$('.gallery'), viewer]){
  const move = dir => area===viewer ? showSlide(slide+dir) : choose(current+dir);
  area.querySelector('.prev').onclick = () => move(-1);
  area.querySelector('.next').onclick = () => move(1);
  area.addEventListener('keydown', e => {
    if(!['ArrowLeft','ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    move(e.key==='ArrowRight' ? 1 : -1);
    if(thumbs.includes(e.target)) thumbs[current].focus({preventScroll:true});
  });
  const image = area===viewer ? big : expand;
  let start;
  image.addEventListener('touchstart', e => { start = e.touches.length===1 ? e.touches[0] : null; }, {passive:true});
  image.addEventListener('touchend', e => {
    if(!start) return;
    const dx=e.changedTouches[0].clientX-start.clientX, dy=e.changedTouches[0].clientY-start.clientY;
    if(Math.abs(dx)>40 && Math.abs(dx)>1.5*Math.abs(dy)) { if(e.cancelable)e.preventDefault(); move(dx<0 ? 1 : -1); }
    start=null;
  },{passive:false});
}
const selects = all('#choices select'), note = $('#note'), statusText = $('#status'), fallback = $('#fallback');
function updateKit(){
  $('#selection').textContent = selects[0].value + (selects[3].selectedIndex ? ' · '+selects[3].value : '');
}
selects.forEach(s => s.onchange = updateKit);
window.addEventListener('pageshow',updateKit);
let text='';
function prepare(){
  text = $('#orderText').textContent + (note.value.trim() ? '\n'+note.value.trim() : '');
  const body = encodeURIComponent(text);
  $('#sendWa').href = 'https://wa.me/79163311641?text='+body;
  $('#sendMail').href = 'mailto:info@glass-memory.ru?subject='+encodeURIComponent($('#modalTitle').textContent+' · Белая магнолия')+'&body='+body;
  statusText.textContent='';
  fallback.hidden=true;
}
note.oninput=prepare;
all('[data-order],[data-question]').forEach(b=>b.onclick=()=>{
  const question=b.hasAttribute('data-question');
  $('#modalTitle').textContent=question ? 'Вопрос о памятнике' : 'Запрос на расчёт';
  const base=question ? 'Здравствуйте! Хочу уточнить детали заказа памятника «Белая магнолия».' : 'Здравствуйте! Рассчитайте, пожалуйста, стоимость памятника «Белая магнолия».';
  $('#orderText').textContent=[base,...selects.map((s,i)=>['Комплект','Размер стелы','Оформление','Дополнительно'][i]+' — '+s.value)].join('\n');
  prepare();
  request.showModal();
  request.scrollTop=0;
});
$('#copy').onclick=async()=>{
  try { await navigator.clipboard.writeText(text); statusText.textContent='Текст скопирован.'; }
  catch { fallback.hidden=false; fallback.value=text; fallback.focus(); fallback.select(); statusText.textContent='Выделили текст. Скопируйте его вручную.'; }
};
const floating = $('.floating');
function watch(){
  floating.hidden = $('#config').getBoundingClientRect().bottom > 0 || $('.final').getBoundingClientRect().top < innerHeight;
}
window.addEventListener('scroll',watch,{passive:true});
window.addEventListener('resize',watch);
watch();
for(const img of document.images){
  function missing(){
    const file=img.getAttribute('src')||'';
    if(file.startsWith('data:') || !file) return;
    img.removeAttribute('srcset');
    if(file.endsWith('.webp') && !/-(s|t)\.webp$|logo/.test(file)){
      img.src=file.replace('.webp','-s.webp');
      return;
    }
    const label=img.closest('.brand') ? 'Glass Memory' : img.alt ? 'Изображение недоступно' : '';
    const box=img.closest('.brand')?'0 0 160 60':'0 0 320 180';
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+box+'"><rect width="100%" height="100%" fill="#edf1e8"/><text x="50%" y="52%" fill="#005a36" text-anchor="middle" font-family="Arial" font-size="17">'+label+'</text></svg>';
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    img.classList.add('unavailable');
  }
  img.addEventListener('error',missing);
  img.addEventListener('load',()=>{if(!img.src.startsWith('data:')) img.classList.remove('unavailable')});
  if(img.getAttribute('src') && img.complete && !img.naturalWidth) missing();
}
