// Codex Dock adapter modified 2026-12-22 by Xiayuxuann. GPL-3.0-only.
'use strict';
const shadow = dock.attachShadow({mode:'open'});
const tabs = {
  appearance:['外观','Appearance'], wallpaper:['壁纸','Wallpaper'], workspace:['工作区','Workspace'],
  mascot:['桌宠','Mascots'], ai:['AI','AI'], system:['系统','System']
};
const modules = {mascot:'hideMascot',wallpaper:'hideWallpaper'};
let tab = 'appearance', query = '', modified = false, toastTimeout;
const el = (tag, cls, label) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (label != null) node.textContent = label;
  return node;
};
if (embedded) {
  const css=el('style');css.textContent=embedded.assets.dock+'\n.prism-dock{-webkit-app-region:no-drag}';shadow.append(css);
} else for (const file of ['tokens','layout','components','swiss','custom']) {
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
  syncUpdateBadge();
  const top=el('div','dock-head-top');
  const actions=el('div','dock-head-actions');
  const tool=(key,zh,en,fn)=>button(text(zh,en),fn,'head-btn',key);
  const pin=tool('pin','固定面板','Pin panel',()=>change('pinned',!prefs.pinned));
  pin.classList.toggle('is-active',prefs.pinned);pin.setAttribute('aria-pressed',String(prefs.pinned));
  const preview=tool('peek','按住预览','Hold to preview',()=>{});
  preview.onpointerdown=e=>{preview.setPointerCapture(e.pointerId);sheet.classList.add('is-peeking');};
  preview.onlostpointercapture=()=>sheet.classList.remove('is-peeking');
  const flip=()=>applyTheme(scheme.warm ? (dark?'alabaster':'charcoal') : (dark?'crystal':'obsidian'));
  actions.append(tool(dark?'theme':'sun','切换 Codex 深浅色','Toggle Codex theme',flip),preview,pin,tool('close','关闭','Close',()=>toggle(false)));
  top.append(el('h2','dock-title',text(...tabs[tab])),actions);
  const search = el('div','dock-search-wrap');
  const input = el('input','dock-search-input'); input.type='search';input.value=query;
  // The native settings adapter locates Codex's search box by its accessible name.
  input.placeholder=text('搜索 Prism 设置','Search Prism settings'); input.setAttribute('aria-label',input.placeholder);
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
    if (name==='system' && list.includes('hideAI')) group.dataset.modules='';
  }
  if (group.childElementCount>1) main.append(group);
}
function check(k,zh,en,inverted=false) {
  const title=text(zh,en);
  return [k,title,()=>{
    const b=button(title,()=>{
      const previous=prefs[k]; change(k,!previous);
      if (k.startsWith('hide')) toast(text('模块已更新','Module updated'),()=>change(k,previous));
    },'prism-switch'); b.textContent=''; b.setAttribute('role','switch'); b.setAttribute('aria-checked',String(inverted?!prefs[k]:prefs[k]));return b;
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
const prismVersion='0.1.8';
let releaseState={status:'idle'};
let overlayFallback=false;
let shortcutOnly, savingStartup=false;
function startupSwitch(label) {
  const b=button(label,()=>{
    savingStartup=true;
    b.disabled=true;
    send(shortcutOnly?'startup:auto':'startup:shortcut');
  },'prism-switch');
  b.textContent='';
  b.setAttribute('role','switch');
  b.setAttribute('aria-checked',String(!!shortcutOnly));
  b.disabled=savingStartup || shortcutOnly==null;
  return b;
}
function syncUpdateBadge() {
  const system=rail.querySelector('.rail-btn[data-icon=system]');
  if (!system) return;
  const hasUpdate=releaseState.status==='available';
  if (hasUpdate) system.dataset.update='1';
  else delete system.dataset.update;
  system.title=text(...tabs.system)+(hasUpdate ? text(' · 有新版本',' · Update available'):'');
  system.setAttribute('aria-label',system.title);
}
function releaseControls() {
  const {status,tag,percent}=releaseState;
  const box=el('div','release');
  const row=el('div','row-actions');
  const star=button(text('在 GitHub 上为项目点 Star','Star this project on GitHub'),()=>{
    if (bridge) send('github');
    else window.open('https://github.com/Xiayuxuann/obsidian-prism-codex','_blank','noopener,noreferrer');
  },'project-star','ai'); // Reuse the Dock's five-point star glyph.
  row.append(el('span','release-version','Prism v'+prismVersion));
  if (macOS) {
    row.append(el('span','ctrl-desc',text('macOS 预览版','macOS preview')),star);
    box.append(row);
    return box;
  }
  const messages={
    network:text('无法连接 GitHub，请检查网络。','Could not reach GitHub. Check your connection.'),
    limited:text('GitHub 请求过多，请稍后重试。','GitHub rate limit reached. Try again later.'),
    invalid:text('版本或文件校验失败，已停止更新。','Release verification failed. Update stopped.'),
    restored:text('新版未能启动，已恢复上一版本。','Startup failed. Restored the previous version.'),
    failed:text('安装未完成，请重试或手动更新。','Installation did not finish. Retry or update manually.')
  };
  const note=el('div','ctrl-desc',messages[status]);
  note.setAttribute('role','status');
  if (status==='available') {
    const notes=button(text('版本说明','Release notes'),()=>send('update:notes'),'release-notes');
    notes.textContent=tag;
    row.append(notes);
    const install=button(text('下载并安装','Install update'),e=>{
      if (e.detail>1) return;
      e.currentTarget.disabled=true;
      send('update:install');
    });
    note.append(text('安装包未签名。保留设置，仅重启 Prism。','Unsigned installer. Keeps settings and restarts only Prism.'));
    const actions=el('div','row-actions');
    actions.append(install,button(text('稍后','Later'),()=>{
      send('update:dismiss');
      releaseState={status:'idle'};syncUpdateBadge();box.replaceWith(releaseControls());
    }));
    box.append(row,note,actions);
  } else {
    const busy={checking:text('检查中…','Checking…'),downloading:percent+'%',cancelling:text('取消中…','Cancelling…'),installing:text('安装中…','Installing…')};
    const label=messages[status] ? text('重试','Retry'):text('检查更新','Check for updates');
    const check=button(busy[status] || label,e=>{
      e.currentTarget.disabled=true;
      send('update:check');
    });
    check.disabled=!!busy[status];
    if (status==='current') {
      check.textContent=text('已是最新版','Up to date');
      check.setAttribute('aria-label',check.textContent+' · '+label);
    }
    if (bridge) row.append(check);
    box.append(row);
    if (messages[status]) {
      box.append(note);
      if (bridge) {
        const links=el('div','row-actions');
        links.append(button(text('打开发布页','Open releases'),()=>send('update:releases'),'release-notes'));
        box.append(links);
      }
    }
    if (status==='downloading') {
      row.append(button(text('取消下载','Cancel download'),e=>{
        e.currentTarget.disabled=true;
        send('update:cancel');
      },'release-cancel','close'));
      const bar=el('progress');bar.max=100;bar.value=percent;
      bar.setAttribute('aria-label',text('下载进度','Download progress'));box.append(bar);
    }
  }
  row.append(star);
  return box;
}
bridge?.addEventListener('message',({data})=>{
  if (embedded && data.type==='startup') {
    shortcutOnly=data.shortcutOnly;
    savingStartup=false;
    const b=main.querySelector('[data-pref=shortcutOnly] button');
    if (b) { b.disabled=false; b.setAttribute('aria-checked',String(shortcutOnly)); }
    if (data.failed) toast(text('未能保存启动方式','Could not save startup preference'));
    return;
  }
  if (data.type==='overlayFallback') {overlayFallback=true;return;}
  if (data.type==='linkFailed') return toast(text('无法打开浏览器','Could not open the browser'));
  if (data.type!=='update') return;
  const changed=releaseState.status!==data.status;
  releaseState=data;
  if (changed) syncUpdateBadge();
  const box=open && main.querySelector('.release');
  if (!box) return;
  const bar=box.querySelector('progress');
  if (bar && data.status==='downloading') {
    bar.value=data.percent;
    box.querySelector('.action').textContent=data.percent+'%';
  } else box.replaceWith(releaseControls());
});
function syncThemeControls() {
  if (!open) return;
  // Search/filter results and mounted quota canvases can change with the theme.
  if (modified || query || tab==='ai') { renderDock(); return; }
  const mode=head.querySelector('[data-icon=theme],[data-icon=sun]');
  const next=dark?'theme':'sun';
  if (mode && mode.dataset.icon!==next) {
    mode.dataset.icon=next;
    mode.replaceChildren(icon(next,16));
  }
  for (const item of main.querySelectorAll('.theme')) item.setAttribute('aria-pressed',String(item.dataset.value===prefs.theme));
  main.querySelector('[data-pref=theme] [role=switch]')?.setAttribute('aria-checked',String(prefs.theme==='auto'));
  updateCount();
}
function themePalette() {
  const palette=el('div','palette');palette.style.width='100%';
  for (const [value, zh, en] of [
    ['obsidian','黑曜深色','Obsidian Dark'],['charcoal','暖调炭黑','Warm Charcoal'],
    ['crystal','日光水晶','Daylight Crystal'],['alabaster','暖白瓷','Warm Alabaster']]) {
    const {bg,card,ink}=palettes[value];
    const item=button(text(zh,en),()=>applyTheme(value),'theme');
    item.dataset.value=value;
    const sample=el('div','sample');sample.style.cssText=`--bg:${bg};--side:${card};--fg:${ink}`;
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
  section('appearance',macOS?text('当前窗口主题','Window theme'):text('Codex 全局主题','Codex theme'),[
    ['theme','',themePalette,'外观 配色 深色 暖色 主题 theme'],
    ['theme',text('跟随系统','Follow system'),()=>{
      const b=button(text('跟随系统','Follow system'),()=>applyTheme(prefs.theme==='auto'?(dark?'obsidian':'crystal'):'auto'),'prism-switch');
      b.textContent='';b.setAttribute('role','switch');b.setAttribute('aria-checked',String(prefs.theme==='auto'));return b;
    }],['accent',text('光效强调色','Effect accent'),swatches],
    ...(bridge && !embedded ? [commands('theme', [['打开外观设置并立即同步','Open Appearance and sync now',syncAppearance]])] : [])
  ]);
  section('appearance',text('光效与动效','Light & motion'),[
    ['motion glow ripple ambient fps enabled','',scenePresets,'预设 沉浸 专注 省电 preset ultra focus eco'],
    check('glow','地平线辉光','Horizon glow'), check('ripple','字符涟漪','Glyph ripples'),
    pick('darkAuraStyle','暗色光谱','Dark spectrum',{prism:text('棱镜','Prism'),neon:text('霓虹','Neon')}),
    pick('darkAura','暗色辉光','Dark glow',{subtle:text('柔和','Subtle'),balanced:text('均衡','Balanced'),vivid:text('鲜明','Vivid')}),
    pick('convRipple','对话涟漪','Chat ripples',{off:text('关闭','Off'),subtle:text('轻微','Subtle'),medium:text('适中','Medium'),full:text('完整','Full')}),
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
  const usageToggle=check('hideAI','启用 AI 看板与试管','Enable AI dashboard and vial',true);
  section('ai',text('用量显示','Usage display'),[
    usageToggle,
    ...prefs.hideAI ? [] : [check('dashboard','新聊天看板','New chat dashboard'),check('meter','上下文试管','Context vial'),
      check('localStats','读取本地会话统计','Read local session statistics')]
  ]);
  codexControls();
  section('ai',text('Codex 互动','Codex interactions'),[
    check('typing','打字回应','Typing response'),check('reaction','指针回应','Pointer response'),
    commands('typing reaction', [['预览打字','Preview typing',()=>typing(true)],['预览完成','Preview completion',()=>stage?.notify('complete')]])
  ]);
  section('system',text('Prism 偏好设置','Prism preferences'),[
    pick('fps','光效帧率上限','Effect FPS limit',Object.fromEntries([15,30,60,120].map(n=>[n,n+text(' 帧/秒',' FPS')]))),
    check('pause','失焦时暂停','Pause on blur')
  ]);
  section('system',text('模块管理','Modules'),[check('hideWallpaper','隐藏壁纸模块','Hide wallpaper'),check('hideMascot','隐藏桌宠模块','Hide mascots'),usageToggle]);
  const startupLabel=text('仅通过 Codex (Prism) 启动','Only start with Codex (Prism)');
  section('system',text('维护','Maintenance'),[
    ['mode','',()=>el('span','ctrl-desc',embedded ? text('内嵌模式','Embedded mode') : overlayFallback ? text('内嵌连接未成功，正在使用兼容模式','Embedded connection failed. Using compatibility mode.') : text('兼容模式 · WebView2','Compatibility mode · WebView2'))],
    ...embedded && !macOS ? [['shortcutOnly',startupLabel,()=>startupSwitch(startupLabel),'内存 内嵌 兼容 memory embedded overlay']] : [],
    ['release','',releaseControls,macOS?'版本 星标 version github star':'检查更新 升级 版本 星标 update version github star'],
    commands('reset',[
      ['重置 Prism','Reset Prism',()=>{const previous={...prefs};restore({...defaults,theme:prefs.theme});toast(text('设置已重置','Restored defaults'),()=>restore(previous));}],
      ['退出 Prism','Quit Prism',()=>send('stop')]
    ])
  ]);
  if (!main.childElementCount) main.append(el('div','empty',text('没有匹配的设置','No matching settings')));
  const credits=el('footer','credits');
  const logo=el('img'); logo.src=embedded?.assets.logo || '../assets/logo.svg';logo.alt='';
  credits.append(logo,el('strong','','Obsidian Prism for Codex '+prismVersion),el('br'),text('独立社区移植版','Independent community port')+' · GPL-3.0-only',el('br'),
    text('原作 Obsidian Prism · RMvdesi 与上游贡献者','Based on Obsidian Prism by RMvdesi and contributors'),el('br'), 'https://github.com/RMvdesi/obsidian-prism');
  if (tab==='system') credits.append(el('br'),'https://github.com/Xiayuxuann/obsidian-prism-codex',el('br'),text('由 Xiayuxuann 移植 · 无官方背书','Port by Xiayuxuann · Unofficial'), ' · 2026-12-18');
  main.append(credits);
}
function restore(settings) {
  Object.assign(prefs,settings);store();apply();go('system');
}
handle.onpointerdown=e=>{handle.setPointerCapture(e.pointerId);sheet.classList.add('is-resizing');};
handle.onpointermove=e=>{if (handle.hasPointerCapture(e.pointerId)) change('width',Math.min(560,Math.max(380,Math.round(innerWidth-e.clientX))),false);};
handle.onlostpointercapture=()=>{sheet.classList.remove('is-resizing');renderDock();};
handle.ondblclick=()=>change('width',420);
addEventListener('keydown', e=>{
  if (e.defaultPrevented || document.querySelector('.ag-cs-codex-backdrop')) return;
  if (e.altKey && e.shiftKey && e.code==='KeyP') { e.preventDefault();toggle();return; }
  if (embedded && e.key!=='Escape' && !e.composedPath().includes(embedded.host)) return;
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
addEventListener('pagehide',()=>{clearTimeout(toastTimeout);window.__agPrismMascotCodexUi?.dispose(document);});
apply();
if (bridge && !embedded) send('prefs:'+JSON.stringify(prefs));
send('ready');
