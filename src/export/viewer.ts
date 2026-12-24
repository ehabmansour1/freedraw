import { paperColor } from '@/engine/theme';
import type { Lang, Theme } from '@/engine/types';

/**
 * Style, controls and script of the exported page. The script is plain text on
 * purpose: it has to run by itself, from a file on somebody's disk, exactly as
 * written here. It never changes, so the page allows it by its fingerprint and
 * the browser refuses every other script.
 */

const ISLAND: Record<Theme, { back: string; ink: string; quiet: string; hover: string; on: string; onInk: string; line: string }> = {
  light: { back: '#ffffff', ink: '#1e1e1e', quiet: '#5c646c', hover: '#f1f3f5', on: '#e7f5ff', onInk: '#1864ab', line: '#e9ecef' },
  dark: { back: '#26272b', ink: '#e9ecef', quiet: '#aab1b8', hover: '#33353a', on: '#1b3a55', onInk: '#a5d8ff', line: '#3b3d44' },
  chalk: { back: '#294b3f', ink: '#f1f6f2', quiet: '#c7d8cf', hover: '#345c4e', on: '#f1e7b5', onInk: '#23392f', line: '#3f6b5b' },
};

export function viewerCss(theme: Theme, wide: boolean): string {
  const c = ISLAND[theme];
  const edge = theme === 'light' ? 'rgb(0 0 0/.05)' : 'rgb(255 255 255/.09)';
  return `
:root{color-scheme:${theme === 'light' ? 'light' : 'dark'}}
html,body{margin:0;height:100%;overflow:hidden;background:${paperColor(theme)};color:${c.ink};font:400 14px/1.4 'Tajawal','Segoe UI',Tahoma,system-ui,sans-serif}
#board{position:fixed;inset:0;width:100%;height:100%;display:block;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}
#board:focus{outline:none}
#board.moving,#board.moving a{cursor:grabbing}
#board a{cursor:pointer}
[data-off]{display:none}
.island{position:fixed;z-index:2;display:flex;align-items:center;gap:4px;padding:5px;background:${c.back};border-radius:10px;box-shadow:0 1px 5px rgb(0 0 0/.14),0 0 0 1px ${edge}}
.top{top:max(14px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);max-width:calc(100vw - 16px);box-sizing:border-box}
.zoom{bottom:max(14px,env(safe-area-inset-bottom));inset-inline-start:14px}
.hint{bottom:max(14px,env(safe-area-inset-bottom));inset-inline-end:14px;padding:8px 12px;font-size:12px;color:${c.quiet}}
.island button{min-height:34px;padding:0 12px;border:0;border-radius:7px;background:none;color:inherit;font:inherit;white-space:nowrap;cursor:pointer}
.island button:hover{background:${c.hover}}
.island button[aria-pressed=true]{background:${c.on};color:${c.onInk}}
.zoom button{min-width:34px;padding:0;font-size:19px;line-height:1}
:focus-visible{outline:2px solid ${c.onInk};outline-offset:1px}
.pct{min-width:50px;text-align:center;color:${c.quiet};direction:ltr;font-variant-numeric:tabular-nums}
.sep{align-self:center;width:1px;height:22px;margin:0 4px;background:${c.line}}
@media (pointer:coarse){.island button{min-height:42px}.zoom button{min-width:42px}}
@media (max-width:480px){.island{gap:2px}.island button{padding:0 8px}.zoom button{padding:0}.sep{margin:0 2px}.hint{max-width:44vw}}
@media (max-width:350px){.hint{display:none}}
@page{size:${wide ? 'landscape' : 'portrait'};margin:8mm}
@media print{.island{display:none}html,body{height:auto;overflow:visible}#board{position:static;height:calc(100vh - 2px)}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
`.replace(/\n/g, '');
}

const UI: Record<Lang, Record<string, string>> = {
  ar: {
    tools: 'أدوات العرض', lang: 'اللغة', all: 'عرض الكل', width: 'ملء العرض', print: 'طباعة', zoom: 'التكبير', out: 'تصغير', in: 'تكبير',
    hint: 'اسحب للتحريك · Ctrl مع العجلة للتكبير', touch: 'حرّك بإصبع · كبّر بإصبعين',
  },
  en: {
    tools: 'View', lang: 'Language', all: 'Fit all', width: 'Fit width', print: 'Print', zoom: 'Zoom', out: 'Zoom out', in: 'Zoom in',
    hint: 'Drag to move · Ctrl + wheel to zoom', touch: 'One finger moves · two fingers zoom',
  },
};

