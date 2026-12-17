// Codex Studio adapter modified 2026-12-17 by Xiayuxuann. GPL-3.0-only.
'use strict';
const studio=$('studio'), meter=$('meter'), telemetry=$('telemetry');
let stats, studioTab='overview', average=false, usageRange=7, statsEnabled;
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
  refreshStudio();
}
function clearStudio() {
  stats=undefined;
  telemetry.hidden=true;
  meter.setAttribute('aria-expanded','false');
  studioTab='overview';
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
  const anchor=editor || box;
  const inset=3;
  const visible=pane && box && anchor && !prefs.hideAI && !open &&
    anchor.x>=pane.x-inset && anchor.x+anchor.w<=pane.x+pane.w+inset &&
    anchor.y>=pane.y-inset && anchor.y+anchor.h<=pane.y+pane.h+inset && box.y>pane.y;
  studio.hidden=!(visible && home && prefs.dashboard && pane.w>=266 && box.y-pane.y>=144);
  meter.hidden=!(visible && !home && prefs.meter && pane.w>=220 && pane.h>=145);
  if (meter.hidden) closeTelemetry();
  if (!visible) return;
  const x=box.x-pane.x, y=box.y-pane.y;
  const clamp=(n,w)=>Math.max(8,Math.min(n,pane.w-w-8));
  if (!studio.hidden) {
    const w=Math.min(Math.max(420,box.w),632,pane.w-24);
    const room=Math.max(94,y-(pets.hidden?66:117));
    const height=Math.min(244,room);
    const top=Math.max(9,Math.min(44,(room-height)/2));
    Object.assign(studio.style,{width:w+'px',height:height+'px',left:clamp(x+(box.w-w)/2,w)+'px',top:top+'px'});
  }
  if (meter.hidden) return;
  const right=pane.w-x-box.w;
  const side=Math.max(x,right);
  const width=side>=137 ? 152:32;
  const left=clamp(x>=width+16 ? x-width-9 : right>=width+16 ? x+box.w+9 : x,width);
  const top=Math.min(pane.h-40,Math.max(6,side>=width+16 ? y+box.h-37 : y-38));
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
  const intro=el('div','studio-intro');
  intro.append(el('strong','',modelName()));
  if (usage?.plan) intro.append(el('span','studio-plan',usage.plan));
  if (usage?.effort) intro.append(el('span','studio-effort',text('推理 · ','Reasoning · ')+effortLabel(usage.effort)));
  const overview=el('div','studio-overview');
  const main=el('div','studio-overview-main'), aside=el('aside','studio-overview-aside');
  const grid=el('div','metrics');
  const totals=stats?.totals;
  if (totals) {
    grid.append(metric(text('总计 Token','Total tokens'),totals.total),metric(text('输入','Input'),totals.input),
      metric(text('输出','Output'),totals.output),metric(text('缓存命中','Cache hit'),hitRate(totals)));
  } else {
    grid.append(metric(text('账号 Token','Account tokens'),usage?.lifetime),metric(text('模型','Models'),usage?.models?.length),
      metric(text('配额池','Quota pools'),usage?.limits?.length||null),metric(text('上下文窗口','Context window'),stats?.window));
  }
  main.append(grid);
  if (totals) main.append(el('span','scope',text(`本机 · ${stats.count} 个会话`,`Local · ${stats.count} chats`)));
  const days=(usage?.days||[]).filter(day=>validCount(day.tokens)).slice(-usageRange);
  const chartHead=el('div','daily-head');
  chartHead.append(el('span','',text('每日用量','Daily usage')));
  const ranges=el('div','daily-ranges');ranges.setAttribute('role','group');ranges.setAttribute('aria-label',text('用量时间范围','Usage time range'));
  for (const range of [7,30]) {
    const b=button(range+text(' 天','D'),()=>{usageRange=range;drawStudio();},'daily-range');
    b.setAttribute('aria-pressed',String(usageRange===range));ranges.append(b);
  }
  chartHead.append(ranges);
  const chart=el('div','daily');
  if (days.length) {
    const max=Math.max(1,...days.map(d=>d.tokens));
    for (const day of days) {
      const bar=el('i');bar.style.setProperty('--bar-height',`${Math.max(2,100*day.tokens/max)}%`);
      bar.title=`${day.date} · ${tokens(day.tokens)}`;chart.append(bar);
    }
    chart.setAttribute('role','img');
    chart.setAttribute('aria-label',text('账号每日用量','Daily account usage'));
  }
  const axis=el('div','daily-axis');
  axis.append(el('span','',days[0]?.date||''),el('span','',days.at(-1)?.date||''));
  main.append(chartHead,chart,axis);
  const quotaHead=el('div','quota-preview-head');
  quotaHead.append(el('span','',text('模型配额','Model quotas')));
  quotaHead.append(button(text('查看全部','View all'),()=>{studioTab='quota';drawStudio();},'quota-more'));
  aside.append(quotaHead);
  const limits=(usage?.limits||[]).slice(0,1);
  for (const limit of limits) {
    const row=quotaGroup(limit,true);
    if (row) {
      if (!aside.querySelector('.quota-group')) row.classList.add('quota-featured');
      aside.append(row);
    }
  }
  if (!limits.length) {
    const note=quotaWidget(true).querySelector('.ctrl-desc');
    aside.append(el('span','ctrl-desc',note?.textContent||text('暂无可用配额','No quota data available')));
  }
  overview.append(main,aside);
  view.append(intro,overview);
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
    const swatch=el('i','model-swatch');swatch.setAttribute('aria-hidden','true');row.append(swatch);
    const meta=el('span','model-meta');
    if (chosen) meta.append(el('span','model-default',text('当前默认','Current default')));
    const levels=(m.levels||[]).map(effortLabel).join(' · ')||text('标准推理','Standard reasoning');
    meta.append(el('span','model-levels',levels));
    row.append(el('strong','',m.label),meta);
    row.title=levels;
    list.append(row);
  }
  const settings=button(text('管理默认模型','Manage model defaults'),()=>{tab='ai';query='';modified=false;toggle(true);main.querySelector('[data-pref=model]')?.scrollIntoView();},'model-settings');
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
function drawMeter() {
  const fill=contextFill();
  const pct=fill==null?'--':Math.round(100*fill)+'%';
  const cache=hitRate(average?stats?.total:stats?.last);
  const label=text('上下文 ','Context ')+pct;
  const hit=text('缓存 ','Cache ')+cache;
  meter.title=label+' · '+hit;
  meter.setAttribute('aria-label',meter.title);
  meter.style.setProperty('--meter-fill',`${fill==null?0:Math.round(100*fill)}%`);
  meter.querySelector('.meter-copy').replaceChildren(el('b','',label),el('small','',hit));
  meter.dataset.known=String(fill!=null);
  meter.dataset.pace=fill>=.9?'low':fill>=.75?'tight':'ok';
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
addEventListener('pagehide',()=>clearInterval(studioRefresh));
