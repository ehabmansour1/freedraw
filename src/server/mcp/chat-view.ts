import type { McpServer } from '@modelcontextprotocol/server';
import type { Box, Lang, Scene, Theme } from '@/engine/types';
import { pageParts, type PageParts } from '@/export/html';
import { mirrorBox } from '@/export/view';
import { viewerControls, VIEWER_SCRIPT } from '@/export/viewer';
import { withPictures } from '../draw/pictures';
import { openStudio } from '../draw/studio';
import { siteUrl } from '../env';

/**
 * The board inside a chat, for AI apps that show interactive views (MCP Apps,
 * specification of 2026-01-26). The view is a fixed page in a sealed frame. The
 * drawing comes with the answer of the tool, so the frame never has to ask this
 * site for anything but fonts. It is the page that people download as a file,
 * with the same script.
 */

export const VIEW_URI = 'ui://freedraw/board.html';
const MIME = 'text/html;profile=mcp-app';
/** Where the drawing travels in the answer. AI apps keep this part from the model. */
export const PAGE = 'app.freedraw/page';

export interface ChatPage extends PageParts {
  controls: string;
  /** Where the button leads. */
  link: string;
}

/** An answer can have 4.5 MB. Without its pictures, a board stays far below that. */
const MOST_PICTURES = 1_500_000;
const MOST = 3_500_000;

/** Why there is nothing to see. The link still opens the board. */
export interface NoPage {
  none: 'empty' | 'large';
  link: string;
}

/** `place`: the part of the board it is about, in BASE space. */
export async function chatPage(boardId: string, scene: Scene, o: { lang: Lang; theme: Theme; link: string; place?: Box }): Promise<ChatPage | NoPage> {
  if (!scene.elements.length) return { none: 'empty', link: o.link };
  await openStudio();
  const { parts } = await pageParts(await withPictures(boardId, scene, MOST_PICTURES), { lang: o.lang, theme: o.theme }, siteUrl());
  if (parts.drawing.length > MOST) return { none: 'large', link: o.link };
  const seen = (lang: Lang, place: Box) => (lang === scene.settings.baseLang ? place : mirrorBox(place));
  const look = o.place && { ar: seen('ar', o.place), en: seen('en', o.place) };
  return { ...parts, view: { ...parts.view, ...(look && { look }) }, controls: viewerControls(o.lang), link: o.link };
}

const WORDS = {
  ar: { open: 'فتح في رسم حُر', full: 'ملء الشاشة', empty: 'هذه اللوحة فارغة حتى الآن.', large: 'اللوحة كبيرة على هذا العرض. افتحها في رسم حُر.', other: 'افتح اللوحة في رسم حُر لتراها.' },
  en: { open: 'Open in freedraw', full: 'Full screen', empty: 'This board is still empty.', large: 'This board is too large to be shown here. Open it in freedraw.', other: 'Open the board in freedraw to see it.' },
};

const STYLE = `
html,body{margin:0;font:400 14px/1.5 system-ui,sans-serif}
#note{padding:20px}
#print{display:none}
/* Between the messages of a chat, moving up and down belongs to the chat. */
body:not(.full) #board{touch-action:pan-y}
body:not(.full) #width{display:none}
@media (max-width:480px){body:not(.full) #all{display:none}}
`;

