// Codex Dock adapter modified 2026-12-18 by Xiayuxuann. GPL-3.0-only.
'use strict';
const shadow = dock.attachShadow({mode:'open'});
const tabs = {
  appearance:['外观','Appearance'], wallpaper:['壁纸','Wallpaper'], workspace:['工作区','Workspace'],
  mascot:['桌宠','Mascots'], ai:['AI','AI'], system:['系统','System']
};
const modules = {mascot:'hideMascot',wallpaper:'hideWallpaper',ai:'hideAI'};
let tab = 'appearance', query = '', modified = false, toastTimeout;
const el = (tag, cls, label) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (label != null) node.textContent = label;
  return node;
};
for (const file of ['tokens','layout','components','swiss','custom']) {
  const link = el('link'); link.rel = 'stylesheet';
  link.href = file === 'custom' ? 'dock.css' : `../upstream/vendor/prism-dock/dock-${file}.css`;
  link.onload = reportZones;
  shadow.append(link);
}
const sheet = el('aside','prism-dock'); sheet.setAttribute('aria-label','Prism Dock');
const rail = el('nav','dock-rail');
const head = el('header','dock-head');
const main = el('main','dock-main');
const handle = el('div','dock-resize-handle');
const feedback = el('div','feedback'); feedback.hidden=true; feedback.setAttribute('role','status');
sheet.append(handle,head,rail,main,feedback);
shadow.append(sheet);

