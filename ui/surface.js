// Codex surface adapter modified 2026-12-18 by Xiayuxuann. GPL-3.0-only.
'use strict';
const embedded=typeof prismMode==='object' ? prismMode : null;
const $ = id => (embedded?.root || document).getElementById(id);
const bridge = embedded?.bridge || window.chrome?.webview;
const send = message => bridge?.postMessage(message);
const fail = error => send('error:' + String(error));
if (!embedded) {
  window.addEventListener('error', event => fail(event.message + ' ' + event.lineno));
  window.addEventListener('unhandledrejection', event => fail(event.reason));
}
const rig = window.__agDualMascotRig;
const core = window.__agCsRippleCore;
const icon = (name, size = 18) => window.__agPrismDockHostTrigger.mkIcon(document, name, size);
const defaults = Object.freeze({
  theme:'auto', accent:'default', motion:true, glow:true, ripple:true, ambient:68,
  reduced:true, fps:30, width:420, pinned:false, inset:151, offset:0, shift:0,
  enabled:true, roster:'quad', habitat:'auto', winter:false, typing:true,
  wallpaper:false, wallpaperTone:false, opacity:14, blur:0, fit:'cover', language:'zh-CN', pause:true,
  tint:0, reaction:true, hideMascot:false, hideWallpaper:false, hideAI:false,
  dashboard:true, meter:true, localStats:true
});
const key = 'prism.codex.v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch { localStorage.removeItem(key); }
if (embedded && !Object.keys(saved).length) saved=embedded.assets.initial;
const prefs = {...defaults};
for (const name of Object.keys(defaults)) {
  if (typeof saved[name] === typeof defaults[name]) prefs[name] = saved[name];
}
prefs.roster = rig.normalizeMascotValue(prefs.roster, 'quad');
if (!['zh-CN','en'].includes(prefs.language)) prefs.language=defaults.language;
const app = embedded?.app || document.documentElement;
const dock = $('dock');
const trigger = $('prism');
const pets = $('companions');
const light = $('light');
const conversation = $('conversation');
const darkMedia = matchMedia('(prefers-color-scheme:dark)');
const reduceMedia = matchMedia('(prefers-reduced-motion:reduce)');
const colors = { default:'#71a7fa', cobalt:'#3284f6', iris:'#9370eb', amber:'#d89232', mono:'#999999', warm:'#dd7451' };
function themeInk(warm) {
  const media=prefs.wallpaperTone && prefs.wallpaper && !prefs.hideWallpaper && wallpaperAccent;
  const tone=prefs.accent==='default' ? (media || (warm?'amber':'cobalt')) : prefs.accent;
  const accents=dark ? {cobalt:'#71a7fa',iris:'#bc9bff',amber:'#efb565',mono:'#c8c9cc',warm:'#ff9674'} :
    {cobalt:'#225fbe',iris:'#7144bc',amber:'#965817',mono:'#5d6068',warm:'#b13f20'};
  return {tone:tone==='warm'?'amber':tone,ink:accents[tone]||accents.cobalt};
}
let active = !bridge, editor, thread, pane, stage, snowfall, dark, still, previousZones = '', open = false, home = false;
let composerBox, footer, revision, reserveWidth, fxSize='';
let measured, widestBox=0, settleFrame, petX=0, petY=0;
let timer, frame, lastPaint = 0, lastWave = 0, until = 0, field, waves, glow, pointer, resizeTimer, nearUntil=0;
let releaseTimer, minimized=false;
trigger.append(icon('prism'));
const isZh = () => prefs.language === 'zh-CN';
const text = (zh,en) => isZh() ? zh : en;

