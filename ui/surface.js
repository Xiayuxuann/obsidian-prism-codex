// Obsidian Prism for Codex, 2026-12-15. GPL-3.0-only. UI-only host adaptation.
'use strict';
const $ = id => document.getElementById(id);
const bridge = window.chrome?.webview;
const send = message => bridge?.postMessage(message);
const fail = error => send('error:' + String(error));
window.addEventListener('error', event => fail(event.message + ' ' + event.lineno));
window.addEventListener('unhandledrejection', event => fail(event.reason));
const rig = window.__agDualMascotRig;
const core = window.__agCsRippleCore;
const icon = (name, size = 18) => window.__agPrismDockHostTrigger.mkIcon(document, name, size);
const defaults = Object.freeze({
  theme:'auto', accent:'default', motion:true, glow:true, ripple:true, ambient:68,
  reduced:true, fps:30, width:420, pinned:false, inset:151, offset:0, shift:0,
  enabled:true, roster:'quad', habitat:'auto', winter:false, typing:true,
  wallpaper:false, opacity:14, blur:0, fit:'cover', language:'zh-CN', pause:true,
  tint:0, reaction:true, hideMascot:false, hideWallpaper:false, hideAI:false
});
const key = 'prism.codex.v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(key)) || {}; } catch { localStorage.removeItem(key); }
const prefs = {...defaults};
for (const name of Object.keys(defaults)) {
  if (typeof saved[name] === typeof defaults[name]) prefs[name] = saved[name];
}
prefs.roster = rig.normalizeMascotValue(prefs.roster, 'quad');
const app = document.documentElement;
const dock = $('dock');
const trigger = $('prism');
const pets = $('companions');
const light = $('light');
const darkMedia = matchMedia('(prefers-color-scheme:dark)');
const reduceMedia = matchMedia('(prefers-reduced-motion:reduce)');
const colors = { default:'#71a7fa', cobalt:'#3284f6', iris:'#9370eb', amber:'#d89232', mono:'#999999', warm:'#dd7451' };
let active = !bridge, editor, stage, dark, still, previousZones = '', open = false;
let timer, frame, lastPaint = 0, lastWave = 0, until = 0, field, waves, glow, pointer;
trigger.append(icon('prism'));
const isZh = () => prefs.language === 'zh-CN';
const text = (zh,en) => isZh() ? zh : en;

