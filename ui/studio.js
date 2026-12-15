// Home Studio and composer adapter for Codex Desktop. 2026-12-15. GPL-3.0-only.
'use strict';
const studio=$('studio'), meter=$('meter'), telemetry=$('telemetry');
let stats, studioTab='overview', average=false, statsEnabled, tube, tubeFrame, lastLevel;
const validCount=n=>Number.isFinite(n) && n>=0;
function tokens(n) {
  if (!validCount(n)) return '--';
  for (const [scale,key] of [[1e9,'B'],[1e6,'M'],[1e3,'k']]) if (n>=scale) return Math.round(n/scale*10)/10+key;
  return String(n);
}
function hitRate(item) {
  return validCount(item?.cached) && validCount(item?.input) && item.input>0 && item.cached<=item.input ?
    `${Math.round(1000*item.cached/item.input)/10}%` : '--';
}
const contextFill=()=>validCount(stats?.last?.total) && stats?.window>0 ? Math.min(1,stats.last.total/stats.window) : null;
function configureStudio() {
  const enabled=prefs.localStats && !prefs.hideAI && (prefs.dashboard || prefs.meter);
  if (statsEnabled!==enabled) {
    statsEnabled=enabled;
    stats=undefined;
    send(enabled?'stats:on':'stats:off');
  }
  if (tube) { tube.setTheme(dark); wakeTube(); }
  refreshStudio();
}
function clearStudio() {
  stats=undefined;
  telemetry.hidden=true;
  meter.setAttribute('aria-expanded','false');
  studioTab='overview';
  lastLevel=undefined;
  cancelAnimationFrame(tubeFrame);
}
function refreshStudio() {
  if (pane && !prefs.hideAI && active && ((home && prefs.dashboard) || !telemetry.hidden)) readUsage();
  drawStudio();
}
function closeTelemetry() {
  if (telemetry.hidden) return;
  telemetry.hidden=true;
  meter.setAttribute('aria-expanded','false');
  reportZones();
}
function positionStudio() {
  const box=composerBox || editor;
  const visible=pane && box && !prefs.hideAI && !open && box.x>=pane.x-1 && box.x+box.w<=pane.x+pane.w+1 && box.y>pane.y;
  studio.hidden=!(visible && home && prefs.dashboard && pane.w>=266 && box.y-pane.y>=144);
  meter.hidden=!(visible && !home && prefs.meter && pane.w>=220 && pane.h>=145);
  if (meter.hidden) closeTelemetry();
  if (!visible) return;
  const x=box.x-pane.x, y=box.y-pane.y;
  const clamp=(n,w)=>Math.max(8,Math.min(n,pane.w-w-8));
  if (!studio.hidden) {
    const w=Math.min(Math.max(420,box.w),632,pane.w-24);
    const room=Math.max(94,y-(pets.hidden?66:117));
    const height=Math.min(208,room);
    const top=Math.max(9,Math.min(44,(room-height)/2));
    Object.assign(studio.style,{width:w+'px',height:height+'px',left:clamp(x+(box.w-w)/2,w)+'px',top:top+'px'});
  }
  if (meter.hidden) return;
  const right=pane.w-x-box.w;
  const side=Math.max(x,right);
  const width=side>=137 ? 118:32;
  const left=clamp(x>=width+16 ? x-width-9 : right>=width+16 ? x+box.w+9 : x,width);
  const top=Math.min(pane.h-56,Math.max(6,side>=width+16 ? y+box.h-53 : y-54));
  meter.classList.toggle('compact',width===32);
  Object.assign(meter.style,{left:left+'px',top:top+'px',width:width+'px'});
  if (!telemetry.hidden) {
    const w=Math.min(332,pane.w-16);
    const anchor=Math.max(60,Math.min(y,top));
    Object.assign(telemetry.style,{left:clamp(left,w)+'px',width:w+'px',bottom:(pane.h-anchor+6)+'px',maxHeight:(anchor-14)+'px'});
  }
}
function studioNav() {
  const bar=el('div','studio-bar');
  const nav=el('div','studio-tabs');
  nav.setAttribute('role','tablist');
  for (const [key,zh,en] of [['overview','概览','Overview'],['models','模型','Models'],['quota','配额','Quotas']]) {
    const b=button(text(zh,en),()=>{studioTab=key;drawStudio();},'studio-tab');
    b.dataset.view=key;
    b.setAttribute('role','tab');b.setAttribute('aria-selected',String(studioTab===key));
    nav.append(b);
  }
  const refresh=button(text('刷新','Refresh'),()=>readUsage(true),'refresh');
  refresh.disabled=usage?.status==='loading'||!bridge||!!pendingModel;
  bar.append(nav,refresh);
  return bar;
}
function metric(name,n) {
  const tile=el('div','metric');
  const value=typeof n==='string'?n:tokens(n);
  tile.append(el('span','',name),el('b','',value));
  if (validCount(n)) tile.title=n.toLocaleString(prefs.language);
  return tile;
}
function modelName() {
  const selected=usage?.models?.find(m=>m.name===usage.model) || (!usage?.model && usage?.models?.find(m=>m.preferred));
  return selected?.label || usage?.model || 'Codex';
}
function overview(view) {
  const row=el('div','pair studio-summary');
  row.append(el('strong','',modelName()),el('span','',usage?.effort||usage?.plan||''));
  const grid=el('div','metrics');
  const totals=stats?.totals;
  if (totals) {
    grid.append(metric(text('总计 Token','Total tokens'),totals.total),metric(text('输入','Input'),totals.input),
      metric(text('输出','Output'),totals.output),metric(text('缓存命中','Cache hit'),hitRate(totals)));
  } else {
    grid.append(metric(text('账号 Token','Account tokens'),usage?.lifetime),metric(text('模型','Models'),usage?.models?.length),
      metric(text('配额池','Quota pools'),usage?.limits?.length||null));
  }
  view.append(row,grid);
  if (totals) view.append(el('span','scope',text(`本机 · ${stats.count} 个会话`,`Local · ${stats.count} chats`)));
  const days=usage?.days?.filter(day=>validCount(day.tokens));
  if (days?.length) {
    const chart=el('div','daily');
    const max=Math.max(1,...days.map(d=>d.tokens));
    for (const day of days) {
      const bar=el('i');bar.style.height=`${100*day.tokens/max}%`;bar.title=`${day.date} · ${tokens(day.tokens)}`;chart.append(bar);
    }
    chart.setAttribute('aria-label',text('账号每日用量','Daily account usage'));view.append(chart);
  }
  const limits=usage?.limits?.[0];
  if (!limits) {
    view.append(el('div','scope',quotaWidget(true).querySelector('.ctrl-desc')?.textContent));
  } else {
    const strip=el('div','quota-strip');
    [limits.primary,limits.secondary].forEach((w,i)=>{
      if (!Number.isFinite(w?.used)) return;
      const remaining=Math.max(0,Math.min(100,100-w.used));
      const item=el('div','pair');
      const bar=el('progress');bar.max=100;bar.value=remaining;bar.setAttribute('aria-label',limits.name);
      item.append(el('span','',quotaDuration(w.minutes,i)),bar,el('b','',`${remaining}%`));strip.append(item);
    });
    view.append(strip);
  }
}
function showModels(view) {
  if (!usage?.models?.length) {
    view.append(el('span','scope',usage?.status==='loading'?text('正在读取模型…','Reading models…'):text('无可用模型','No models available')));
    return;
  }
  const list=el('div','model-list');
  for (const m of usage.models) {
    const row=el('div','pair');
    const chosen=usage.model ? m.name===usage.model : m.preferred;
    row.classList.toggle('chosen',!!chosen);
    row.append(el('strong','',m.label),el('span','',chosen ? text('默认','Default') : m.normal));
    row.title=(m.levels||[]).join(' · ');
    list.append(row);
  }
  const settings=button(text('模型设置','Model settings'),()=>{tab='ai';query='';modified=false;toggle(true);main.querySelector('[data-pref=model]')?.scrollIntoView();});
  view.append(settings,list);
}
function drawStudio() {
  positionStudio();
  if (!studio.hidden) {
    const view=el('div','studio-view');view.setAttribute('role','tabpanel');
    if (studioTab==='quota') view.append(quotaWidget(true));
    else if (studioTab==='models') showModels(view);
    else overview(view);
    studio.replaceChildren(studioNav(),view);
    studio.setAttribute('aria-label',text('模型与配额','Models & quotas'));
  }
  if (!meter.hidden) drawMeter();
  if (!telemetry.hidden) drawTelemetry();
  reportZones();
}
function wakeTube() {
  cancelAnimationFrame(tubeFrame);
  if (!tube || meter.hidden) return;
  let time=performance.now();
  const tick=now=>{
    tube.step(Math.min(.05,(now-time)/1000));time=now;
    if (active && !still && !meter.hidden && !tube.isSettled()) tubeFrame=requestAnimationFrame(tick);
  };
  tubeFrame=requestAnimationFrame(tick);
}
function drawMeter() {
  const fill=contextFill();
  const pct=fill==null?'--':Math.round(100*fill)+'%';
  const cache=hitRate(average?stats?.total:stats?.last);
  const label=text('上下文 ','Context ')+pct;
  const hit=text('缓存 ','Cache ')+cache;
  meter.title=label+' · '+hit;
  meter.setAttribute('aria-label',meter.title);
  meter.querySelector('span').replaceChildren(el('b','',label),el('small','',hit));
  meter.dataset.known=String(fill!=null);
  if (!tube) tube=window.__agVialCore.mountPhysicalWaterVial(meter.querySelector('canvas'),{
    fill:fill??0, getState:()=>({fill:contextFill()??0,maxTokens:stats?.window||1,isDark:dark,streaming:false})
  });
  if (lastLevel!==fill) {lastLevel=fill;tube.setLevel(fill??0);wakeTube();}
}
function drawTelemetry() {
  const head=el('div','pair');
  const title=text('上下文用量','Context usage');
  telemetry.setAttribute('aria-label',title);
  head.append(el('strong','',title),button(text('关闭','Close'),closeTelemetry,'close','close'));
  const details=el('div','reading');
  if (stats?.last || stats?.total) {
    const line=el('div','pair');
    line.append(el('span','',`${tokens(stats.last?.total)} / ${tokens(stats.window)} Token`),
      button(average?text('会话平均','Average'):text('最近一次','Latest'),()=>{average=!average;drawStudio();},'sample'));
    const record=average?stats.total:stats.last;
    const grid=el('div','metrics');
    grid.append(metric(text('缓存命中','Cache hit'),hitRate(record)),metric(text('缓存读取','Cached input'),record?.cached),
      metric(text('输入','Input'),record?.input),metric(text('输出','Output'),record?.output));
    details.append(line,grid);
  } else details.append(el('span','scope',!prefs.localStats ? text('本地统计已关闭','Local statistics off') : text('暂无可核对的会话用量','No matching usage record')));
  const quota=quotaWidget(true);
  const refresh=button(text('刷新配额','Refresh usage'),()=>readUsage(true));
  refresh.disabled=usage?.status==='loading' || !bridge || !!pendingModel;
  quota.querySelector('.pair').append(refresh);
  telemetry.replaceChildren(head,details,quota);
}
meter.onpointerenter=()=>{ if (tube && !still) {tube.agitate();wakeTube();} };
meter.onclick=()=>{
  telemetry.hidden=!telemetry.hidden;
  meter.setAttribute('aria-expanded',String(!telemetry.hidden));
  refreshStudio();
};
addEventListener('keydown',e=>{if(e.key==='Escape') closeTelemetry();});
addEventListener('pointerdown',e=>{if(!meter.contains(e.target) && !telemetry.contains(e.target)) closeTelemetry();},true);
bridge?.addEventListener('message',({data})=>{
  if (data.type!=='stats' || data.revision!==revision || !statsEnabled) return;
  stats=data.stats;
  drawStudio();
});
const studioRefresh=setInterval(()=>{
  if (active && (!studio.hidden || !telemetry.hidden)) readUsage();
},30000);
addEventListener('pagehide',()=>{clearInterval(studioRefresh);cancelAnimationFrame(tubeFrame);tube?.dispose();});
