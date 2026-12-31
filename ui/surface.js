// Codex surface adapter modified 2026-12-31 by Xiayuxuann. GPL-3.0-only.
'use strict';
const embedded=typeof prismMode==='object' ? prismMode : null;
const macOS=embedded?.assets.platform==='darwin';
const $ = id => embedded ? embedded.root.getElementById(id) || embedded.background.getElementById(id) : document.getElementById(id);
const bridge = embedded?.bridge || window.chrome?.webview;
const send = message => bridge?.postMessage(message);
const fail = error => send('error:' + String(error));
if (!embedded) {
  window.addEventListener('error', event => fail(event.message + ' ' + event.lineno));
  window.addEventListener('unhandledrejection', event => fail(event.reason));
}
const rig = window.__agDualMascotRig;
const core = window.__agCsRippleCore;
const aura = window.__agPrismConvAura;
const icon = (name, size = 18) => window.__agPrismDockHostTrigger.mkIcon(document, name, size);
const defaults = Object.freeze({
  theme:'auto', accent:'default', motion:true, glow:true, ripple:true, ambient:100, convRipple:'medium', darkAura:'subtle', darkAuraStyle:'prism',
  reduced:true, fps:30, adaptive:true, width:420, pinned:false, inset:151, offset:0, shift:0,
  enabled:true, roster:'quad', taskLead:'auto', habitat:'auto', winter:false, outfits:'clawd cat dragon whale minis', typing:true, typingSnow:true,
  wallpaper:false, wallpaperTone:false, opacity:14, blur:0, fit:'cover', language:'zh-CN', pause:true,
  tint:0, reaction:true, hideMascot:false, hideWallpaper:false, hideAI:false,
  dashboard:true, meter:true, localStats:true, marquee:false,
  meterQuota:true, meterCache:true, meterSpeed:true, cacheScope:'latest'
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
const leadCamps={auto:'gpt',clawd:'claude',cat:'gemini',dragon:'gpt',whale:'deepseek'};
if (!Object.hasOwn(leadCamps,prefs.taskLead)) prefs.taskLead='auto';
if (!['zh-CN','en'].includes(prefs.language)) prefs.language=defaults.language;
if (!['latest','session'].includes(prefs.cacheScope)) prefs.cacheScope=defaults.cacheScope;
const effectRates=[15,30,60,120,144,165,240];
if (!effectRates.includes(prefs.fps)) prefs.fps=defaults.fps;
const app = embedded?.app || document.documentElement;
const dock = $('dock');
const trigger = $('prism');
const pets = $('companions');
const light = $('light');
const conversation = $('conversation');
const marquee = $('composer-marquee');
const darkMedia = matchMedia('(prefers-color-scheme:dark)');
const reduceMedia = matchMedia('(prefers-reduced-motion:reduce)');
const colors = { default:'#71a7fa', cobalt:'#3284f6', iris:'#9370eb', amber:'#d89232', mono:'#999999', warm:'#dd7451' };
const palettes={
  obsidian:{mode:'dark',bg:'#0e0e11',card:'#16161b',ink:'#f4f4f7',muted:'#c4c6cf',glyph:'#92949c',wave:'#d6dae4'},
  charcoal:{mode:'dark',bg:'#141413',card:'#201f1d',ink:'#f5f1eb',muted:'#cfc9c1',glyph:'#b4aea2',wave:'#d97757',warm:true},
  crystal:{mode:'light',bg:'#f4f7fb',card:'#ffffff',ink:'#202735',muted:'#505e72',glyph:'#556682',wave:'#2563eb'},
  alabaster:{mode:'light',bg:'#f6f4ee',card:'#fffdf8',ink:'#302c26',muted:'#675f52',glyph:'#665c4e',wave:'#c25934',warm:true}
};
if (!Object.hasOwn(palettes,prefs.theme)) prefs.theme='auto';
let scheme,spectrum,glyphInk,waveInk;
function themeInk(warm) {
  const media=prefs.wallpaperTone && prefs.wallpaper && !prefs.hideWallpaper && wallpaperAccent;
  const tone=prefs.accent==='default' ? (media || (warm?'amber':'cobalt')) : prefs.accent;
  const accents=dark ? {cobalt:'#71a7fa',iris:'#bc9bff',amber:'#efb565',mono:'#c8c9cc',warm:'#ff9674'} :
    {cobalt:'#225fbe',iris:'#7144bc',amber:'#965817',mono:'#5d6068',warm:'#b13f20'};
  const spectrum=prefs.accent==='default' ? media || (warm?'warm':dark && prefs.darkAuraStyle==='neon'?'neon':'default') : tone;
  return {tone:tone==='warm'?'amber':tone,ink:accents[tone]||accents.cobalt,spectrum};
}
let active = !bridge, editor, thread, pane, stage, snowfall, dark, still, previousZones = '', open = false, home = false;
let composerBox, footer, revision, reserveWidth, fxSize='';
let measured, widestBox=0, settleFrame, petX=0, petY=0;
let timer, frame, lastPaint = 0, until = 0, field, waves, glow, pointer, resizeTimer, nearUntil=0;
let auraTimer,phase='idle',phaseAt=0,runAt=0,tideAt=0,typingAt=0;
light.style.setProperty('--aura-height',`${100*aura.CONV_AURA_HEIGHT_RATIO}%`);
let releaseTimer, minimized=false, pendingFX=false;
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
function scheduleResize(jump=false) {
  const first=app.dataset.agCsResizing!=='1';
  if (first) app.dataset.agCsResizing='1';
  clearTimeout(resizeTimer);
  cancelAnimationFrame(settleFrame);
  // CSS stretches the existing frame during an edge drag. Repaint jumps, DPI changes
  // and a restoring window that has not regained focus without waiting for the timer.
  const immediate=embedded && (jump || (first && !active));
  if (immediate) resizeFX(performance.now());
  resizeTimer=setTimeout(()=>{
    settleFrame=requestAnimationFrame(now=>{
      app.dataset.agCsResizing='0';
      if (!immediate) resizeFX(now);
      reportZones();
    });
  },embedded ? (first && !immediate ? 55 : 100) : 24);
}
function viewportChanged() {
  fitViewport();
  scheduleResize();
  locate(true);
}
// A CSS anchor also tracks the frame between a compositor resize and the JS resize event.
const centered=(value,extent)=>`calc(50% + ${value-extent/2}px)`;
function locate(viewportResize=false) {
  if (!marquee.hidden) marquee.hidden=true;
  trigger.style.right = `min(max(${prefs.inset}px, var(--prism-caption-width, 0px) + 4px), ${Math.max(0, innerWidth-30)}px)`;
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
  const jump = !entering && (devicePixelRatio!==pane.dpr || Math.abs(width-pane.w)>pane.w*.2 || Math.abs(height-pane.h)>pane.h*.2);
  const resized = width !== pane?.w || height !== pane?.h || entering || jump;
  pane = {x:area.x,y:area.y,w:width,h:height,home,dpr:devicePixelRatio};
  conversation.dataset.home = home ? '1' : '0';
  light.dataset.home=conversation.dataset.home;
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
  if (home && !pets.hidden) for (const band of measured?.bands || []) {
    if (petY<band.bottom+10 && petY+84>band.top-10) petY=Math.max(0,band.top-94);
  }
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
    if (!fxSize || entering) resizeFX(performance.now());
    else if (!viewportResize) scheduleResize(jump);
    if (home && entering && !still && (field || glow)) {
      tideAt=performance.now();
      field?.triggerTideSwell();
      animate(1600);
    }
  }
  const studioWasHidden=studio.hidden, meterWasHidden=meter.hidden;
  positionStudio();
  if (!entering && ((studioWasHidden && !studio.hidden) || (meterWasHidden && !meter.hidden))) drawStudio();
  else if (resized && !telemetry.hidden && !!contextVial!==canShowVial(contextFill())) drawTelemetry();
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
let habitatProp;
const habitatLight=embedded && new MutationObserver(watchCompanions);
function watchCompanions() {
  clearTimeout(timer);
  if (minimized || (!active && prefs.pause) || pets.hidden || !pane || (embedded && still)) return;
  const lit=habitatProp?.hasAttribute('data-habitat-light');
  // Only the standalone preview needs periodic hit-zone measurements.
  if (embedded && !lit) return;
  const now=performance.now();
  if (!still && lit) habitatProp.style.setProperty('--prism-breath-phase',`-${Math.round(now)}ms`);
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
    // Embedded snow follows syncScene, including a recovered focus with no native focus event.
    addEventListener(type,fn,opts) {
      if (embedded && (type==='blur' || type==='focus')) return;
      window.addEventListener(type,fn,opts);
    },removeEventListener:window.removeEventListener.bind(window)};
}
function syncTypingSnow() {
  $('snow').hidden = pets.hidden || !prefs.winter || !prefs.typing || !prefs.typingSnow || still;
  if ($('snow').hidden) { snowfall?.destroy(); snowfall=null; }
  else snowfall ??= window.__agPrismSnowEnhancerFactory.mountHolidaySnowEnhancer({
    root:snowRoot(),
    measureSnowCoverage:()=>({globalLoad:.85,localLoad:.9})
  });
}
function refreshStage() {
  pets.hidden = !prefs.enabled || prefs.hideMascot || prefs.roster === 'off';
  syncTypingSnow();
  if (pets.hidden) {
    habitatLight?.disconnect();habitatProp=null;
    stage?.dispose(); stage = null; reserveWidth=undefined; return;
  }
  const state = {camp:leadCamps[prefs.taskLead], mascot:prefs.roster, winter:prefs.winter && new Set(prefs.outfits.split(' ')), reducedMotion:still,
    streaming:!!runAt && prefs.reaction && !still};
  if (!stage) {
    stage = rig.mountDualMascotStage(pets, state);
    habitatProp=pets.querySelector('.ag-v2-habitat-prop');
    if (habitatProp) habitatLight?.observe(habitatProp,{attributes:true,attributeFilter:['data-habitat-light']});
  } else stage.setState(state);
  if (embedded) for (const style of document.head.querySelectorAll('style[data-ag-owned]')) {
    if (style.id && !$(style.id)) embedded.root.append(style.cloneNode(true));
  }
  stage.setHabitatPreview(prefs.habitat);
}
function syncVisibility(value) {
  const resumed=value && !active;
  active = value;
  if (!active) {
    marquee.hidden=true;
    pauseVials();
    resetOutputRate();
    syncStudioRefresh();
  }
  if (active && pane) refreshStudio();
  if (resumed && vials.some(v=>!v.isSettled())) wakeVials();
  syncScene();
}
// Extend the deadline on each event, but only reschedule when the timer wakes up.
function interactionCooldown(delay) {
  let timer,deadline;
  function check() {
    const remaining=deadline-performance.now();
    if (remaining>0) {timer=setTimeout(check,Math.ceil(remaining));return;}
    timer=null;
    resumeInteraction();
  }
  return {
    get active() {return !!timer;},
    extend() {
      deadline=performance.now()+delay;
      timer??=setTimeout(check,delay);
    },
    clear() {clearTimeout(timer);timer=null;}
  };
}
const scrollCooldown=interactionCooldown(150),typingCooldown=interactionCooldown(280);
let ime=false;
const held=()=>prefs.adaptive && (scrollCooldown.active || ime);
function syncVideo() {
  const video=$('wall').querySelector('video');
  if (!video) return;
  if (!pane || minimized || (!active && prefs.pause) || still || !prefs.wallpaper || prefs.hideWallpaper || prefs.opacity<=0 ||
      held() || (prefs.adaptive && typingCooldown.active)) video.pause();
  else if (video.paused) video.play().catch(error=>{if (error.name!=='AbortError') fail(error);});
}
function clearInteraction() {
  scrollCooldown.clear();typingCooldown.clear();ime=false;
}
function interaction(kind) {
  if (!prefs.adaptive || !pane || !active || still) return;
  const wasHeld=held(),wasBusy=wasHeld || typingCooldown.active;
  if (kind==='compose' || kind==='end') ime=kind==='compose';
  else if (kind==='scroll') scrollCooldown.extend();
  else if (kind==='type') typingCooldown.extend();
  if (!wasBusy || (!wasHeld && held())) syncVideo();
  if (!wasHeld && held()) {
    pointer=null;
    clearTimeout(auraTimer);auraTimer=null;
  } else if (wasHeld && !held()) resumeInteraction();
}
function resumeInteraction() {
  if (held()) return;
  syncVideo();
  animate(220);
}
function syncScene() {
  const hidden = !pane || minimized;
  const asleep = hidden || (!active && prefs.pause);
  if (!active || hidden || still || !prefs.adaptive) clearInteraction();
  if (hidden) {
    if (fxSize) pendingFX=true;
    if (fxSize && !releaseTimer) releaseTimer=setTimeout(()=>{
      releaseTimer=null;
      if (!pane || minimized) releaseEffects();
    },3000);
  } else {
    clearTimeout(releaseTimer);
    releaseTimer=null;
    if (!fxSize || pendingFX) resizeFX(performance.now());
  }
  app.dataset.agCsWinBlur = asleep ? '1' : '0';
  embedded?.syncSleep(app.dataset.agCsWinBlur);
  dock.dataset.paused=minimized || (!active && prefs.pause) ? '1':'0';
  // Blur pauses the rig via data-ag-cs-win-blur. Host sleep also frees its sprite canvases.
  stage?.notify('host-sleep', {sleep:hidden});
  // Restore one frame if the window becomes visible before it regains focus.
  if (stage && !hidden && pets.querySelector('.ag-v2-mascot-canvas[width="0"],.ag-v2-mini-crab-canvas[width="0"]')) stage.stepTick();
  snowfall?.syncState();
  syncVideo();
  watchCompanions();
  if (asleep) {
    clearTimeout(auraTimer);auraTimer=null;
    cancelAnimationFrame(frame);
    frame=null; until=0; pointer=null;
  } else animate(420);
}
function releaseEffects() {
  cancelAnimationFrame(frame);frame=null;until=0;pointer=null;
  clearTimeout(auraTimer);auraTimer=null;
  field?.dispose(true); glow?.dispose(true);
  field=waves=glow=null;
  fxSize='';
  pendingFX=false;
  for (const canvas of [$('waves'),$('horizon')]) canvas.width=canvas.height=1;
}
function restoreFX() {
  if (!fxSize) return;
  pendingFX=true;
  if (!pane || minimized) return;
  // Let both context-restored handlers finish rebuilding before drawing the new frame.
  cancelAnimationFrame(frame);
  frame=requestAnimationFrame(now=>{
    frame=null;
    resizeFX(now);
  });
}
for (const canvas of [$('waves'),$('horizon')]) {
  for (const event of ['webglcontextrestored','contextrestored']) {
    canvas.addEventListener(event,restoreFX,embedded ? {signal:embedded.signal}:undefined);
  }
}
function hasWallpaper() {
  const media=$('wall').firstChild;
  return !$('wall').hidden && prefs.opacity>0 && !!(media?.naturalWidth || media?.videoWidth);
}
function syncLit() {
  embedded?.background.host.toggleAttribute('data-lit',prefs.tint>0 || !$('waves').hidden || !$('horizon').hidden || hasWallpaper());
}
function applyTint() {
  const tint=dark ? (scheme.warm ? '#603c20':'#17264a') : (scheme.warm ? '#fff0ca':'#e4f3ff');
  light.style.background=tint+Math.round(prefs.tint*2.55).toString(16).padStart(2,'0');
}
function resizeFX(now) {
  const wallpaper=hasWallpaper();
  const ripple=prefs.ripple && !wallpaper && (home || (!still && prefs.convRipple!=='off'));
  const horizon=prefs.glow && !(home && wallpaper);
  $('waves').hidden=!ripple || !prefs.ambient;
  $('horizon').hidden=!horizon || !prefs.ambient;
  syncLit();
  if (!prefs.ambient || (!ripple && !horizon)) {
    if (fxSize) releaseEffects();
    return;
  }
  // Hidden surfaces wait. A visible but unfocused window still needs one correctly sized frame.
  if (!pane || minimized) {pendingFX=true;return;}
  const w = Math.max(Math.round(pane.w), 1), h = Math.max(Math.round(pane.h), 1);
  // Only downsample ambient glyphs. The Dock, text and companion sprites retain native DPI.
  const dpr = Math.min(devicePixelRatio, 1.5, Math.sqrt(1500000/(w*h)));
  const size=`${w}:${h}:${dpr}:${home}:${horizon}:${ripple}`;
  if (size===fxSize && !pendingFX) {
    field?.invalidate();glow?.invalidate();animate(120);
    return;
  }
  pendingFX=false;
  fxSize=size;
  if (!horizon && glow) { glow.dispose(true); glow=null; $('horizon').width=$('horizon').height=1; }
  if (!ripple && field) { field.dispose(true); field=waves=pointer=null; $('waves').width=$('waves').height=1; }
  if (horizon) {
    // Soft light needs less resolution than the glyphs, including on the CPU fallback.
    const height=home ? h:Math.round(h*aura.CONV_AURA_HEIGHT_RATIO);
    const glowDpr=Math.min(dpr,core.resolveHorizonDpr(devicePixelRatio,.72,'balanced'),Math.sqrt(230400/(w*height)));
    glow ??= core.mountBrandHorizonGlow($('horizon'), {conv:true,dpr:glowDpr});
    glow.resize(w, height, glowDpr);
  }
  if (ripple && field?.isContextLost()) {
    // A lost GL context cannot resize its glyph grid. Retry with the latest bounds on restore.
    pendingFX=true;
  } else if (ripple) {
    const cols = Math.ceil(w / core.RIPPLE.cellWidth), rows = Math.ceil(h / core.RIPPLE.cellHeight);
    const cv = $('waves');
    const pw=Math.round(w*dpr), ph=Math.round(h*dpr);
    if (cv.width!==pw) cv.width=pw;
    if (cv.height!==ph) cv.height=ph;
    if (!field || cv.dataset.grid!==`${cols}x${rows}` || cv.dataset.home!==String(home)) {
      cv.dataset.home=String(home);
      cv.dataset.grid=`${cols}x${rows}`;
      waves=core.createWaveField(cols,rows);
      if (!field) field=core.createGlyphField(cv,cols,rows,waves);
      else field.resize(cols,rows,waves,dpr);
    }
    field.invalidate();
  }
  // Resizing clears the canvas. Repaint in the same frame, independently of the effect FPS cap.
  if (now!=null || (!active && prefs.pause)) {
    cancelAnimationFrame(frame);
    paint(now ?? performance.now(),true);
  } else animate(300);
}
// Interaction profiles from RMvdesi's home-ripple-host.js. The home field uses full strength.
const profiles={
  subtle:{alpha:.6,nebula:.4,lift:.45,gain:.55,gap:32,speed:340,distance:72,radius:196,prism:.62,duration:.28,load:.72},
  medium:{alpha:.85,nebula:.75,lift:.75,gain:.82,gap:22,speed:270,distance:54,radius:215,prism:.85,duration:.34,load:.88},
  full:{alpha:1,nebula:1,lift:1,gain:1,gap:16,speed:220,distance:42,radius:230,prism:1}
};
const profile=()=>home ? profiles.full : profiles[prefs.convRipple] || profiles.medium;
const darkGain=()=>dark ? ({subtle:.72,vivid:1.24}[prefs.darkAura] || 1) : 1;
function setPhase(value,now) {
  phase=value;phaseAt=now;light.dataset.phase=value;
}
function syncRun(running,changed,stopped=false) {
  const now=performance.now();
  if (changed || running!==!!runAt) {
    resetOutputRate();
    stage?.setState({streaming:running && prefs.reaction && !still});
  }
  if (changed) {runAt=0;tideAt=0;pointer=null;setPhase('idle',now);}
  if (running && !runAt) {
    pointer=null;runAt=now;setPhase('start',now);animate(1200);
  } else if (!running && runAt) {
    const duration=now-runAt;
    runAt=0;
    if (stopped) {setPhase('idle',now);animate(220);return;}
    setPhase(duration>=aura.CONV_AURA_LONG_TASK_THRESHOLD_MS?'long-task-complete':'complete',now);
    animate(1450);
    if (active && !still && prefs.reaction) stage?.notify('aura-complete');
  }
}
const optics={};
function paintGlow(now) {
  if (!glow || !prefs.glow) return;
  const ambientIntensity=prefs.ambient/100*(hasWallpaper() ? (spectrum==='mono' ? .72 : .85) : 1);
  if (home) {
    const t=still || !tideAt ? 1:Math.min(1,Math.max(0,now-tideAt)/480);
    const ease=1-(1-t)**2.2;
    const gain=darkGain();
    glow.draw(now,{dark,still,spectrum,conv:false,ambientIntensity,strength:(.32+.68*ease)*gain,reach:.2+.27*ease,prism:gain>1 ? .28:0});
    return;
  }
  if (phase==='start' && now-phaseAt>=1150) setPhase('running',now);
  if ((phase==='complete' && now-phaseAt>=1400) || (phase==='long-task-complete' && now-phaseAt>=aura.CONV_AURA_LONG_COMPLETE_MS)) setPhase('idle',now);
  aura.computeConvAuraOptics(phase,phaseAt,now,dark,!!runAt,optics,prefs.darkAura);
  if (dark && spectrum==='warm' && optics.semantic==='none') {optics.strength*=.9;optics.reach*=.93;}
  glow.draw(now,{...optics,dark,still,spectrum,conv:true,ambientIntensity});
}
function canPaint() {
  return pane && !minimized && (active || !prefs.pause) && prefs.ambient>0 && (field || glow);
}
// Measure consecutive display callbacks, not the intentionally capped effect draws.
let lastFrame=0,nextPaint=0,budget=1,windowMs=0,samples=0,misses=0,healthy=0,baseline=16.67;
function effectRate() {
  if (!prefs.adaptive) return prefs.fps;
  return Math.max(15,Math.min(prefs.fps*budget,typingCooldown.active ? 20 : Infinity));
}
function effectDue(now,force) {
  const dt=now-lastFrame;
  lastFrame=now;
  if (force || !prefs.adaptive || dt<=0 || dt>250) {
    windowMs=samples=misses=healthy=0;baseline=16.67;
    if (!prefs.adaptive || dt>1000) budget=1;
    if (force || dt>250) nextPaint=0;
  } else {
    windowMs+=dt;samples++;
    if (dt>baseline*1.6) misses++;
    else if (dt>=4) baseline+=.18*(Math.min(16.67,dt)-baseline);
    if (windowMs>=450) {
      if (misses*4>=samples) {
        budget=Math.max(15/prefs.fps,budget/2);
        healthy=0;
      } else if (misses*10>samples) healthy=0;
      else if (++healthy>=2) {budget=Math.min(1,budget*2);healthy=0;}
      windowMs=samples=misses=0;baseline=16.67;
    }
  }
  if (!force && now+.35<nextPaint) return false;
  // Carry fractional frame time across refreshes without catching up after a stall.
  const period=1000/effectRate();
  nextPaint=(now-nextPaint>=period ? now : nextPaint)+period;
  return true;
}
function animate(ms) {
  if (!canPaint() || held()) return;
  clearTimeout(auraTimer);auraTimer=null;
  until = Math.max(until, performance.now()+ms);
  if (!frame) frame = requestAnimationFrame(paint);
}
function paint(now,force=false) {
  frame = null;
  // A previously occluded window may become visible before it receives focus.
  const snapshot=force && pane && !minimized && !active && prefs.pause;
  if ((!force && held()) || (!snapshot && !canPaint())) return;
  if (effectDue(now,force || still)) {
    const ambient = prefs.ambient/100;
    paintGlow(now);
    if (prefs.ripple && field) {
      if (!still && !runAt && !snapshot) waves.advance(Math.max(0,Math.min(.05,(now-lastPaint)/1000)), 12);
      const p=profile();
      const fade=pointer && !still ? Math.min(1,Math.max(0,(1200-now+pointer.time)/450)) : 0;
      const strength=fade ? fade*fade*(3-2*fade)*Math.max(.12,Math.min(1,(now-pointer.start)/180)) : 0;
      field.draw(now, {dark,conv:!home,spectrum,ink:glyphInk,wave:waveInk,fontFamily:'ui-monospace, Consolas, monospace',
        ambientIntensity:ambient,alphaScale:p.alpha,prismStrength:p.prism*ambient*darkGain()*(spectrum==='mono' ? .45:1),
        nebulaLiftScale:p.nebula,auraLiftScale:p.lift,auraPhase:now*(.00045+.00015*p.gain),
        aura:{active:!!strength,x:pointer?.x||0,y:pointer?.y||0,radius:p.radius,strength:strength*ambient*p.gain}
      },still || !!runAt || snapshot);
    }
    lastPaint = now;
    if (snapshot || held()) return;
    // Keep a static glyph layer while Codex streams. Only the small aura stays live.
    if (runAt) return scheduleGlow();
  }
  if (still) return;
  if (until>now || field?.busy()) frame = requestAnimationFrame(paint);
  else scheduleGlow();
}
function scheduleGlow() {
  if (home || !glow || !active || auraTimer || still || held()) return;
  // Let the small glow breathe without redrawing the full-size glyph field.
  const idle=prefs.adaptive && phase==='idle' && performance.now()-lastPaint>5000;
  const delay=idle ? 250 : Math.max(1000/effectRate(),phase==='idle' ? (glow.mode==='webgl2'?56:110) : optics.frameMs);
  auraTimer=setTimeout(()=>{
    auraTimer=null;
    if (canPaint() && !home && !still && active && !frame) {
      paintGlow(performance.now());
      scheduleGlow();
    }
  },delay);
}
function leaveField() {
  if (!marquee.hidden) marquee.hidden=true;
  if (pointer) { pointer=null;field?.invalidate();animate(80); }
}
function followComposer(x,y) {
  const box=composerBox;
  if (!box || x<box.x || y<box.y || x>=box.x+box.w || y>=box.y+box.h) {
    marquee.hidden=true;
    return;
  }
  if (marquee.hidden) {
    const radius=embedded?.composerRadius();
    marquee.style.setProperty('--edge-radius',radius && radius!=='0px' ? radius : '16px');
    marquee.style.setProperty('--reach',`${Math.max(136,box.h*.85)}px`);
    Object.assign(marquee.style,{left:`${box.x-pane.x}px`,top:`${box.y-pane.y}px`,width:`${box.w}px`,height:`${box.h}px`});
  }
  marquee.style.setProperty('--spot',`${Math.round(x-box.x)}px ${Math.round(y-box.y)}px`);
  if (marquee.hidden) marquee.hidden=false;
}
function motion(x,y,burst = false,foreground = false,inComposer = false) {
  if (!active || !pane || held()) return leaveField();
  if (open && x >= innerWidth-prefs.width) return leaveField();
  const localX=x-pane.x, localY=y-pane.y;
  if (localX < 0 || localY < 0 || localX >= pane.w || localY >= pane.h) return leaveField();
  if (prefs.marquee && inComposer && !still) followComposer(x,y);
  else if (!marquee.hidden) marquee.hidden=true;
  const time = performance.now();
  const near=stage && Math.abs(localY-petY-42)<140;
  if (near && bridge && !embedded) {
    const idle=nearUntil<=time;
    nearUntil=time+500;
    if (idle) watchCompanions();
  }
  if (still || runAt) return;
  if (waves && prefs.ripple) {
    const p=profile(),col=localX/core.RIPPLE.cellWidth,row=localY/core.RIPPLE.cellHeight;
    if (!pointer || time-pointer.time>1200) pointer={start:time,carry:0,sampleAt:time,sampleX:localX,sampleY:localY};
    const elapsed=time-pointer.sampleAt;
    if (burst) {
      waves.disturb(col,row,p===profiles.full ? undefined:{amplitudeScale:p.gain,radiusScale:.72+.28*p.gain,duration:p.duration,loadWeight:p.load});
    } else if (foreground || pointer.foreground) pointer.carry=0;
    else if (home || elapsed>=p.gap) {
      const distance=Math.hypot(localX-pointer.sampleX,localY-pointer.sampleY);
      const speed=1000*distance/Math.max(4,elapsed);
      if (speed>=p.speed) {
        pointer.carry+=distance;
        if (pointer.carry>=p.distance) {
          pointer.carry=Math.min(20,pointer.carry-p.distance);
          waves.skimmer(col,row,Math.max(.05,Math.min(1,(speed-p.speed)/1800))*p.gain);
        }
      } else pointer.carry*=.85;
    }
    if (home || foreground || pointer.foreground || burst || elapsed>=p.gap)
      Object.assign(pointer,{sampleX:localX,sampleY:localY,sampleAt:time});
    Object.assign(pointer,{x:localX,y:localY,time,foreground});
    animate(1250);
  }
  if (near && prefs.reaction && Math.abs(localY-petY-84)<72)
    stage.notify('ripple',{x:localX-petX});
}
function apply(name) {
  if (embedded) bridge.typing=prefs.typing;
  if (name==='taskLead') {stage?.setState({camp:leadCamps[prefs.taskLead]});return;}
  if (name==='typingSnow' || name==='typing') {syncTypingSnow();return;}
  scheme=palettes[prefs.theme] || (darkMedia.matches ? palettes.obsidian : palettes.crystal);
  dark = scheme.mode==='dark';
  still = !prefs.motion || (prefs.reduced && reduceMedia.matches);
  const warm = !!scheme.warm;
  const accent=themeInk(warm), {tone,ink}=accent;
  spectrum=accent.spectrum;
  glyphInk=core.parseCssColorToRgb(scheme.glyph);
  waveInk=core.parseCssColorToRgb(spectrum==='default' || spectrum==='neon' || spectrum==='warm' ? scheme.wave:ink);
  embedded?.palette(scheme,ink,tone);
  app.style.setProperty('--prism-base',scheme.bg);
  app.style.setProperty('--prism-card',scheme.card);
  app.style.setProperty('--prism-ink',scheme.ink);
  app.style.setProperty('--prism-muted',scheme.muted);
  app.style.colorScheme=scheme.mode;
  dock.dataset.theme = app.dataset.agCsTheme = dark ? 'dark' : 'light';
  dock.dataset.darkTone = warm ? 'warm' : 'default';
  dock.dataset.accent=tone;
  dock.dataset.lightPaper=warm?'alabaster':'crystal';
  dock.dataset.motion = app.dataset.agCsMotion = still ? 'off':'ultra';
  app.dataset.agCsIgnoreRm = prefs.reduced ? '0':'1';
  app.dataset.agCsAccent = tone;
  app.dataset.agCsLang = prefs.language;
  app.dataset.agCsPalette = warm ? 'warm':'obsidian';
  app.lang = prefs.language;
  const dockName=text('Prism 控制坞','Prism Dock');
  trigger.title=dockName+(macOS?' (Option+Shift+P)':' (Alt+Shift+P)');
  trigger.setAttribute('aria-label',dockName);
  sheet.setAttribute('aria-label',dockName);
  app.style.setProperty('--accent',ink);
  app.style.setProperty('--trigger', dark ? '#babcc3' : '#71747b');
  dock.style.setProperty('--ag-prism-accent',ink);
  dock.style.setProperty('--ag-dock-user-width', prefs.width+'px');
  applyTint();
  if (name==='theme' || name==='accent' || name==='darkAura' || name==='darkAuraStyle') {
    field?.invalidate(); glow?.invalidate();
    if (!telemetry.hidden) drawTelemetry();
    animate(280);
    return;
  }
  $('wall').hidden = !prefs.wallpaper || prefs.hideWallpaper;
  if (!name || name==='wallpaper' || name==='hideWallpaper') syncWallpaper();
  $('wall').style.opacity = prefs.opacity/100;
  $('wall').style.filter = `blur(${prefs.blur}px)`;
  if ($('wall').firstChild) $('wall').firstChild.style.objectFit = prefs.fit;
  if (!name || ['roster','enabled','hideMascot','winter','outfits','motion','reduced','habitat','reaction'].includes(name)) refreshStage();
  if (!name || ['hideAI','meter','dashboard','localStats','language','motion','reduced'].includes(name)) configureStudio();
  locate();
  if (!name || ['ripple','glow','convRipple','motion','reduced','wallpaper','hideWallpaper'].includes(name)) resizeFX();
  field?.invalidate(); glow?.invalidate();
  syncVisibility(active);
}
const layoutSliders=new Set(['width','offset','shift','inset']);
const visualSliders=new Set(['ambient','tint','opacity','blur']);
function previewSlider(name,value,previous) {
  const crossedZero=(value===0)!==(previous===0);
  if (layoutSliders.has(name)) {
    if (name==='width') dock.style.setProperty('--ag-dock-user-width',value+'px');
    locate();
  } else if (name==='tint') {
    applyTint();
    if (crossedZero) syncLit();
  } else if (name==='blur') $('wall').style.filter=`blur(${value}px)`;
  else if (name==='opacity') {
    $('wall').style.opacity=value/100;
    if (crossedZero) resizeFX();
    syncVideo();
  } else if (!value || !previous) resizeFX();
  else {field?.invalidate();glow?.invalidate();animate(120);}
}
function update(name,value) {
  const previous=prefs[name];
  prefs[name]=value;
  if (layoutSliders.has(name) || visualSliders.has(name)) {
    previewSlider(name,value,previous);
    clearTimeout(settingsSave);
    settingsSave=setTimeout(store,160);
    return;
  }
  store();
  if (['meterQuota','meterCache','meterSpeed','cacheScope'].includes(name)) {
    if (!meter.hidden) {positionStudio();drawMeter();}
    if (!telemetry.hidden) drawTelemetry();
    return;
  }
  apply(name);
}
let settingsSave;
function store() {
  clearTimeout(settingsSave);
  settingsSave=null;
  const value=JSON.stringify(prefs);
  localStorage.setItem(key,value);
  if (!embedded) send('prefs:'+value);
}
const typingWaveReady=now=>!still && !runAt && active && !!waves && now-typingAt>=70;
if (embedded) bridge.needsCaret=()=>!!pane && (!!snowfall || typingWaveReady(performance.now()));
function typing(preview=false,caretX) {
  if (!pane || (!prefs.typing && !preview)) return;
  stage?.onUserType(preview?'!':'');
  const now=performance.now(),wave=typingWaveReady(now);
  if (!snowfall && !wave) return;
  const ratio=Number.isFinite(caretX) && editor?.w ? Math.max(0,Math.min(1,(caretX-editor.x)/editor.w)) : .15+Math.random()*.7;
  snowfall?.triggerTypingShed($('snow'), {caretRatio:ratio});
  if (!wave) return;
  typingAt=now;
  const x=editor ? editor.x-pane.x+editor.w*ratio : petX+100;
  const y=composerBox ? composerBox.y-pane.y-5 : petY+80;
  waves.disturb(x/core.RIPPLE.cellWidth,y/core.RIPPLE.cellHeight,{amplitudeScale:.48,radiusScale:.72,duration:.22,loadWeight:.4});
  animate(700);
}
let dockScroll=0;
function toggle(next = !open) {
  if (open && !next) {
    if (settingsSave) store();
    dockScroll=main.scrollTop;
    releaseVials();releaseEffort();
    // Reopening already rebuilds these controls from prefs. Keep only the shell and scroll position.
    main.replaceChildren();head.replaceChildren();rail.replaceChildren();
  }
  open = next;
  dock.dataset.dockOpen = next ? '1':'0';
  trigger.setAttribute('aria-expanded', String(next));
  if (next) {renderDock();main.scrollTop=dockScroll;if (tab==='system') checkLanguage();}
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
      if (changed) { clearInteraction();clearStudio();widestBox=0; }
      syncRun(!!data.running,changed,!!data.stopped);
      measured={...data,viewport:data.viewport || {w:innerWidth,h:innerHeight}};
      const box=data.box || data.composer;
      if (box && data.thread) {
        widestBox=data.thread.w-box.w>70 ? box.w : Math.max(widestBox,box.w);
      }
      if (data.thread) fitViewport();
      else thread=editor=composerBox=footer=null;
      locate();
      if (changed && pane) { syncVideo();animate(220);refreshStudio(); }
      break;
    }
    case 'toggle': toggle(); break;
    case 'outside': closeUnpinned(); closeTelemetry(); break;
    case 'typing': typing(false,data.x); break;
    case 'interaction': interaction(data.kind);break;
    case 'pointer': motion(data.x,data.y,data.burst,data.foreground,data.inComposer); break;
    case 'leave': leaveField();break;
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
addEventListener('pagehide',clearInteraction);
addEventListener('pagehide',()=>habitatLight?.disconnect());
reduceMedia.addEventListener('change',()=>apply(),embedded ? {signal:embedded.signal}:undefined);
darkMedia.addEventListener('change',()=>{
  if (prefs.theme==='auto') { apply('theme'); syncThemeControls(); }
},embedded ? {signal:embedded.signal}:undefined);
addEventListener('pagehide', () => { if (settingsSave) store(); stage?.dispose(); snowfall?.destroy(); releaseWallpaper(); cancelAnimationFrame(frame);field?.dispose(); glow?.dispose(); clearTimeout(auraTimer);clearTimeout(timer); clearTimeout(releaseTimer); clearTimeout(resizeTimer); cancelAnimationFrame(settleFrame); });
