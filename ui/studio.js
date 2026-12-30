// Codex Studio adapter modified 2026-12-30 by Xiayuxuann. GPL-3.0-only.
'use strict';
const studio=$('studio'), meter=$('meter'), telemetry=$('telemetry');
let stats, nativeFill=null, studioTab='overview', usageRange=182, statsEnabled, selectedDay;
let contextVial,overviewState,tabState,telemetryState;
let outputSample,rateExpiry,outputRate='';
function resetOutputRate() {
  clearTimeout(rateExpiry);
  outputSample=null;
  if (!outputRate) return;
  outputRate='';
  if (!meter.hidden) drawMeter();
  if (!telemetry.hidden) drawTelemetry();
}
// Observed throughput, not model decode speed. Never bridge pauses or distinct runs.
function sampleOutput(output) {
  if (!runAt || !active || home || !validCount(output)) return resetOutputRate();
  const now=performance.now(),previous=outputSample;
  if (!previous || output<previous.output || now-previous.at>8000) {
    resetOutputRate();
    outputSample={output,at:now};
    return;
  }
  const dt=now-previous.at;
  if (output===previous.output || dt<500) return;
  const rate=(output-previous.output)*1000/dt;
  outputRate=`≈${rate.toFixed(1)} TPS`;
  outputSample={output,at:now};
  clearTimeout(rateExpiry);
  rateExpiry=setTimeout(resetOutputRate,8000);
}
const validCount=n=>Number.isFinite(n) && n>=0;
function tokens(n) {
  if (!validCount(n)) return '--';
  for (const [scale,key] of [[1e9,'B'],[1e6,'M'],[1e3,'k']]) if (n>=scale*.99995) return Math.round(n/scale*10)/10+key;
  return String(n);
}
function hitRate(item) {
  return validCount(item?.cached) && validCount(item?.input) && item.input>0 && item.cached<=item.input ?
    `${Math.round(1000*item.cached/item.input)/10}%` : '--';
}
const hasCount=()=>validCount(stats?.last?.total) && validCount(stats?.window) && stats.window>0;
const contextFill=()=>hasCount() ? Math.min(1,stats.last.total/stats.window) : nativeFill;
const canShowVial=fill=>fill!=null && pane.w>=305;
function configureStudio() {
  embedded?.watchMeter(prefs.meter && !prefs.hideAI);
  const enabled=prefs.localStats && !prefs.hideAI &&
    (prefs.dashboard ? (prefs.meter?'on':'home') : (prefs.meter?'thread':false));
  if (statsEnabled!==enabled) {
    statsEnabled=enabled;
    stats=undefined;
    nativeFill=null;
    resetOutputRate();
    send('stats:'+(enabled||'off'));
  }
  refreshStudio();
}
function clearStudio() {
  stats=undefined;
  nativeFill=null;
  selectedDay=null;
  overviewState=tabState=null;
  studio.replaceChildren();
  closeTelemetry();
  studioTab='overview';
}
function refreshStudio() {
  if (pane && !prefs.hideAI && active && (home ? prefs.dashboard : prefs.meter)) readUsage();
  drawStudio();
}
function closeTelemetry() {
  if (contextVial) { releaseVials(); contextVial=null; }
  telemetryState=null;
  if (telemetry.hidden) return;
  telemetry.hidden=true;
  telemetry.replaceChildren();
  meter.setAttribute('aria-expanded','false');
  reportZones();
}
// Bands are measured from the bottom up. Fit the dashboard in the largest clear gap.
function studioSpace(y) {
  let end=Math.min(y-12,pets.hidden ? y-12 : petY-10);
  let start=9,space=0;
  for (const band of measured?.bands || []) {
    const below=band.bottom+12;
    if (end-below>space) {start=below;space=end-below;}
    end=Math.min(end,band.top-12);
  }
  if (end-9>=space) {start=9;space=end-9;}
  const room=Math.max(94,y-(pets.hidden?66:117));
  const height=Math.min(282,room,space);
  const top=Math.min(start+space-height,Math.max(start,Math.min(44,(room-height)/2)));
  return {top,height};
}
// Reserve the vial and percentage first. Fixed field budgets avoid measuring changing text on each sample.
function fitMeter(inline,space) {
  const cache=92,quota=62;
  const width=inline ? Math.min(space,190+(prefs.meterQuota?quota*2:0)+(prefs.meterCache?cache:0)) : space;
  let free=width-58;
  function fits(cost) {
    if (free<cost) return false;
    free-=cost;
    return true;
  }
  const showCache=prefs.meterCache && (!inline || fits(cache));
  const showQuota=inline && prefs.meterQuota && fits(quota);
  meter.classList.toggle('with-cache',showCache);
  meter.classList.toggle('with-quota',showQuota);
  meter.classList.toggle('with-second',showQuota && fits(quota));
  meter.classList.toggle('with-label',!inline || fits(46));
  meter.classList.toggle('with-detail',inline && fits(80));
  return width;
}
function positionStudio() {
  const box=composerBox || editor;
  const anchor=editor || box;
  const inset=3;
  const visible=pane && box && anchor && !prefs.hideAI && !open &&
    anchor.x>=pane.x-inset && anchor.x+anchor.w<=pane.x+pane.w+inset &&
    anchor.y>=pane.y-inset && anchor.y+anchor.h<=pane.y+pane.h+inset && box.y>pane.y;
  const space=visible && home && prefs.dashboard && pane.w>=266 ? studioSpace(box.y-pane.y) : null;
  studio.hidden=!space || space.height<90;
  if (studio.hidden && (prefs.hideAI || !prefs.dashboard || !prefs.localStats) && studio.childElementCount) {
    overviewState=tabState=null;
    studio.replaceChildren();
  }
  meter.hidden=!(visible && !home && prefs.meter && pane.w>=220 && pane.h>=145);
  if (meter.hidden) closeTelemetry();
  syncStudioRefresh();
  if (!visible) return;
  const x=box.x-pane.x, y=box.y-pane.y;
  const clamp=(n,w)=>Math.max(8,Math.min(n,pane.w-w-8));
  if (!studio.hidden) {
    const w=Math.min(Math.max(420,box.w),700,pane.w-24);
    const {height,top}=space;
    Object.assign(studio.style,{width:w+'px',height:height+'px',left:centered(clamp(x+(box.w-w)/2,w),pane.w),top:top+'px'});
  }
  if (meter.hidden) return;
  const right=pane.w-x-box.w;
  const side=Math.max(x,right);
  const inline=!!footer && footer.w>=78 && footer.h>=18 && footer.x>=box.x && footer.x+footer.w<=box.x+box.w+1 &&
    footer.y>=anchor.y+anchor.h-1 && footer.y+footer.h<=Math.min(box.y+box.h,pane.y+pane.h)+1;
  const width=fitMeter(inline,inline ? footer.w-20 : side>=140 ? Math.min(152,side-16):32);
  const height=inline ? Math.min(26,footer.h):34;
  const left=inline ? footer.x-pane.x+(footer.w-width)/2 : clamp(x>=width+16 ? x-width-9 : right>=width+16 ? x+box.w+9 : x,width);
  const top=inline ? footer.y-pane.y+(footer.h-height)/2 : Math.min(pane.h-40,Math.max(6,side>=width+16 ? y+box.h-37 : y-38));
  meter.classList.toggle('inline',inline);
  meter.classList.toggle('compact',width===32);
  Object.assign(meter.style,{left:centered(left,pane.w),bottom:(pane.h-top-height)+'px',width:width+'px',height:height+'px'});
  if (!telemetry.hidden) {
    const w=Math.min(332,pane.w-16);
    const anchor=Math.max(60,Math.min(y,top));
    Object.assign(telemetry.style,{left:clamp(left+(width-w)/2,w)+'px',width:w+'px',bottom:(pane.h-anchor+6)+'px',maxHeight:(anchor-14)+'px'});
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
function setReading(node,value) {
  if (!node.firstChild) node.textContent=value;
  else if (node.firstChild.data!==value) node.firstChild.data=value;
}
function setReadingButton(control,label) {
  if (control.title===label) return;
  setReading(control,label);
  control.title=label;
  control.setAttribute('aria-label',label);
}
function drawMetrics(grid,items) {
  items.forEach(([name,n],i)=>{
    let tile=grid.children[i];
    if (!tile) {
      tile=el('div','metric');
      tile.append(el('span'),el('b'));
      grid.append(tile);
    }
    setReading(tile.firstElementChild,name);
    setReading(tile.lastElementChild,typeof n==='string'?n:tokens(n));
    const title=validCount(n)?n.toLocaleString(prefs.language):'';
    if (tile.title!==title) tile.title=title;
  });
}
function modelName() {
  const selected=usage?.models?.find(m=>m.name===usage.model) || (!usage?.model && usage?.models?.find(m=>m.preferred));
  return selected?.label || usage?.model || 'Codex';
}
function localDate(date) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
function calendarDays(source,count,today) {
  const days=new Map();
  for (let i=count-1;i>=0;i--) {
    const date=localDate(new Date(today.getFullYear(),today.getMonth(),today.getDate()-i,12));
    days.set(date,{date,rows:[],tokens:0});
  }
  for (const row of source||[]) {
    const day=days.get(row.date?.slice(0,10));
    if (!day || !validCount(row.tokens)) continue;
    day.tokens+=row.tokens;
    day.rows.push(row);
  }
  return Array.from(days.values());
}
function dailyUsage(previous) {
  const local=!!stats?.days?.length;
  const source=local ? stats.days : usage?.days;
  const today=new Date();
  const count=local ? usageRange : Math.min(30,usageRange);
  const list=previous && previous.source===source && previous.count===count && previous.list.at(-1).date===localDate(today) ?
    previous.list:calendarDays(source,count,today);
  const focus=selectedDay && list.find(day=>day.date===selectedDay && day.rows.length);
  const rows=focus ? focus.rows : list.flatMap(day=>day.rows);
  const sum=key=>rows.length && rows.every(row=>validCount(row[key])) ? rows.reduce((n,row)=>n+row[key],0):null;
  const totals={total:sum('tokens'),input:sum('input'),cached:sum('cached'),output:sum('output')};
  const models=new Map();
  if (local) for (const row of rows) {
    const name=row.model || text('未知模型','Unknown model');
    models.set(name,(models.get(name)||0)+row.tokens);
  }
  return {local,source,list,focus,totals,models:[...models].sort((a,b)=>b[1]-a[1]),count,populated:list.some(day=>day.rows.length)};
}
function activityChart(main,initial) {
  const {local,count}=initial;
  let list,focus;
  const head=el('div','daily-head');
  const caption=el('span','',local?text('活跃 0 天','Active 0d'):text('账号每日用量','Daily account usage'));
  const ranges=el('div','daily-ranges');
  ranges.setAttribute('role','group');ranges.setAttribute('aria-label',text('用量时间范围','Usage time range'));
  for (const range of local?[7,30,90,182]:[7,30]) {
    const label=range===182 ? text('26 周','26W') : range+text(' 天','D');
    const b=button(label,()=>{usageRange=range;selectedDay=null;drawStudio();},'daily-range');
    b.setAttribute('aria-pressed',String(count===range));ranges.append(b);
  }
  head.append(caption,ranges);
  main.append(head);
  if (!initial.populated) {
    main.append(el('div','daily-empty',!prefs.localStats?text('本地统计已关闭','Local statistics off'):text('这段时间暂无用量记录','No usage records for this period')));
    return;
  }
  const chart=el('div','daily');
  const rows=count===7?1:count===30?3:7;
  if (count===182) {
    const months=el('div','daily-months');
    months.setAttribute('aria-hidden','true');
    const format=new Intl.DateTimeFormat(prefs.language,{month:'short'});
    initial.list.forEach(({date},i)=>{
      if (!date.endsWith('-01')) return;
      const week=Math.floor(i/rows);
      const label=el('time','',format.format(new Date(date+'T12:00:00')));
      label.dateTime=date.slice(0,7);
      label.style.gridColumn=week>=24 ? '-2' : String(week+1);
      if (week>=24) label.style.justifySelf='end';
      months.append(label);
    });
    main.append(months);
  }
  chart.style.setProperty('--rows',rows);
  chart.dataset.days=count;
  chart.setAttribute('role','group');
  chart.setAttribute('aria-label',text('每日 Token 用量','Daily tokens'));
  const axis=el('div','daily-axis');
  const dates=el('span');
  const legend=el('span','daily-legend');
  legend.append(text('少','Less'));
  for (let i=0;i<5;i++) { const square=el('i');square.dataset.level=i;legend.append(square); }
  legend.append(text('多','More'));
  axis.append(dates,legend);
  function describe(day) {
    dates.textContent=day?`${day.date} · ${day.rows.length?tokens(day.tokens)+' Token':text('无记录','No record')}` : `${list[0].date} – ${list.at(-1).date}`;
  }
  let entry;
  function tabStop(cell) {
    if (entry===cell) return;
    if (entry) entry.tabIndex=-1;
    entry=cell;
    if (entry) entry.tabIndex=0;
  }
  const cells=initial.list.map(({date},i)=>{
    const cell=button('',()=>{
      selectedDay=selectedDay===date ? null : date;
      drawStudio();
    },'daily-cell');
    cell.textContent=count===7 ? date.slice(5).replace('-','/') : '';
    cell.dataset.day=date;
    cell.setAttribute('aria-pressed','false');
    cell.tabIndex=-1;
    cell.onfocus=()=>{tabStop(cell);describe(list[i]);};
    cell.onmouseenter=()=>describe(list[i]);
    cell.onmouseleave=cell.onblur=()=>describe(focus);
    chart.append(cell);
    return cell;
  });
  chart.onkeydown=event=>{
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const steps={ArrowLeft:-rows,ArrowRight:rows,ArrowUp:-1,ArrowDown:1,Home:1,End:-1};
    const key=event.key;
    if (!Object.hasOwn(steps,key)) return;
    event.preventDefault();event.stopPropagation();
    const start=key==='Home' ? -1 : key==='End' ? cells.length : cells.indexOf(event.target);
    for (let i=start+steps[key];cells[i];i+=steps[key]) {
      if (!cells[i].disabled) {cells[i].focus();break;}
    }
  };
  main.append(chart,axis);
  let selected;
  function update(data) {
    const changed=list!==data.list;
    if (!changed && focus===data.focus) return;
    list=data.list;
    focus=data.focus;
    const next=focus && cells[list.indexOf(focus)];
    if (selected!==next) {
      selected?.setAttribute('aria-pressed','false');
      next?.setAttribute('aria-pressed','true');
      selected=next;
    }
    describe(focus);
    if (!changed) return;
    const activeDays=list.filter(d=>d.tokens>0).length;
    if (local) caption.textContent=text(`活跃 ${activeDays} 天`,`Active ${activeDays}d`);
    // A new peak can change the shade of an otherwise unchanged day.
    const max=Math.max(1,...list.map(d=>d.tokens));
    list.forEach((day,i)=>{
      const cell=cells[i];
      const summary=local?day.rows.slice().sort((a,b)=>b.tokens-a.tokens).map(r=>`${r.model||text('未知模型','Unknown model')} · ${tokens(r.tokens)}`):[];
      const title=[day.date,day.rows.length?`${day.tokens.toLocaleString(prefs.language)} Token`:text('无记录','No record'),...summary].join('\n');
      const level=String(Math.ceil(4*Math.sqrt(day.tokens/max)));
      if (cell.title!==title) {cell.title=title;cell.setAttribute('aria-label',title);}
      if (cell.dataset.level!==level) cell.dataset.level=level;
      const empty=!day.rows.length;
      if (cell.disabled!==empty) cell.disabled=empty;
    });
    if (!entry || entry.disabled) tabStop(selected || cells.findLast(cell=>!cell.disabled));
  }
  update(initial);
  return update;
}
function modelBreakdown(parent,data,limit=Infinity) {
  let list=parent.querySelector('.model-share');
  if (!data.models.length) {list?.remove();return;}
  if (!list) {
    list=el('div','model-share');
    const title=el('div','pair');
    title.append(el('strong','',text('模型用量','By model')));
    list.append(title);
    parent.prepend(list);
  }
  const title=list.firstElementChild;
  const clear=title.querySelector('.clear-day');
  if (data.focus) {
    const label=data.focus.date.slice(5)+' ×';
    if (clear) setReadingButton(clear,label);
    else {
      title.querySelector('small')?.remove();
      title.append(button(label,()=>{selectedDay=null;drawStudio();},'clear-day'));
    }
  } else {
    clear?.remove();
    if (!title.querySelector('small')) title.append(el('small','',text(`近 ${data.count} 天`,`${data.count} days`)));
  }
  const length=Math.min(data.models.length,limit);
  while (list.childElementCount>length+1) list.lastElementChild.remove();
  for (let i=0;i<length;i++) {
    const [model,n]=data.models[i];
    let row=list.children[i+1];
    if (!row) {
      row=el('div','share-row');
      row.append(el('span'),el('b'),el('small'),el('progress'));
      list.append(row);
    }
    const [name,value,percent,bar]=row.children;
    const part=data.totals.total ? n/data.totals.total:0;
    setReading(name,model);
    setReading(value,tokens(n));
    setReading(percent,Math.round(part*100)+'%');
    if (bar.position!==part) bar.value=part;
    if (bar.getAttribute('aria-label')!==model) bar.setAttribute('aria-label',model);
    const hint=`${model} · ${n.toLocaleString(prefs.language)} Token`;
    if (row.title!==hint) row.title=hint;
  }
}
function overview() {
  const key=[prefs.language,prefs.localStats,usageRange,localDate(new Date())].join(':');
  const state=overviewState;
  const sameAccount=state && state.usage===usage && state.model===usage?.model && state.effort===usage?.effort;
  const sameHistory=state?.key===key && state.stats===stats && state.selectedDay===selectedDay;
  if (sameHistory && sameAccount && state.pending===pendingModel) return;
  const data=sameHistory && state.data.local ? state.data:dailyUsage(state?.data);
  if (!data.focus) selectedDay=null;
  const rebuild=state?.key!==key || state.data.local!==data.local || state.data.populated!==data.populated;
  if (rebuild) {
    const view=el('div','studio-view');view.setAttribute('role','tabpanel');
    const intro=el('div','studio-intro'),overview=el('div','studio-overview');
    const main=el('div','studio-overview-main'),aside=el('aside','studio-overview-aside');
    const grid=el('div','metrics');
    main.append(grid);
    overviewState={key,intro,grid,aside,updateChart:activityChart(main,data)};
    overview.append(main,aside);
    view.append(intro,overview);
    studio.replaceChildren(studioNav(),view);
  } else {
    state.updateChart?.(data);
    if (!sameAccount || state.pending!==pendingModel) studio.querySelector('.refresh').disabled=usage?.status==='loading'||!bridge||!!pendingModel;
  }
  const refreshAccount=rebuild || !sameAccount;
  const refreshIntro=refreshAccount || state.stats!==stats;
  Object.assign(overviewState,{data,stats,usage,model:usage?.model,effort:usage?.effort,selectedDay,pending:pendingModel});
  const {intro,grid,aside}=overviewState;
  const totals=data.local?data.totals:stats?.totals;
  if (refreshIntro) {
    intro.replaceChildren(el('strong','',modelName()));
    if (usage?.plan) intro.append(el('span','studio-plan',usage.plan));
    if (usage?.effort) intro.append(el('span','studio-effort',text('推理 · ','Reasoning · ')+effortLabel(usage.effort)));
    if (totals) intro.append(el('span','scope',text(`本机 · ${stats.count} 个会话`,`Local · ${stats.count} chats`)));
  }
  if (refreshAccount) drawQuotaPreview(aside);
  if (sameHistory && data.local) return;
  modelBreakdown(aside,data,2);
  drawMetrics(grid,totals ? [
    [data.focus?text('当日 Token','Day tokens'):text('总计 Token','Total tokens'),totals.total],
    [text('输入','Input'),totals.input],[text('输出','Output'),totals.output],[text('缓存命中','Cache hit'),hitRate(totals)]
  ]:[
    [text('账号 Token','Account tokens'),usage?.lifetime],[text('模型','Models'),usage?.models?.length],
    [text('配额池','Quota pools'),usage?.limits?.length||null],[data.focus?text('当日 Token','Day tokens'):text('区间 Token','Period tokens'),data.totals.total]
  ]);
}
function drawQuotaPreview(aside) {
  if (!aside.querySelector('.quota-preview-head')) {
    const quotaHead=el('div','quota-preview-head');
    quotaHead.append(el('span','',text('模型配额','Model quotas')));
    quotaHead.append(button(text('查看全部','View all'),()=>{studioTab='quota';drawStudio();},'quota-more'));
    aside.append(quotaHead);
  }
  aside.querySelector(':scope > .quota-group,:scope > .ctrl-desc')?.remove();
  const pool=primaryPool();
  const row=pool && quotaGroup(pool,true);
  if (row) {
    row.title=row.textContent;
    aside.append(row);
  } else {
    const note=quotaWidget(true).querySelector('.ctrl-desc');
    aside.append(el('span','ctrl-desc',note?.textContent||text('暂无可用配额','No quota data available')));
  }
}
function showModels(view) {
  modelBreakdown(view,dailyUsage());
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
function drawDetailTab() {
  const models=studioTab==='models';
  const date=models?localDate(new Date()):null;
  const history=models?stats?.days:null;
  const day=models?selectedDay:null;
  const state=tabState;
  if (state?.tab===studioTab && state.language===prefs.language && state.usage===usage &&
      state.pending===pendingModel && state.model===usage?.model && state.date===date &&
      state.history===history && state.day===day) return;
  overviewState=null;
  tabState={tab:studioTab,language:prefs.language,usage,pending:pendingModel,model:usage?.model,date,history,day};
  const view=el('div','studio-view');view.setAttribute('role','tabpanel');
  if (models) showModels(view);
  else view.append(quotaWidget(true));
  studio.replaceChildren(studioNav(),view);
}
function drawStudio() {
  positionStudio();
  if (!studio.hidden) {
    if (studioTab==='overview') {tabState=null;overview();}
    else drawDetailTab();
    const label=text('模型与配额','Models & quotas');
    if (studio.getAttribute('aria-label')!==label) studio.setAttribute('aria-label',label);
  }
  if (!meter.hidden) drawMeter();
  if (!telemetry.hidden) drawTelemetry();
  reportZones();
}
function primaryPool() {
  return usage?.limits?.find(l=>l.name===usage.model) || usage?.limits?.find(l=>/^codex$/i.test(l.name)) || usage?.limits?.[0];
}
const meterState={};
function drawMeter() {
  const fill=contextFill();
  const pct=fill==null?'--':Math.round(100*fill)+'%';
  const cache=hitRate(prefs.cacheScope==='session'?stats?.total:stats?.last);
  const label=text('上下文 ','Context ')+pct;
  const hit=text('缓存 ','Cache ')+cache;
  const pool=primaryPool();
  const windows=prefs.meterQuota ? [pool?.primary,pool?.secondary].filter(w=>validCount(w?.used)) : [];
  const limitsKey=prefs.language+windows.map(w=>`${w.minutes}:${w.used}`).join('/');
  let remaining=meterState.remaining;
  if (limitsKey!==meterState.limitsKey) {
    const limits=meter.querySelector('.meter-limits');
    limits.replaceChildren();
    remaining=[];
    for (const [i,w] of windows.entries()) {
      const amount=Math.max(0,Math.round((100-w.used)*10)/10)+'%';
      const period=w.minutes%1440===0 && w.minutes ? `${w.minutes/1440}d` : w.minutes%60===0 && w.minutes ? `${w.minutes/60}h` : w.minutes ? `${w.minutes}m` : text('余','Left');
      const cell=el('span','',period+' ');
      cell.append(el('b','',amount));limits.append(cell);
      remaining.push(`${quotaDuration(w.minutes,i)} ${text('剩余','left')} ${amount}`);
    }
    if (!remaining.length) limits.append(el('span','',text('额度 --','Quota --')));
  }
  if (meterState.language!==prefs.language) {
    meterState.language=prefs.language;
    meterState.cached=el('b','',cache);
    meterState.context=document.createTextNode(pct);
    meterState.summary=el('small','',hit);
    const context=el('b');
    context.append(el('span','',text('上下文 ','Context ')),meterState.context);
    meter.querySelector('.meter-cache').replaceChildren(text('缓存 ','Cache '),meterState.cached);
    meter.querySelector('.meter-copy').replaceChildren(context,meterState.summary);
  } else {
    setReading(meterState.cached,cache);
    setReading(meterState.summary,hit);
    if (meterState.pct!==pct) meterState.context.data=pct;
  }
  const size=hasCount() ? `${tokens(stats.last.total)} / ${tokens(stats.window)}` : '';
  const rate=prefs.meterSpeed ? outputRate : '';
  const detail=meter.querySelector('.meter-size');
  if (detail.textContent!==(rate || size)) detail.textContent=rate || size;
  detail.classList.toggle('rate',!!rate);
  const quotas=prefs.meterQuota ? (remaining.length?[pool.name,...remaining]:[text('配额不可用','Quota unavailable')]) : [];
  const title=[label,size || (fill!=null && 'Codex'),prefs.meterCache && hit,rate,...quotas].filter(Boolean).join(' · ');
  if (meter.title!==title) {meter.title=title;meter.setAttribute('aria-label',title);}
  const pace=fill>=.9?'low':fill>=.75?'tight':'ok';
  if (meterState.pace!==pace) meter.dataset.pace=pace;
  if (meterState.pct!==pct) {
    meter.style.setProperty('--meter-fill',fill==null?'0%':pct);
    meter.dataset.known=String(fill!=null);
  }
  Object.assign(meterState,{limitsKey,remaining,pct,pace});
}
function buildTelemetry(key,title,available,signature,native) {
  if (contextVial) {releaseVials();contextVial=null;}
  const head=el('div','pair');
  telemetry.setAttribute('aria-label',title);
  head.append(el('strong','',title),button(text('关闭','Close'),closeTelemetry,'close','close'));
  const details=el('div','reading');
  telemetry.replaceChildren(head,details);
  const state={key};
  if (available || native) {
    const line=el('div','pair');
    state.size=el('span');
    line.append(state.size);
    const breakdown=el('div','breakdown');
    if (signature) {
      contextVial={canvas:el('canvas','context-vial')};
      breakdown.append(contextVial.canvas);
    }
    if (!available) {
      breakdown.append(state.size);
      details.append(breakdown);
      return state;
    }
    state.sample=button('',()=>update('cacheScope',prefs.cacheScope==='session'?'latest':'session'),'sample');
    line.append(state.sample);
    state.grid=el('div','metrics');
    breakdown.append(state.grid);
    state.speed=el('div','pair output-rate');
    state.speed.append(el('span','',text('估算输出速度','Estimated output rate')),el('b'));
    state.compare=el('div','cache-compare');
    for (const label of [text('最近一次','Latest'),text('会话平均','Session')]) {
      const row=el('div','cache-bar');
      const bar=el('progress');bar.setAttribute('aria-label',label);
      row.append(el('span','',label),bar,el('b'));
      state.compare.append(row);
    }
    details.append(line,breakdown,state.speed,state.compare);
  } else details.append(el('span','scope',!prefs.localStats ? text('本地统计已关闭','Local statistics off') : text('暂无可核对的会话用量','No matching usage record')));
  return state;
}
function drawTelemetry() {
  const title=text('上下文用量','Context usage');
  const fill=contextFill();
  const available=!!(stats?.last || stats?.total);
  const native=fill!=null && !hasCount();
  const capacity=native ? 100 : stats?.window;
  const signature=canShowVial(fill) ? [capacity,dark,still,app.dataset.agCsAccent].join(':') : null;
  // Keep the focused controls and the mounted water simulation in place between samples.
  const key=[prefs.language,prefs.localStats,available,native,signature].join(':');
  if (telemetryState?.key!==key) telemetryState=buildTelemetry(key,title,available,signature,native);
  const state=telemetryState;
  if (!state.quota || state.usage!==usage) {
    state.quota?.remove();
    state.usage=usage;
    state.quota=quotaWidget(true);
    state.refresh=button(text('刷新配额','Refresh usage'),()=>readUsage(true));
    state.quota.querySelector('.pair').append(state.refresh);
    telemetry.append(state.quota);
  }
  const disabled=usage?.status==='loading' || !bridge || !!pendingModel;
  if (state.refresh.disabled!==disabled) state.refresh.disabled=disabled;
  if (!available && !native) return;
  setReading(state.size,native ? `Codex · ${Math.round(fill*100)}%` : `${tokens(stats.last?.total)} / ${tokens(stats.window)} Token`);
  if (contextVial) {
    const canvas=contextVial.canvas;
    const label=`${title} · ${Math.round(fill*100)}%`;
    if (canvas.title!==label) {canvas.title=label;canvas.setAttribute('aria-label',label);}
    if (!contextVial.engine) contextVial.engine=fillVial(canvas,fill,capacity);
    else if (contextVial.fill!==fill) {
      contextVial.engine.setLevel(fill);
      if (still) contextVial.engine.step(.016);
    }
    contextVial.fill=fill;
  }
  if (!available) return;
  const average=prefs.cacheScope==='session';
  setReadingButton(state.sample,average?text('会话平均','Average'):text('最近一次','Latest'));
  const record=average?stats.total:stats.last;
  drawMetrics(state.grid,[[text('缓存命中','Cache hit'),hitRate(record)],[text('缓存读取','Cached input'),record?.cached],
    [text('输入','Input'),record?.input],[text('输出','Output'),record?.output]]);
  if (state.speed.hidden!==!outputRate) state.speed.hidden=!outputRate;
  setReading(state.speed.lastElementChild,outputRate);
  const items=[stats.last,stats.total];
  const missing=items.some(item=>hitRate(item)==='--');
  if (state.compare.hidden!==missing) state.compare.hidden=missing;
  if (!missing) items.forEach((item,i)=>{
    const row=state.compare.children[i],bar=row.querySelector('progress');
    if (bar.max===item.input && bar.position!==-1 && bar.value===item.cached) return;
    bar.max=item.input;bar.value=item.cached;
    row.title=`${item.cached.toLocaleString(prefs.language)} / ${item.input.toLocaleString(prefs.language)}`;
    setReading(row.lastElementChild,hitRate(item));
  });
}
meter.onclick=()=>{
  if (!telemetry.hidden) return closeTelemetry();
  telemetry.hidden=false;
  meter.setAttribute('aria-expanded','true');
  refreshStudio();
};
addEventListener('keydown',e=>{if(e.key==='Escape') closeTelemetry();});
addEventListener('pointerdown',e=>{const path=e.composedPath();if(!path.includes(meter) && !path.includes(telemetry)) closeTelemetry();},true);
bridge?.addEventListener('message',({data})=>{
  if (data.revision!==revision || !statsEnabled) return;
  if (data.type==='context' && !home && prefs.meter) {
    nativeFill=validCount(data.value) && data.value<=1 ? data.value : null;
    if (!hasCount() && !meter.hidden) {
      drawMeter();
      if (!telemetry.hidden) drawTelemetry();
    }
    return;
  }
  if (data.type!=='stats') return;
  stats=data.stats;
  sampleOutput(stats?.total?.output);
  drawStudio();
});
let studioRefresh;
function syncStudioRefresh() {
  if (active && (!studio.hidden || !meter.hidden)) {
    studioRefresh??=setInterval(pollStudio,30000);
  } else if (studioRefresh!=null) {
    clearInterval(studioRefresh);
    studioRefresh=null;
  }
}
function pollStudio() {
  if (!active || (studio.hidden && meter.hidden)) return;
  readUsage();
  // Midnight can fall inside the account refresh cooldown, even with no log changes.
  const date=overviewState?.data.list.at(-1).date || tabState?.date;
  if (!studio.hidden && date && date!==localDate(new Date())) drawStudio();
}
addEventListener('pagehide',()=>{clearInterval(studioRefresh);clearTimeout(rateExpiry);});
