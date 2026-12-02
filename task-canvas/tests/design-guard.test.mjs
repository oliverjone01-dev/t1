// Design guard: rules from the owner's UI/UX knowledge base (§5, §8, §11, §13) checked on every CI run,
// so the level reached does not slide back. Each allowance names its reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';

const root=new URL('../public/',import.meta.url);
const list=async dir=>(await readdir(new URL(dir,root))).map(f=>dir+f);
const cssFiles=async()=>[...(await list('')).filter(f=>f.endsWith('.css')&&!f.includes('board-ui')),...(await list('weekly/')).filter(f=>f.endsWith('.css'))];
const blocks=css=>[...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].map(m=>({sel:m[1].trim(),body:m[2]}));

test('no text below 12 px (allowed: the label inside the 24 px progress ring)',async()=>{
  const bad=[];
  for(const f of await cssFiles())for(const {sel,body} of blocks(await readFile(new URL(f,root),'utf8')))
    for(const [,px] of body.matchAll(/font-size:\s*([\d.]+)px/g))if(Number(px)<12&&!/work-progress|progress-unit/.test(sel))bad.push(`${f}: ${sel.slice(-60)} ${px}px`);
  assert.deepEqual(bad,[]);
});

test('no layout animation of width, height or spacing (allowed: the sidebar fold, a user toggle)',async()=>{
  const bad=[];
  for(const f of await cssFiles())for(const {sel,body} of blocks(await readFile(new URL(f,root),'utf8')))
    if(/transition:[^;}]*\b(width|height|max-height|padding|margin)\b/.test(body)&&!/\.sidebar\b/.test(sel))bad.push(`${f}: ${sel.slice(-60)}`);
  assert.deepEqual(bad,[]);
});

test('no spring curves: cubic-bezier parameters stay within 0..1',async()=>{
  const bad=[];
  for(const f of await cssFiles()){const css=await readFile(new URL(f,root),'utf8');
    for(const [,args] of css.matchAll(/cubic-bezier\(([^)]*)\)/g)){const v=args.split(',').map(Number);if(v.some(x=>x<0||x>1))bad.push(`${f}: cubic-bezier(${args})`)}}
  assert.deepEqual(bad,[]);
});

test('no coloured side stripe thicker than 1 px on cards or notes',async()=>{
  const bad=[];
  for(const f of await cssFiles())for(const {sel,body} of blocks(await readFile(new URL(f,root),'utf8')))
    if(/border-(left|right):\s*([2-9]|\d{2,})px/.test(body))bad.push(`${f}: ${sel.slice(-60)}`);
  assert.deepEqual(bad,[]);
});

test('touch screens get 16 px inputs (iPhone zooms the page on smaller ones)',async()=>{
  const css=await readFile(new URL('cmo.css',root),'utf8');
  assert.match(css,/@media\(pointer:coarse\)\{:root :is\(input,select,textarea\)[^}]*font-size:16px/);
});

test('every animation in the shell layer honours reduced motion',async()=>{
  const css=await readFile(new URL('cmo.css',root),'utf8');
  assert.ok((css.match(/prefers-reduced-motion:reduce/g)||[]).length>=6);
});

test('no long or medium dashes in modules written for this board layer (owner rule: hyphen only)',async()=>{
  const files=['cmo-shell.mjs','board-zoom.mjs','quick-menu.mjs','quick-menu-model.mjs','editor-layout.mjs','drop-dock.mjs','dock-model.mjs','undo-model.mjs','card-peek.mjs','motion.mjs','speed-keys.mjs','cmo.css'];
  const bad=[];
  for(const f of files){const s=await readFile(new URL(f,root),'utf8');if(/[–—]/.test(s))bad.push(f)}
  assert.deepEqual(bad,[]);
});