function button(title, action, cls = 'action', symbol) {
  const b = el('button',cls, symbol ? null:title);
  b.type='button'; b.title=title; b.setAttribute('aria-label',title);
  if (symbol) { b.dataset.icon=symbol; b.append(icon(symbol,cls==='rail-btn'?19:16)); }
  b.onclick = action;
  return b;
}
function toast(message, undo) {
  clearTimeout(toastTimeout); feedback.hidden=false; feedback.textContent=message+' ';
  if (undo) feedback.append(button(text('撤销','Undo'), () => { feedback.hidden=true; undo(); }));
  toastTimeout=setTimeout(() => feedback.hidden=true, undo ? 6000:2500);
}
function go(id) {
  tab=id; query=''; modified=false; main.scrollTop=0; renderDock();
  if (tab==='system') checkLanguage();
}
const changed = () => Object.keys(defaults).filter(k=>prefs[k]!==defaults[k]);
function change(k,v,redraw=true) {
  update(k,v);
  if (['wallpaperTone','wallpaper','hideWallpaper'].includes(k)) syncWallpaperTone();
  if (redraw) renderDock();
  else updateCount();
}
function updateCount() {
  const pill = head.querySelector('.modified-pill');
  if (!pill) return;
  const n = changed().length;
  pill.hidden=!n && !modified;
  pill.textContent = `${text('已修改','Changed')} ${n}`;
  pill.classList.toggle('is-active', modified);
}
function renderDock() {
  const scroll = main.scrollTop;
  sheet.dataset.activeTab=tab;
  head.replaceChildren(); rail.replaceChildren();
  const group=el('div','rail-top-group');
  for (const [id,t] of Object.entries(tabs)) {
    if (prefs[modules[id]]) continue;
    const b=button(text(...t),()=>go(id),'rail-btn',id);
    b.classList.toggle('is-active',id===tab&&!query&&!modified);
    b.setAttribute('aria-pressed',String(id===tab)); group.append(b);
  }
  rail.append(group,button(text('管理模块','Manage modules'),()=>{go('system');main.querySelector('[data-modules]')?.scrollIntoView();},'rail-btn','plus'));
  const top=el('div','dock-head-top');
  const actions=el('div','dock-head-actions');
  const tool=(key,zh,en,fn)=>button(text(zh,en),fn,'head-btn',key);
  const pin=tool('pin','固定面板','Pin panel',()=>change('pinned',!prefs.pinned));
  pin.classList.toggle('is-active',prefs.pinned);pin.setAttribute('aria-pressed',String(prefs.pinned));
  const preview=tool('peek','按住预览','Hold to preview',()=>{});
  preview.onpointerdown=e=>{preview.setPointerCapture(e.pointerId);sheet.classList.add('is-peeking');};
  preview.onlostpointercapture=()=>sheet.classList.remove('is-peeking');
  actions.append(tool(dark?'theme':'sun','切换 Codex 深浅色','Toggle Codex theme',()=>applyTheme(dark?'crystal':'obsidian')),preview,pin,tool('close','关闭','Close',()=>toggle(false)));
  top.append(el('h2','dock-title',text(...tabs[tab])),actions);
  const search = el('div','dock-search-wrap');
  const input = el('input','dock-search-input'); input.type='search';input.value=query;
  input.placeholder=text('搜索设置','Search settings'); input.setAttribute('aria-label',input.placeholder);
  input.oninput = () => { query=input.value; main.scrollTop=0; renderBody(); };
  search.append(icon('search',15),input,button(text('已修改','Changed'),()=>{modified=!modified;renderDock();},'modified-pill'));
  head.append(top,search); updateCount(); renderBody(); main.scrollTop=scroll;
  reportZones();
}
function section(name, title, controls) {
  if (prefs[modules[name]] || (!query && !modified && name!==tab)) return;
  const group = el('section','dock-group');
  const h=el('div','group-head'); h.append(el('h3','group-title',title)); group.append(h);
  for (const [keys, label, create, keywords=''] of controls) {
    const list=keys.split(' ');
    if (modified && !list.some(k=>prefs[k]!==defaults[k])) continue;
    if (query && !`${title} ${label} ${keys} ${keywords} ${tabs[name].join(' ')}`.toLowerCase().includes(query.toLowerCase().trim())) continue;
    const row = el('div','ctrl-row'); row.dataset.pref=keys;
    const widget = create(row);
    if (label) row.append(el('span','ctrl-label',label));
    row.append(widget); group.append(row);
    if (list.includes('hideAI')) group.dataset.modules='';
  }
  if (group.childElementCount>1) main.append(group);
}
function check(k,zh,en) {
  const title=text(zh,en);
  return [k,title,()=>{
    const b=button(title,()=>{
      const previous=prefs[k]; change(k,!previous);
      if (k.startsWith('hide')) toast(text('模块已更新','Module updated'),()=>change(k,previous));
    },'prism-switch'); b.textContent=''; b.setAttribute('role','switch'); b.setAttribute('aria-checked',String(prefs[k]));return b;
  }];
}
function range(k,zh,en,min,max,unit='',step=1) {
  return [k,'',row=>{
    const group=el('div','ctrl-label-wrap'); group.style.flex='1';
    const label = text(zh,en); row.dataset.search=label;
    const line=el('div','pair'); const value=el('output','',prefs[k]+unit);
    const slider=el('input'); slider.type='range';slider.min=min;slider.max=max;slider.step=step;slider.value=prefs[k];slider.setAttribute('aria-label',label);
    slider.oninput=()=>{value.value=slider.value+unit;change(k,Number(slider.value),false);};
    slider.ondblclick=()=>change(k,defaults[k]);
    line.append(el('span','ctrl-label',label),value); group.append(line,slider); return group;
  },text(zh,en)];
}
function pick(k,zh,en,options) {
  const title=text(zh,en);
  return [k,title,()=>{
    const control=el('select');control.setAttribute('aria-label',title);
    for (const [id,option] of Object.entries(options)) control.add(new Option(option,id));
    control.value=String(prefs[k]);control.onchange=()=>{
      if (k==='language') { update(k,control.value);go('system');return; }
      change(k,typeof defaults[k]==='number'?Number(control.value):control.value);
    };
    return control;
  }];
}
function commands(keys, list) {
  return [keys,'',()=>{ const row=el('div','row-actions');
    for(const [zh,en,fn] of list) row.append(button(text(zh,en),fn));
    return row;
  },list.flat().filter(v=>typeof v==='string').join(' ')];
}
function themePalette() {
  const palette=el('div','palette');palette.style.width='100%';
  for (const [value, zh, en, bg, side, fg] of [
    ['obsidian','黑曜深色','Obsidian Dark','#0e0e11','#09090b','#e6e6eb'],
    ['charcoal','暖调炭黑','Warm Charcoal','#141413','#10100f','#e8e5de'],
    ['crystal','日光水晶','Daylight Crystal','#f4f7fb','#e8eef6','#202735'],
    ['alabaster','暖白瓷','Warm Alabaster','#f6f4ee','#ebe6dc','#302c26']]) {
    const item=button(text(zh,en),()=>applyTheme(value),'theme');
    const sample=el('div','sample');sample.style.cssText=`--bg:${bg};--side:${side};--fg:${fg}`;
    sample.append(el('i')); item.prepend(sample);item.setAttribute('aria-pressed',String(value===prefs.theme));palette.append(item);
  }
  return palette;
}
function swatches() {
  const group=el('div','choices');
  const labels={default:'默认',cobalt:'钴蓝',iris:'鸢尾紫',amber:'琥珀',mono:'灰色',warm:'暖橙'};
  for (const [name,color] of Object.entries(colors)) {
    const b=button(text(labels[name],name),()=>change('accent',name),'swatch'); b.textContent='';
    b.style.setProperty('--color',color); b.setAttribute('aria-pressed',String(prefs.accent===name));group.append(b);
  }
  return group;
}
function scenePresets() {
  const row=el('div','scene-presets');
  for (const [zh,en,values] of [
    ['沉浸','Ultra',{motion:true,glow:true,ripple:true,ambient:100,fps:60,enabled:true}],
    ['专注','Focus',{motion:true,glow:true,ripple:false,ambient:35,fps:30,enabled:false}],
    ['省电','Eco',{motion:false,glow:false,ripple:false,ambient:0,fps:15,enabled:false}]
  ]) {
    const b=button(text(zh,en),()=>{
      const previous=Object.fromEntries(Object.keys(values).map(k=>[k,prefs[k]]));
      const switchTo=settings=>{Object.assign(prefs,settings);store();apply();renderDock();};
      switchTo(values);
      toast(text('已应用预设','Preset applied'),()=>switchTo(previous));
    });
    b.setAttribute('aria-pressed',String(Object.entries(values).every(([k,v])=>prefs[k]===v)));
    row.append(b);
  }
  return row;
}
function renderBody() {
  releaseVials();
  releaseEffort();
  main.replaceChildren();
  section('appearance',text('Codex 全局主题','Codex theme'),[
    ['theme','',themePalette,'外观 配色 深色 暖色 主题 theme'],
    ['theme',text('跟随系统','Follow system'),()=>{
      const b=button(text('跟随系统','Follow system'),()=>applyTheme(prefs.theme==='auto'?(dark?'obsidian':'crystal'):'auto'),'prism-switch');
      b.textContent='';b.setAttribute('role','switch');b.setAttribute('aria-checked',String(prefs.theme==='auto'));return b;
    }],['accent',text('光效强调色','Effect accent'),swatches],
    ...(bridge ? [commands('theme', [['打开外观设置并立即同步','Open Appearance and sync now',syncAppearance]])] : [])
  ]);
  section('appearance',text('光效与动效','Light & motion'),[
    ['motion glow ripple ambient fps enabled','',scenePresets,'预设 沉浸 专注 省电 preset ultra focus eco'],
    check('glow','地平线辉光','Horizon glow'), check('ripple','字符涟漪','Glyph ripples'),
    range('ambient','环境光强度','Ambient light',0,100,'%'),range('tint','窗口色调','Window tint',0,20,'%'),
    check('motion','动态效果','Motion'),check('reduced','遵循系统减少动态效果','Respect reduced motion')
  ]);
  wallpaperSettings();
  section('workspace',text('窗口布局','Window layout'),[
    range('width','面板宽度','Panel width',380,560,' px'),check('pinned','保持面板打开','Keep panel open'),
    range('inset','棱镜图标右边距','Icon right inset',142,370,' px'),
    range('offset','桌宠垂直偏移','Vertical adjustment',-180,80,' px'),range('shift','桌宠水平偏移','Horizontal adjustment',-320,320,' px')
  ]);
  mascotSettings();
  codexControls();
  section('ai',text('用量显示','Usage display'),[
    check('dashboard','新聊天看板','New chat dashboard'),check('meter','上下文用量胶囊','Context capsule'),
    check('localStats','读取本地会话统计','Read local session statistics')
  ]);
  section('ai',text('Codex 互动','Codex interactions'),[
    check('typing','打字回应','Typing response'),check('reaction','指针回应','Pointer response'),
    commands('typing reaction', [['预览打字','Preview typing',()=>typing(true)],['预览完成','Preview completion',()=>stage?.notify('complete')]])
  ]);
  section('system',text('Prism 偏好设置','Prism preferences'),[
    pick('fps','光效帧率上限','Effect FPS limit',Object.fromEntries([15,30,60,120].map(n=>[n,n+text(' 帧/秒',' FPS')]))),
    check('pause','失焦时暂停','Pause on blur')
  ]);
  section('system',text('模块管理','Modules'),[check('hideWallpaper','隐藏壁纸模块','Hide wallpaper'),check('hideMascot','隐藏桌宠模块','Hide mascots'),check('hideAI','隐藏 AI 模块','Hide AI')]);
  section('system',text('维护','Maintenance'),[commands('reset',[
    ['重置 Prism','Reset Prism',()=>{const previous={...prefs};restore({...defaults,theme:prefs.theme});toast(text('设置已重置','Restored defaults'),()=>restore(previous));}],
    ['退出 Prism','Quit Prism',()=>send('stop')]
  ])]);
  if (!main.childElementCount) main.append(el('div','empty',text('没有匹配的设置','No matching settings')));
  const credits=el('footer','credits');
  const logo=el('img'); logo.src='../assets/logo.svg';logo.alt='';
  credits.append(logo,el('strong','', 'Obsidian Prism for Codex 0.1.5'),el('br'),text('独立社区移植版','Independent community port')+' · GPL-3.0-only',el('br'),
    text('原作 Obsidian Prism · RMvdesi 与上游贡献者','Based on Obsidian Prism by RMvdesi and contributors'),el('br'), 'https://github.com/RMvdesi/obsidian-prism');
  if (tab==='system') credits.append(el('br'),'https://github.com/Xiayuxuann/obsidian-prism-codex',el('br'),text('由 Xiayuxuann 移植 · 无官方背书','Port by Xiayuxuann · Unofficial'), ' · 2026-12-18');
  main.append(credits);
}
function restore(settings) {
  Object.assign(prefs,settings);localStorage.setItem(key,JSON.stringify(prefs));apply();go('system');
}
handle.onpointerdown=e=>{handle.setPointerCapture(e.pointerId);sheet.classList.add('is-resizing');};
handle.onpointermove=e=>{if (handle.hasPointerCapture(e.pointerId)) change('width',Math.min(560,Math.max(380,Math.round(innerWidth-e.clientX))),false);};
handle.onlostpointercapture=()=>{sheet.classList.remove('is-resizing');renderDock();};
handle.ondblclick=()=>change('width',420);
addEventListener('keydown', e=>{
  if (e.defaultPrevented || document.querySelector('.ag-cs-codex-backdrop')) return;
  if (e.altKey && e.shiftKey && e.code==='KeyP') { e.preventDefault();toggle();return; }
  if (!open) return;
  if (e.key==='Escape') {toggle(false);return;}
  if (shadow.activeElement?.matches('input,select')) return;
  if (e.key==='/' && !e.ctrlKey && !e.altKey && !e.metaKey) {e.preventDefault();head.querySelector('input').focus();return;}
  const id=Object.keys(tabs)[Number(e.key)-1]; if (id && !prefs[modules[id]]) go(id);
});
// WebView2 may transiently lose focus while Windows activates its owner.
function closeUnpinned() {
  if (open && !prefs.pinned && !selectingFile && !document.querySelector('.ag-cs-codex-backdrop')) toggle(false);
}
if (!bridge) window.addEventListener('blur',closeUnpinned);
apply();
loadWallpaper().catch(fail);
send('ready');