function locate() {
  const valid = editor && editor.w > 120 && editor.x >= 0 && editor.y > 42 && editor.y < innerHeight;
  const w = Math.min(innerWidth - 12, valid ? editor.w : Math.min(740, innerWidth * .64));
  const x = valid ? editor.x : Math.max(6, (innerWidth-w)*.78);
  const y = valid ? editor.y-4 : innerHeight-105;
  pets.style.width = `${w}px`;
  pets.style.left = `${Math.max(0, Math.min(innerWidth-w, x+prefs.shift))}px`;
  pets.style.top = `${Math.max(0, Math.min(innerHeight-84, y-84+prefs.offset))}px`;
  trigger.style.right = `${Math.min(prefs.inset, Math.max(0, innerWidth-30))}px`;
  if (stage) {
    const reserve = open ? Math.max(0, x+w-innerWidth+prefs.width) : 0;
    stage.setState({rightReserveWidth:Math.min(reserve, Math.max(0, w-240))});
  }
  reportZones();
}
function reportZones() {
  if (!bridge) return;
  const zones = [];
  function rect(el, dx = 0, dy = dx) {
    const b = el?.getBoundingClientRect();
    if (b?.width && b?.height) zones.push([b.left+dx, b.top+dy, b.right-dx, b.bottom-dy].map(Math.round));
  }
  rect(trigger,-1);
  if (open) {
    const sheet = dock.shadowRoot?.querySelector('.prism-dock');
    if (sheet) zones.push([Math.floor(innerWidth - sheet.offsetWidth - 4),32,innerWidth,innerHeight]);
  }
  if (!pets.hidden) {
    pets.querySelectorAll('.ag-v2-mascot-actor').forEach(el => {
      const b = el.getBoundingClientRect();
      zones.push([b.left+18,b.top+28,b.right-18,b.bottom-4].map(Math.round));
    });
    pets.querySelectorAll('.ag-v2-mini-crab-canvas').forEach(el => rect(el,2));
  }
  if (document.querySelector('.ag-cs-codex-backdrop')) zones.push([0,0,innerWidth,innerHeight]);
  const next = JSON.stringify(zones);
  if (next !== previousZones) { previousZones = next; send('zones:'+next); }
}
function refreshStage() {
  pets.hidden = !prefs.enabled || prefs.hideMascot || prefs.roster === 'off';
  if (pets.hidden) { stage?.dispose(); stage = null; return; }
  const state = {camp:'gpt', mascot:prefs.roster, winter:prefs.winter, reducedMotion:still};
  if (!stage) stage = rig.mountDualMascotStage(pets, state);
  else stage.setState(state);
  stage.setHabitatPreview(prefs.habitat);
}
function syncVisibility(value) {
  active = value;
  const asleep = !active && prefs.pause;
  app.dataset.agCsWinBlur = asleep ? '1' : '0';
  stage?.notify('host-sleep', {sleep:asleep, on:asleep});
  const video = $('wall').querySelector('video');
  if (video) {
    if (asleep || still || !prefs.wallpaper || prefs.hideWallpaper) video.pause();
    else video.play().catch(fail);
  }
  clearInterval(timer);
  if (!asleep) { reportZones(); if (bridge) timer = setInterval(reportZones, 90); animate(420); }
}
function resizeFX() {
  const w = Math.max(light.clientWidth, 1), h = Math.max(light.clientHeight, 1);
  const dpr = Math.min(devicePixelRatio, 1.5);
  if (prefs.glow) {
    glow ??= core.mountBrandHorizonGlow($('horizon'), {conv:true, dpr});
    glow.resize(w, h, dpr);
  }
  if (prefs.ripple) {
    const cols = Math.ceil(w / core.RIPPLE.cellWidth), rows = Math.ceil(h / core.RIPPLE.cellHeight);
    const cv = $('waves');
    cv.width = Math.round(w*dpr); cv.height = Math.round(h*dpr);
    waves = core.createWaveField(cols,rows);
    if (!field) field = core.createGlyphField(cv,cols,rows,waves);
    else field.resize(cols,rows,waves,dpr);
    field.invalidate();
  }
  animate(300);
}
function animate(ms) {
  if ((!active && prefs.pause) || (!prefs.glow && !prefs.ripple)) return;
  until = Math.max(until, performance.now()+ms);
  if (!frame) frame = requestAnimationFrame(paint);
}
function paint(now) {
  frame = null;
  if (!active && prefs.pause) return;
  if (now-lastPaint >= 1000/prefs.fps-1 || still) {
    const ambient = prefs.ambient/100;
    const spectrum = prefs.accent;
    if (prefs.glow && glow) glow.draw(now, {dark,still,spectrum,ambientIntensity:ambient,strength:ambient,reach:.47,prism:.48});
    if (prefs.ripple && field) {
      if (!still) waves.advance(Math.min(.05,(now-lastPaint)/1000), 12);
      const strength = pointer && !still ? Math.max(0, 1-(now-pointer.time)/760) : 0;
      field.draw(now, {dark, conv:true, spectrum, ink:dark?[146,148,156]:[104,114,134],
        wave:dark?[214,218,228]:[37,99,235], fontFamily:'Consolas, monospace',
        ambientIntensity:ambient, alphaScale:.48*ambient, prismStrength:ambient,
        aura:{active:!!strength, x:pointer?.x||0, y:pointer?.y||0, radius:142, strength:strength*ambient}
      },still);
    }
    lastPaint = now;
  }
  if (!still && until>now) frame = requestAnimationFrame(paint);
}
function motion(x,y,burst = false) {
  if (still || !active || y < 32 || (open && x >= innerWidth-prefs.width)) return;
  const time = performance.now();
  if (!burst && time-lastWave<80) return;
  lastWave=time;
  pointer = {x, y:y-32, time};
  if (waves && prefs.ripple) {
    waves.disturb(x/core.RIPPLE.cellWidth,(y-32)/core.RIPPLE.cellHeight,{wake:!burst,amplitudeScale:burst?1:.35});
    animate(burst ? 2250 : 1220);
  }
  const pos = pets.getBoundingClientRect();
  if (prefs.reaction && Math.abs(y-pos.bottom)<72) stage?.notify('ripple',{x:x-pos.x});
}
function apply(name) {
  dark = prefs.theme === 'auto' ? darkMedia.matches : ['obsidian','charcoal'].includes(prefs.theme);
  still = !prefs.motion || (prefs.reduced && reduceMedia.matches);
  const warm = ['charcoal','alabaster'].includes(prefs.theme);
  dock.dataset.theme = app.dataset.agCsTheme = dark ? 'dark' : 'light';
  dock.dataset.darkTone = warm ? 'warm' : 'default';
  dock.dataset.motion = app.dataset.agCsMotion = still ? 'off':'ultra';
  app.dataset.agCsIgnoreRm = prefs.reduced ? '0':'1';
  app.dataset.agCsAccent = prefs.accent;
  app.lang = prefs.language;
  app.style.setProperty('--accent', colors[prefs.accent]);
  app.style.setProperty('--trigger', dark ? '#babcc3' : '#71747b');
  dock.style.setProperty('--ag-prism-accent',colors[prefs.accent]);
  dock.style.setProperty('--ag-dock-user-width', prefs.width+'px');
  const tint = dark ? (warm ? '#603c20':'#17264a') : (warm ? '#fff0ca':'#e4f3ff');
  light.style.background = tint + Math.round(prefs.tint*2.55).toString(16).padStart(2,'0');
  $('horizon').hidden = !prefs.glow;
  $('waves').hidden = !prefs.ripple;
  $('wall').hidden = !prefs.wallpaper || prefs.hideWallpaper;
  $('wall').style.opacity = prefs.opacity/100;
  $('wall').style.filter = `blur(${prefs.blur}px)`;
  if ($('wall').firstChild) $('wall').firstChild.style.objectFit = prefs.fit;
  if (!name || ['roster','enabled','hideMascot','winter','motion','reduced','habitat'].includes(name)) refreshStage();
  locate();
  if (!name || ['ripple','glow'].includes(name)) resizeFX();
  field?.invalidate(); glow?.invalidate();
  syncVisibility(active);
}
function update(name,value) {
  prefs[name]=value;
  localStorage.setItem(key, JSON.stringify(prefs));
  apply(name);
}
function toggle(next = !open) {
  open = next;
  dock.dataset.dockOpen = next ? '1':'0';
  trigger.setAttribute('aria-expanded', String(next));
  if (next) renderDock();
  locate();
}
trigger.onclick = () => toggle();
bridge?.addEventListener('message', ({data}) => {
  switch(data.type) {
    case 'active': syncVisibility(data.value); break;
    case 'composer': editor=data; locate(); break;
    case 'toggle': toggle(); break;
    case 'typing': if (prefs.typing) { stage?.onUserType(); motion(pets.offsetLeft+100,pets.offsetTop+80,true); } break;
    case 'pointer': motion(data.x,data.y); break;
  }
});
if (!bridge) addEventListener('pointermove', e => motion(e.clientX,e.clientY));
addEventListener('pointerdown', () => send('drag'),true);
for (const event of ['pointerup','pointercancel','blur']) addEventListener(event, () => send('release'),true);
addEventListener('resize', () => { locate(); resizeFX(); });
for (const media of [reduceMedia,darkMedia]) media.addEventListener('change', () => apply());
addEventListener('pagehide', () => { stage?.dispose(); field?.dispose(); glow?.dispose(); clearInterval(timer); });