const SCRIPT = `(function(){'use strict';
const WORDS=${JSON.stringify(WORDS)};
const byId=function(id){return document.getElementById(id)};
let count=0,host={},shown=false,refit=function(){};
const waiting=new Map();
const post=function(m){parent.postMessage(Object.assign({jsonrpc:'2.0'},m),'*')};
const ask=function(method,params){return new Promise(function(resolve){const id=++count;waiting.set(id,resolve);post({id:id,method:method,params:params})})};
const tell=function(method,params){post({method:method,params:params||{}})};

function startViewer(){${VIEWER_SCRIPT}}

function mode(){
  const full=host.displayMode==='fullscreen';
  if(full===document.body.classList.contains('full'))return;
  document.body.classList.toggle('full',full);
  refit();
}
function button(id,text,run){
  const b=document.createElement('button');
  b.type='button';b.id=id;b.textContent=text;b.onclick=run;
  return b;
}
function relabel(){
  const t=WORDS[document.documentElement.lang]||WORDS.en;
  ['open','full'].forEach(function(id){if(byId(id))byId(id).textContent=t[id]});
}
function show(result){
  if(shown)return;
  const page=result&&result._meta&&result._meta['${PAGE}'],data=result&&result.structuredContent||{};
  const link=page?page.link:data.link,go=function(){ask('ui/open-link',{url:link})};
  if(!page||page.none){
    const t=/^ar/.test(host.locale||'')?WORDS.ar:WORDS.en,first=result&&result.content&&result.content[0];
    document.documentElement.dir=t===WORDS.ar?'rtl':'ltr';
    byId('note').textContent=result&&result.isError&&first&&first.text||t[page?page.none:'other'];
    if(link)byId('note').append(document.createElement('br'),button('open',t.open,go));
    return size();
  }
  shown=true;
  byId('note').remove();
  byId('page').textContent=page.css;
  byId('view').textContent=JSON.stringify(page.view);
  byId('board').innerHTML=page.drawing;
  byId('board').setAttribute('viewBox',page.viewBox);
  byId('controls').innerHTML=page.controls;
  const bar=document.querySelector('.top');
  if((host.availableDisplayModes||[]).includes('fullscreen'))bar.append(button('full','',function(){
    ask('ui/request-display-mode',{mode:document.body.classList.contains('full')?'inline':'fullscreen'}).then(function(r){if(r&&r.mode){host.displayMode=r.mode;mode()}});
  }));
  bar.append(button('open','',go));
  size((page.view.look||page.view.box)[page.view.lang]);
  /* The chat gives the frame its height a moment later. */
  setTimeout(function(){
    startViewer();
    relabel();
    new MutationObserver(relabel).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
    /* What the message is about, or the whole board, until somebody moves it. */
    const start=page.view.look?'look':'all';
    let goal=start;
    const fit=function(){
      if(goal==='all')byId('all').onclick();
      else if(goal)byId('board').dispatchEvent(new Event('look'));
    };
    ['pointerdown','keydown','wheel'].forEach(function(type){addEventListener(type,function(e){
      if(e.target.closest&&e.target.closest('.top'))return;
      if(type!=='wheel'||e.ctrlKey||document.body.classList.contains('full'))goal=null;
    },true)});
    byId('all').addEventListener('click',function(){goal='all'});
    addEventListener('resize',fit);
    refit=function(){goal=goal||start;fit()};
    fit();
  },150);
}
/* As high as the board needs at this width, within reason. */
function size(box){
  const h=box?Math.round(Math.min(560,Math.max(300,(innerWidth-40)*box.h/box.w+140))):120;
  tell('ui/notifications/size-changed',{height:h});
}
addEventListener('message',function(e){
  const m=e.data;
  if(e.source!==parent||!m||m.jsonrpc!=='2.0')return;
  if(m.method===undefined){const done=waiting.get(m.id);waiting.delete(m.id);if(done)done(m.result);return}
  if(m.method==='ui/notifications/tool-result')show(m.params);
  else if(m.method==='ui/notifications/host-context-changed'){Object.assign(host,m.params);mode()}
  else if(m.id!==undefined)post({id:m.id,result:{}});
});
/* The wheel turns the chat, not the board, unless the board fills the screen. */
addEventListener('wheel',function(e){if(!document.body.classList.contains('full')&&!e.ctrlKey&&!e.metaKey)e.stopImmediatePropagation()},true);
/* A sealed frame opens no pages by itself. */
addEventListener('click',function(e){
  const a=e.target.closest&&e.target.closest('a[href]');
  if(!a||e.defaultPrevented)return;
  e.preventDefault();ask('ui/open-link',{url:a.getAttribute('href')});
});
ask('ui/initialize',{protocolVersion:'2026-01-26',appInfo:{name:'freedraw',version:'1.0.0'},appCapabilities:{availableDisplayModes:['inline','fullscreen']}}).then(function(r){
  host=r&&r.hostContext||{};mode();tell('ui/notifications/initialized');
});
})();`;

export const VIEW = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>freedraw</title><style id="page"></style><style>${STYLE}</style></head>
<body>
<p id="note"></p>
<svg id="board" xmlns="http://www.w3.org/2000/svg" role="group" text-rendering="geometricPrecision"></svg>
<div id="controls"></div>
<script type="application/json" id="view">{}</script>
<script>${SCRIPT}</script>
</body>
</html>`;

export function addView(server: McpServer) {
  const ui = {
    csp: { resourceDomains: [siteUrl()] },
    prefersBorder: true,
    availableDisplayModes: ['inline', 'fullscreen'],
  };
  server.registerResource('board', VIEW_URI, { title: 'Board', description: 'Shows a board inside the chat.', mimeType: MIME, _meta: { ui } }, (uri) => ({
    contents: [{ uri: uri.href, mimeType: MIME, text: VIEW, _meta: { ui } }],
  }));
}