// Always derive the preview from the last measured layout. Repeated resizes must not accumulate drift.
function fitViewport() {
  if (!measured?.thread) return;
  const {thread:area,box,composer,viewport}=measured;
  const dw=innerWidth-Math.round(viewport.w), dh=innerHeight-Math.round(viewport.h);
  thread=area; composerBox=box; editor=composer; footer=measured.footer;
  if (!dw && !dh) return;
  thread={...area,w:area.w+dw,h:area.h+dh};
  const base=box || composer;
  if (!base || thread.w<120 || thread.h<80) return;
  const padding=Math.max(0,Math.min(16,base.x-area.x,area.x+area.w-base.x-base.w));
  const width=Math.min(widestBox,thread.w-2*padding);
  const center=base.x+base.w/2+dw/2;
  const left=Math.max(area.x+padding,Math.min(center-width/2,area.x+thread.w-padding-width));
  const dx=left-base.x, dy=home ? dh/2 : dh;
  // Preserve the native button insets and the editor's padding as the composer narrows.
  const adapt=rect=>rect && {...rect,x:rect.x+dx,y:rect.y+dy,w:rect.w+(width-base.w)};
  composerBox=adapt(box); editor=adapt(composer); footer=adapt(measured.footer);
}
function scheduleResize() {
  if (app.dataset.agCsResizing!=='1') app.dataset.agCsResizing='1';
  clearTimeout(resizeTimer);
  cancelAnimationFrame(settleFrame);
  resizeTimer=setTimeout(()=>{
    settleFrame=requestAnimationFrame(now=>{
      app.dataset.agCsResizing='0';
      resizeFX(now);
      reportZones();
    });
  },24);
}
function viewportChanged() {
  fitViewport();
  scheduleResize();
  locate(true);
}
// A CSS anchor also tracks the frame between a compositor resize and the JS resize event.
const centered=(value,extent)=>`calc(50% + ${value-extent/2}px)`;
function locate(viewportResize=false) {
  trigger.style.right = `${Math.min(prefs.inset, Math.max(0, innerWidth-30))}px`;
  const area = thread ?? (bridge ? null : {x:0,y:32,w:innerWidth,h:innerHeight-32});
  const width = area && Math.min(area.w,innerWidth-area.x);
  const height = area && Math.min(area.h,innerHeight-area.y);
  if (!area || !(width>120 && height>80 && area.x>=0 && area.y>=0)) {
    const leaving=!!pane;
    pane = pointer = null;
    conversation.hidden = true;
    if (leaving) syncScene();
    positionStudio();
    reportZones();
    return;
  }
  const entering = !pane || home !== pane.home;
  const resized = width !== pane?.w || height !== pane?.h || entering;
  pane = {x:area.x,y:area.y,w:width,h:height,home};
  conversation.dataset.home = home ? '1' : '0';
  conversation.hidden = false;
  if (entering) syncScene();
  Object.assign(conversation.style,{left:`${pane.x}px`,top:`${pane.y}px`,
    right:`${Math.max(0,innerWidth-pane.x-width)}px`,bottom:`${Math.max(0,innerHeight-pane.y-height)}px`});
  const valid = editor && editor.w > 100 && editor.y >= pane.y && editor.y < pane.y+height;
  const w = Math.min(width-12, valid ? editor.w : Math.min(740, width*.64));
  const x = valid ? editor.x-pane.x : (width-w)/2;
  const y = valid ? (composerBox?.y ?? editor.y)-pane.y-2 : height-105;
  pets.style.width = `${w}px`;
  petX=Math.max(0,Math.min(width-w,x+prefs.shift));
  petY=Math.max(0,Math.min(height-84,y-84+prefs.offset));
  pets.style.left=centered(petX,width);
  pets.style.bottom=home?centered(height-petY-84,height):`${height-petY-84}px`;
  const snow = $('snow');
  snow.style.left = pets.style.left;
  snow.style.width = pets.style.width;
  snow.style.bottom=home?centered(height-petY-174,height):`${height-petY-174}px`;
  snowfall?.invalidateRects();
  if (stage) {
    const reserve = open ? Math.max(0, pane.x+petX+w-innerWidth+prefs.width) : 0;
    const next=Math.min(reserve,Math.max(0,w-240));
    if (reserveWidth!==next) { reserveWidth=next; stage.setState({rightReserveWidth:next}); }
  }
  if (resized) {
    pointer = null;
    // Stretch existing textures during the gesture and allocate once at the final resolution.
    if (!fxSize || entering) resizeFX();
    else if (!viewportResize) scheduleResize();
    if (home && entering && !still && prefs.ripple && waves) {
      waves.disturb(width*.5/core.RIPPLE.cellWidth,height*.54/core.RIPPLE.cellHeight,{amplitudeScale:1});
      animate(2200);
    }
  }
  const studioWasHidden=studio.hidden, meterWasHidden=meter.hidden;
  positionStudio();
  if (!entering && ((studioWasHidden && !studio.hidden) || (meterWasHidden && !meter.hidden))) drawStudio();
  reportZones();
}
function reportZones() {
  if (!bridge || embedded) return;
  const zones = [];
  function rect(el, dx = 0, dy = dx) {
    const b = el?.getBoundingClientRect();
    if (b?.width && b?.height) zones.push([b.left+dx, b.top+dy, b.right-dx, b.bottom-dy].map(Math.round));
  }
  rect(trigger,-1);
  if (pane) { rect(studio); rect(meter); rect(telemetry); }
  if (open) {
    const sheet = dock.shadowRoot?.querySelector('.prism-dock');
    if (sheet) zones.push([Math.floor(innerWidth - sheet.offsetWidth - 4),32,innerWidth,innerHeight]);
  }
  if (pane && !pets.hidden) {
    pets.querySelectorAll('.ag-v2-mascot-actor,.ag-v2-mini-crab-canvas').forEach(el => {
      const b = el.getBoundingClientRect();
      if (!b.width || !b.height) return;
      const mini = el.matches('canvas');
      const left = Math.max(pane.x,b.left+(mini ? 0:12)), top = Math.max(pane.y,b.top+(mini ? 0:18));
      const right = Math.min(pane.x+pane.w,b.right-(mini ? 0:12)), bottom = Math.min(pane.y+pane.h,b.bottom);
      if (right > left && bottom > top) zones.push([left,top,right,bottom].map(Math.round));
    });
  }
  if (document.querySelector('.ag-cs-codex-backdrop')) zones.push([0,0,innerWidth,innerHeight]);
  const next = JSON.stringify(zones);
  if (next !== previousZones) { previousZones = next; send('zones:'+next); }
}
function watchCompanions() {
  clearTimeout(timer);
  if (minimized || (!active && prefs.pause) || pets.hidden || !pane) return;
  const now=performance.now();
  if (!still) {
    const prop=pets.querySelector('.ag-v2-habitat-prop[data-habitat-light]');
    prop?.style.setProperty('--prism-breath-phase',`-${Math.round(now)}ms`);
  }
  if (active) reportZones();
  timer=setTimeout(watchCompanions,now<nearUntil ? 32 : still ? 420 : 240);
}
// Keep the upstream snow scheduler local. Other modules may cache their own frame callbacks.
function snowRoot() {
  const snowDoc=embedded ? {querySelector:s=>embedded.root.querySelector(s),querySelectorAll:s=>embedded.root.querySelectorAll(s),
    createElement:t=>document.createElement(t),documentElement:app,body:app} : document;
  return {document:snowDoc,performance,MutationObserver,ResizeObserver,
    get devicePixelRatio(){return devicePixelRatio;},get innerHeight(){return innerHeight;},
    getComputedStyle:window.getComputedStyle.bind(window),
    requestAnimationFrame:window.requestAnimationFrame.bind(window),cancelAnimationFrame:window.cancelAnimationFrame.bind(window),
    addEventListener:window.addEventListener.bind(window),removeEventListener:window.removeEventListener.bind(window)};
}
function refreshStage() {
  pets.hidden = !prefs.enabled || prefs.hideMascot || prefs.roster === 'off';
  $('snow').hidden = pets.hidden || !prefs.winter || still;
  if ($('snow').hidden) { snowfall?.destroy(); snowfall=null; }
  else snowfall ??= window.__agPrismSnowEnhancerFactory.mountHolidaySnowEnhancer({
    root:snowRoot(),
    measureSnowCoverage:()=>({globalLoad:.85,localLoad:.9})
  });
  if (pets.hidden) { stage?.dispose(); stage = null; reserveWidth=undefined; return; }
  const state = {camp:'gpt', mascot:prefs.roster, winter:prefs.winter, reducedMotion:still};
  if (!stage) stage = rig.mountDualMascotStage(pets, state);
  else stage.setState(state);
  if (embedded) for (const style of document.head.querySelectorAll('style[data-ag-owned]')) {
    if (style.id && !$(style.id)) embedded.root.append(style.cloneNode(true));
  }
  stage.setHabitatPreview(prefs.habitat);
}
function syncVisibility(value) {
  active = value;
  if (active && pane) refreshStudio();
  syncScene();
}
function syncScene() {
  const asleep = !pane || minimized || (!active && prefs.pause);
  if (!pane || minimized) {
    if (fxSize && !releaseTimer) releaseTimer=setTimeout(()=>{
      releaseTimer=null;
      if (!pane || minimized) releaseEffects();
    },3000);
  } else {
    clearTimeout(releaseTimer);
    releaseTimer=null;
    if (!fxSize) resizeFX();
  }
  app.dataset.agCsWinBlur = asleep ? '1' : '0';
  dock.dataset.paused=minimized || (!active && prefs.pause) ? '1':'0';
  stage?.notify('host-sleep', {sleep:asleep, on:asleep});
  snowfall?.syncState();
  const video = $('wall').querySelector('video');
  if (video) {
    if (asleep || still || !prefs.wallpaper || prefs.hideWallpaper) video.pause();
    else video.play().catch(error=>{if (error.name!=='AbortError') fail(error);});
  }
  watchCompanions();
  if (asleep) {
    cancelAnimationFrame(frame);
    frame=null; until=0; pointer=null;
  } else animate(420);
}
function releaseEffects() {
  field?.dispose(true); glow?.dispose(true);
  field=waves=glow=null;
  fxSize='';
  for (const canvas of [$('waves'),$('horizon')]) canvas.width=canvas.height=1;
}
function resizeFX(now) {
  if (!pane || minimized) return;
  const w = Math.max(Math.round(pane.w), 1), h = Math.max(Math.round(pane.h), 1);
  // Only downsample ambient glyphs. The Dock, text and companion sprites retain native DPI.
  const dpr = Math.min(devicePixelRatio, 1.5, Math.sqrt(1500000/(w*h)));
  const size=`${w}:${h}:${dpr}:${prefs.glow}:${prefs.ripple}`;
  if (size===fxSize) { animate(300); return; }
  fxSize=size;
  if (!prefs.glow && glow) { glow.dispose(true); glow=null; $('horizon').width=$('horizon').height=1; }
  if (!prefs.ripple && field) { field.dispose(true); field=waves=null; $('waves').width=$('waves').height=1; }
  if (prefs.glow) {
    // Soft light needs less resolution than the glyphs, including on the CPU fallback.
    const glowDpr=Math.min(dpr,Math.sqrt(460800/(w*h)));
    glow ??= core.mountBrandHorizonGlow($('horizon'), {conv:true,dpr:glowDpr});
    glow.resize(w, h, glowDpr);
  }
  if (prefs.ripple) {
    const cols = Math.ceil(w / core.RIPPLE.cellWidth), rows = Math.ceil(h / core.RIPPLE.cellHeight);
    const cv = $('waves');
    const pw=Math.round(w*dpr), ph=Math.round(h*dpr);
    if (cv.width!==pw) cv.width=pw;
    if (cv.height!==ph) cv.height=ph;
    if (!field || cv.dataset.grid!==`${cols}x${rows}`) {
      cv.dataset.grid=`${cols}x${rows}`;
      waves=core.createWaveField(cols,rows);
      if (!field) field=core.createGlyphField(cv,cols,rows,waves);
      else field.resize(cols,rows,waves,dpr);
    }
    field.invalidate();
  }
  // Resizing clears the canvas. Repaint in the same frame, independently of the effect FPS cap.
  if (now!=null) {
    cancelAnimationFrame(frame);
    paint(now,true);
  } else animate(300);
}
function animate(ms) {
  if (!pane || minimized || (!active && prefs.pause) || (!prefs.glow && !prefs.ripple)) return;
  until = Math.max(until, performance.now()+ms);
  if (!frame) frame = requestAnimationFrame(paint);
}
function paint(now,force=false) {
  frame = null;
  if (!pane || minimized || (!active && prefs.pause)) return;
  if (force || now-lastPaint >= 1000/prefs.fps-1 || still) {
    const ambient = prefs.ambient/100;
    const spectrum = prefs.accent==='default' ? app.dataset.agCsAccent : prefs.accent;
    if (prefs.glow && glow) glow.draw(now, {dark,still,spectrum,conv:!home,ambientIntensity:ambient,strength:home ? 1 : ambient,reach:home ? .65 : .47,prism:.48});
    if (prefs.ripple && field) {
      if (!still) waves.advance(Math.min(.05,(now-lastPaint)/1000), 12);
      const strength = pointer && !still ? Math.max(0, 1-(now-pointer.time)/760) : 0;
      field.draw(now, {dark, conv:!home, spectrum, ink:dark?[146,148,156]:[104,114,134],
        wave:dark?[214,218,228]:[37,99,235], fontFamily:'Consolas, monospace',
        ambientIntensity:ambient, alphaScale:(home ? .77 : .48)*ambient, prismStrength:ambient,
        aura:{active:!!strength, x:pointer?.x||0, y:pointer?.y||0, radius:142, strength:strength*ambient}
      },still);
    }
    lastPaint = now;
  }
  if (!still && until>now) frame = requestAnimationFrame(paint);
}
function motion(x,y,burst = false) {
  if (!active || !pane || (open && x >= innerWidth-prefs.width)) return;
  const localX=x-pane.x, localY=y-pane.y;
  if (localX < 0 || localY < 0 || localX >= pane.w || localY >= pane.h) return;
  const time = performance.now();
  const near=stage && Math.abs(localY-petY-42)<140;
  if (near && bridge && !embedded) {
    const idle=nearUntil<=time;
    nearUntil=time+500;
    if (idle) watchCompanions();
  }
  if (still) return;
  if (!burst && time-lastWave<80) return;
  lastWave=time;
  pointer = {x:localX, y:localY, time};
  if (waves && prefs.ripple) {
    waves.disturb(localX/core.RIPPLE.cellWidth,localY/core.RIPPLE.cellHeight,{wake:!burst,amplitudeScale:burst?1:.35});
    animate(burst ? 2250 : 1220);
  }
  if (near && prefs.reaction && Math.abs(localY-petY-84)<72)
    stage.notify('ripple',{x:localX-petX});
}
function apply(name) {
  dark = prefs.theme === 'auto' ? darkMedia.matches : ['obsidian','charcoal'].includes(prefs.theme);
  still = !prefs.motion || (prefs.reduced && reduceMedia.matches);
  const warm = ['charcoal','alabaster'].includes(prefs.theme);
  const {tone,ink}=themeInk(warm);
  embedded?.palette(prefs.theme,ink);
  dock.dataset.theme = app.dataset.agCsTheme = dark ? 'dark' : 'light';
  dock.dataset.darkTone = warm ? 'warm' : 'default';
  dock.dataset.motion = app.dataset.agCsMotion = still ? 'off':'ultra';
  app.dataset.agCsIgnoreRm = prefs.reduced ? '0':'1';
  app.dataset.agCsAccent = tone;
  app.dataset.agCsLang = prefs.language;
  app.dataset.agCsPalette = warm ? 'warm':'obsidian';
  app.lang = prefs.language;
  const dockName=text('Prism 控制坞','Prism Dock');
  trigger.title=dockName+' (Alt+Shift+P)';
  trigger.setAttribute('aria-label',dockName);
  sheet.setAttribute('aria-label',dockName);
  app.style.setProperty('--accent',ink);
  app.style.setProperty('--trigger', dark ? '#babcc3' : '#71747b');
  dock.style.setProperty('--ag-prism-accent',ink);
  dock.style.setProperty('--ag-dock-user-width', prefs.width+'px');
  const tint = dark ? (warm ? '#603c20':'#17264a') : (warm ? '#fff0ca':'#e4f3ff');
  light.style.background = tint + Math.round(prefs.tint*2.55).toString(16).padStart(2,'0');
  if (name==='theme' || name==='accent') {
    field?.invalidate(); glow?.invalidate();
    if (!open) drawStudio();
    animate(280);
    return;
  }
  $('horizon').hidden = !prefs.glow;
  $('waves').hidden = !prefs.ripple;
  $('wall').hidden = !prefs.wallpaper || prefs.hideWallpaper;
  if (!name || name==='wallpaper' || name==='hideWallpaper') syncWallpaper();
  $('wall').style.opacity = prefs.opacity/100;
  $('wall').style.filter = `blur(${prefs.blur}px)`;
  if ($('wall').firstChild) $('wall').firstChild.style.objectFit = prefs.fit;
  if (!name || ['roster','enabled','hideMascot','winter','motion','reduced','habitat'].includes(name)) refreshStage();
  if (!name || ['hideAI','meter','dashboard','localStats','language','motion','reduced'].includes(name)) configureStudio();
  locate();
  if (!name || ['ripple','glow'].includes(name)) resizeFX();
  field?.invalidate(); glow?.invalidate();
  syncVisibility(active);
}
function update(name,value) {
  prefs[name]=value;
  if (name==='width' || name==='offset' || name==='shift' || name==='inset') {
    if (name==='width') dock.style.setProperty('--ag-dock-user-width',value+'px');
    locate();
    clearTimeout(layoutSave);
    layoutSave=setTimeout(store,160);
    return;
  }
  store();
  apply(name);
}
let layoutSave;
function store() {
  clearTimeout(layoutSave);
  layoutSave=null;
  const value=JSON.stringify(prefs);
  localStorage.setItem(key,value);
  if (!embedded) send('prefs:'+value);
}
function typing(preview=false) {
  if (!pane || (!prefs.typing && !preview)) return;
  stage?.onUserType(preview?'!':'');
  snowfall?.triggerTypingShed($('snow'), {caretRatio:.15+Math.random()*.7});
  motion(pane.x+pets.offsetLeft+100,pane.y+pets.offsetTop+80,true);
}
function toggle(next = !open) {
  open = next;
  dock.dataset.dockOpen = next ? '1':'0';
  trigger.setAttribute('aria-expanded', String(next));
  if (next) {renderDock(); if (tab==='system') checkLanguage();}
  else {releaseVials();releaseEffort();}
  locate();
  if (!next && pane && active && !prefs.hideAI && (home ? prefs.dashboard : prefs.meter)) readUsage();
}
trigger.onpointerdown = e => { if (e.button===0) trigger.setPointerCapture(e.pointerId); };
trigger.onclick = () => toggle();
bridge?.addEventListener('message', ({data}) => {
  switch(data.type) {
    case 'active': minimized=!!data.hidden; syncVisibility(data.value); break;
    case 'layout': {
      const changed=data.revision!==revision || home!==!!data.home || !!thread!==!!data.thread;
      revision=data.revision; home=!!data.home;
      measured={...data,viewport:data.viewport || {w:innerWidth,h:innerHeight}};
      if (changed) { clearStudio();widestBox=0; }
      const box=data.box || data.composer;
      if (box && data.thread) {
        widestBox=data.thread.w-box.w>70 ? box.w : Math.max(widestBox,box.w);
      }
      if (data.thread) fitViewport();
      else thread=editor=composerBox=footer=null;
      locate();
      if (changed && pane) refreshStudio();
      break;
    }
    case 'toggle': toggle(); break;
    case 'outside': closeUnpinned(); closeTelemetry(); break;
    case 'typing': typing(); break;
    case 'pointer': motion(data.x,data.y,data.burst); break;
  }
});
if (!bridge) {
  addEventListener('pointermove', e => motion(e.clientX,e.clientY));
  addEventListener('pointerdown',e=>motion(e.clientX,e.clientY,true));
}
if (!embedded) {
  addEventListener('pointerdown', () => send('drag'),true);
  for (const event of ['pointerup','pointercancel','lostpointercapture']) addEventListener(event, () => send('release'),true);
  addEventListener('blur', () => send('release'));
}
if (!embedded) addEventListener('resize',viewportChanged);
reduceMedia.addEventListener('change',()=>apply(),embedded ? {signal:embedded.signal}:undefined);
darkMedia.addEventListener('change',()=>{
  if (prefs.theme==='auto') { apply('theme'); syncThemeControls(); }
},embedded ? {signal:embedded.signal}:undefined);
addEventListener('pagehide', () => { if (layoutSave) store(); stage?.dispose(); snowfall?.destroy(); releaseWallpaper(); cancelAnimationFrame(frame);field?.dispose(); glow?.dispose(); clearTimeout(timer); clearTimeout(releaseTimer); clearTimeout(resizeTimer); cancelAnimationFrame(settleFrame); });