/** The controls, already in the language the page opens with, so they also read well without the script. */
export function viewerControls(lang: Lang): string {
  const t = UI[lang];
  const press = (l: Lang) => `aria-pressed="${l === lang}"`;
  return (
    `<div class="island top" role="toolbar" aria-label="${t.tools}" data-name="tools">` +
    `<button type="button" id="ar" lang="ar" ${press('ar')}>العربية</button><button type="button" id="en" lang="en" ${press('en')}>English</button>` +
    `<span class="sep"></span><button type="button" id="all" data-text="all">${t.all}</button>` +
    `<button type="button" id="width" data-text="width">${t.width}</button><button type="button" id="print" data-text="print">${t.print}</button></div>` +
    `<div class="island zoom" role="group" aria-label="${t.zoom}" data-name="zoom"><button type="button" id="out" aria-label="${t.out}" data-name="out">−</button>` +
    `<span class="pct" id="pct" role="status">100%</span><button type="button" id="in" aria-label="${t.in}" data-name="in">+</button></div>` +
    `<div class="island hint" id="hint">${t.hint}</div>`
  );
}

export const VIEWER_SCRIPT = `(function(){'use strict';
const $=function(id){return document.getElementById(id)};
const UI=${JSON.stringify(UI)};
const info=JSON.parse($('view').textContent);
const svg=$('board'),pct=$('pct'),root=document.documentElement;
const params=new URLSearchParams(location.search);
const known=function(l){return l==='ar'||l==='en'?l:null};
const KEY='freedraw.lang';
let kept=null;
try{kept=localStorage.getItem(KEY)}catch(e){/* files on disk may have no storage */}
let lang=known(params.get('lang'))||known(kept)||info.lang;

/* What the window shows: its top-left corner on the board, and pixels per unit. */
let at={x:0,y:0,k:1},waiting=0,printing=false;
const W=function(){return svg.clientWidth||innerWidth},H=function(){return svg.clientHeight||innerHeight};
const box=function(){return info.box[lang]};
function paint(){
  waiting=0;
  if(printing)return;
  svg.setAttribute('viewBox',[at.x,at.y,W()/at.k,H()/at.k].map(function(v){return +v.toFixed(2)}).join(' '));
  pct.textContent=Math.round(at.k*100)+'%';
}
function show(){if(!waiting)waiting=requestAnimationFrame(paint)}

/* Room for the bars at the top and at the bottom. */
const TOP=70,LOW=64,SIDE=20;
function fit(b){
  const k=Math.min((W()-SIDE*2)/b.w,(H()-TOP-LOW)/b.h,2);
  at={k:k,x:b.x+b.w/2-W()/2/k,y:b.y+b.h/2-(TOP+(H()-TOP-LOW)/2)/k};show();
}
const fitAll=function(){fit(box())};
/* A page may be about one place on the board (view.look), and ask for it again when its window changes. */
const fitLook=function(){fit((info.look||info.box)[lang])};
svg.addEventListener('look',fitLook);
function fitWidth(){
  const b=box(),k=Math.min((W()-SIDE*2)/b.w,2);
  at={k:k,x:b.x+b.w/2-W()/2/k,y:b.y-TOP/k};show();
}
function zoom(f,px,py){
  const b=box(),low=Math.min(.1,W()/b.w/3,H()/b.h/3),k=Math.min(8,Math.max(low,at.k*f));
  at={k:k,x:at.x+px/at.k-px/k,y:at.y+py/at.k-py/k};show();
}
const middle=function(f){zoom(f,W()/2,H()/2)};
function pan(dx,dy){at={k:at.k,x:at.x-dx/at.k,y:at.y-dy/at.k};show()}

/* The lines of the element under the pointer, or of the one that was tapped, stand out: that is how one follows a path. */
const THICK=1.8;
let lit=null;
function light(target){
  const node=target&&target.closest?target.closest('[data-node]'):null,next=node?node.dataset.node:null;
  if(next===lit)return;
  const each=function(n,f){if(n!==null)svg.querySelectorAll('[data-ends~="'+n+'"] path[stroke]').forEach(f)};
  each(lit,function(p){p.style.strokeWidth=''});
  each(next,function(p){p.style.strokeWidth=p.getAttribute('stroke-width')*THICK});
  lit=next;
}

function setLang(next,save){
  light(null);
  if(next!==lang){at.x=-(at.x+W()/at.k);lang=next}
  if(save)try{localStorage.setItem(KEY,lang)}catch(e){/* private mode */}
  const t=UI[lang],coarse=matchMedia('(pointer:coarse)').matches;
  root.lang=lang;root.dir=lang==='ar'?'rtl':'ltr';
  document.title=info.title[lang];svg.setAttribute('aria-label',info.title[lang]);
  ['ar','en'].forEach(function(l){
    $('draw-'+l).toggleAttribute('data-off',l!==lang);$(l).setAttribute('aria-pressed',String(l===lang));
  });
  document.querySelectorAll('[data-text]').forEach(function(n){n.textContent=t[n.dataset.text]});
  document.querySelectorAll('[data-name]').forEach(function(n){n.setAttribute('aria-label',t[n.dataset.name])});
  $('hint').textContent=coarse?t.touch:t.hint;
  show();
}

svg.addEventListener('wheel',function(e){
  e.preventDefault();
  const unit=e.deltaMode===1?16:e.deltaMode===2?H():1,dx=e.deltaX*unit,dy=e.deltaY*unit;
  if(e.ctrlKey||e.metaKey)zoom(Math.exp(-Math.max(-50,Math.min(50,dy))*.0045),e.clientX,e.clientY);
  else if(e.shiftKey&&!dx)pan(-dy,0);
  else pan(-dx,-dy);
},{passive:false});

/* One pointer moves the board, two also zoom it. */
const down=new Map();let moved=false;
const spot=function(){
  const p=Array.from(down.values()),q=p[1]||p[0];
  return{x:(p[0].x+q.x)/2,y:(p[0].y+q.y)/2,d:Math.hypot(p[0].x-q.x,p[0].y-q.y)};
};
svg.addEventListener('pointerdown',function(e){
  if(e.button>1)return;
  if(!down.size)moved=false;
  down.set(e.pointerId,{x:e.clientX,y:e.clientY});
});
svg.addEventListener('pointermove',function(e){
  const p=down.get(e.pointerId);
  if(!p)return;
  /* A small tremble must not swallow the click on a link. */
  if(!moved&&down.size<2&&Math.hypot(e.clientX-p.x,e.clientY-p.y)<5)return;
  if(!moved){moved=true;svg.classList.add('moving')}
  if(!svg.hasPointerCapture(e.pointerId))svg.setPointerCapture(e.pointerId);
  const a=spot();
  p.x=e.clientX;p.y=e.clientY;
  const b=spot();
  pan(b.x-a.x,b.y-a.y);
  if(a.d>10&&b.d>10)zoom(b.d/a.d,b.x,b.y);
});
function up(e){
  down.delete(e.pointerId);
  if(down.size)return;
  svg.classList.remove('moving');
  /* After the click that follows this event, so the next one counts again. */
  setTimeout(function(){moved=false});
}
svg.addEventListener('pointerup',up);
svg.addEventListener('pointercancel',up);
svg.addEventListener('click',function(e){if(moved)e.preventDefault();else light(e.target)},true);
/* A finger does not rest on anything, it taps. */
svg.addEventListener('pointerover',function(e){if(e.pointerType!=='touch'&&!moved)light(e.target)});
svg.addEventListener('pointerleave',function(e){if(e.pointerType!=='touch')light(null)});
svg.addEventListener('focusin',function(e){light(e.target)});
svg.addEventListener('dragstart',function(e){e.preventDefault()});

const STEP=80;
addEventListener('keydown',function(e){
  if(e.ctrlKey||e.metaKey||e.altKey)return;
  /* By position, so the keys also work while an Arabic keyboard is active. */
  const c=e.code,k=e.key;
  if(c==='Digit1'||c==='Numpad1')fitAll();
  else if(c==='Digit2'||c==='Numpad2')fitWidth();
  else if(c==='Equal'||c==='NumpadAdd'||k==='+')middle(1.2);
  else if(c==='Minus'||c==='NumpadSubtract'||k==='-')middle(1/1.2);
  else if(k==='ArrowLeft')pan(STEP,0);
  else if(k==='ArrowRight')pan(-STEP,0);
  else if(k==='ArrowUp')pan(0,STEP);
  else if(k==='ArrowDown')pan(0,-STEP);
  else return;
  e.preventDefault();
});

/* The middle of the window stays in the middle when its size changes. */
let last=[W(),H()];
addEventListener('resize',function(){
  if(printing)return;
  at.x+=(last[0]-W())/2/at.k;at.y+=(last[1]-H())/2/at.k;last=[W(),H()];show();
});
addEventListener('beforeprint',function(){
  light(null);printing=true;const b=box();
  svg.setAttribute('viewBox',[b.x,b.y,b.w,b.h].join(' '));
});
addEventListener('afterprint',function(){printing=false;show()});

$('all').onclick=fitAll;$('width').onclick=fitWidth;$('print').onclick=function(){print()};
$('in').onclick=function(){middle(1.2)};$('out').onclick=function(){middle(1/1.2)};
$('ar').onclick=function(){setLang('ar',true)};$('en').onclick=function(){setLang('en',true)};
setLang(lang,false);
if(info.look)fitLook();else if(params.get('view')==='all')fitAll();else fitWidth();
})();`;
