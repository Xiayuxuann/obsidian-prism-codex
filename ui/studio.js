// Codex Studio adapter modified 2026-12-22 by Xiayuxuann. GPL-3.0-only.
'use strict';
const studio=$('studio'), meter=$('meter'), telemetry=$('telemetry');
let stats, studioTab='overview', average=false, usageRange=182, statsEnabled, selectedDay;
let contextVial;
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
const contextFill=()=>validCount(stats?.last?.total) && stats?.window>0 ? Math.min(1,stats.last.total/stats.window) : null;
function configureStudio() {
  const enabled=prefs.localStats && !prefs.hideAI &&
    (prefs.dashboard ? (prefs.meter?'on':'home') : (prefs.meter?'thread':false));
  if (statsEnabled!==enabled) {
    statsEnabled=enabled;
    stats=undefined;
    resetOutputRate();
    send('stats:'+(enabled||'off'));
  }
  refreshStudio();
}
function clearStudio() {
  stats=undefined;
  selectedDay=null;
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
  if (telemetry.hidden) return;
  telemetry.hidden=true;
  telemetry.replaceChildren();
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
  if (studio.hidden && (prefs.hideAI || !prefs.dashboard) && studio.childElementCount) studio.replaceChildren();
  meter.hidden=!(visible && !home && prefs.meter && pane.w>=220 && pane.h>=145);
  if (meter.hidden) closeTelemetry();
  if (!visible) return;
  const x=box.x-pane.x, y=box.y-pane.y;
  const clamp=(n,w)=>Math.max(8,Math.min(n,pane.w-w-8));
  if (!studio.hidden) {
    const w=Math.min(Math.max(420,box.w),700,pane.w-24);
    const room=Math.max(94,y-(pets.hidden?66:117));
    const height=Math.min(282,room);
    const top=Math.max(9,Math.min(44,(room-height)/2));
    Object.assign(studio.style,{width:w+'px',height:height+'px',left:centered(clamp(x+(box.w-w)/2,w),pane.w),top:top+'px'});
  }
  if (meter.hidden) return;
  const right=pane.w-x-box.w;
  const side=Math.max(x,right);
  const inline=!!footer && footer.w>=78 && footer.h>=18 && footer.x>=box.x && footer.x+footer.w<=box.x+box.w+1 &&
    footer.y>=anchor.y+anchor.h-1 && footer.y+footer.h<=Math.min(box.y+box.h,pane.y+pane.h)+1;
  const width=inline ? Math.min(406,footer.w-20) : side>=140 ? Math.min(152,side-16):32;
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
function localDate(date) {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
function dailyUsage() {
  const local=!!stats?.days?.length;
  const source=local ? stats.days : usage?.days || [];
  const today=new Date();
  const count=local ? usageRange : Math.min(30,usageRange);
  const days=new Map();
  for (let i=count-1;i>=0;i--) {
    const date=localDate(new Date(today.getFullYear(),today.getMonth(),today.getDate()-i,12));
    days.set(date,{date,rows:[],tokens:0});
  }
  for (const row of source) {
    const day=days.get(row.date?.slice(0,10));
    if (!day || !validCount(row.tokens)) continue;
    day.tokens+=row.tokens;
    day.rows.push(row);
  }
  const list=Array.from(days.values());
  const focus=days.get(selectedDay);
  const rows=focus ? focus.rows : list.flatMap(day=>day.rows);
  const sum=key=>rows.length && rows.every(row=>validCount(row[key])) ? rows.reduce((n,row)=>n+row[key],0):null;
  const totals={total:sum('tokens'),input:sum('input'),cached:sum('cached'),output:sum('output')};
  const models=new Map();
  if (local) for (const row of rows) {
    const name=row.model || text('未知模型','Unknown model');
    models.set(name,(models.get(name)||0)+row.tokens);
  }
  return {local,list,focus,totals,models:[...models].sort((a,b)=>b[1]-a[1]),count};
}
function activityChart(main,data) {
  const {local,list,focus,count}=data;
  const head=el('div','daily-head');
  const activeDays=list.filter(d=>d.tokens>0).length;
  const caption=el('span','',local?text(`活跃 ${activeDays} 天`,`Active ${activeDays}d`):text('账号每日用量','Daily account usage'));
  const ranges=el('div','daily-ranges');
  ranges.setAttribute('role','group');ranges.setAttribute('aria-label',text('用量时间范围','Usage time range'));
  for (const range of local?[7,30,90,182]:[7,30]) {
    const label=range===182 ? text('26 周','26W') : range+text(' 天','D');
    const b=button(label,()=>{usageRange=range;selectedDay=null;drawStudio();},'daily-range');
    b.setAttribute('aria-pressed',String(count===range));ranges.append(b);
  }
  head.append(caption,ranges);
  main.append(head);
  if (!list.some(day=>day.rows.length)) {
    main.append(el('div','daily-empty',!prefs.localStats?text('本地统计已关闭','Local statistics off'):text('这段时间暂无用量记录','No usage records for this period')));
    return;
  }
  const chart=el('div','daily');
  const max=Math.max(1,...list.map(d=>d.tokens));
  const rows=count===7?1:count===30?3:7;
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
  describe(focus);
  for (const day of list) {
    const summary=day.rows.slice().sort((a,b)=>b.tokens-a.tokens).map(r=>`${r.model||text('未知模型','Unknown model')} · ${tokens(r.tokens)}`);
    const title=[day.date,day.rows.length?`${day.tokens.toLocaleString(prefs.language)} Token`:text('无记录','No record'),...(local?summary:[])].join('\n');
    const cell=button(title,()=>{
      selectedDay=focus===day ? null : day.date;
      drawStudio();
      studio.querySelector(`[data-day="${day.date}"]`)?.focus({preventScroll:true});
    },'daily-cell');
    cell.textContent=count===7 ? day.date.slice(5).replace('-','/') : '';
    cell.dataset.day=day.date;
    cell.dataset.level=day.tokens>0?Math.ceil(4*Math.sqrt(day.tokens/max)):0;
    cell.setAttribute('aria-pressed',String(day===focus));
    cell.disabled=!day.rows.length;
    cell.onmouseenter=cell.onfocus=()=>describe(day);
    cell.onmouseleave=cell.onblur=()=>describe(focus);
    chart.append(cell);
  }
  main.append(chart,axis);
}
function modelBreakdown(data,limit=Infinity) {
  const list=el('div','model-share');
  const title=el('div','pair');
  title.append(el('strong','',text('模型用量','By model')));
  if (data.focus) title.append(button(data.focus.date.slice(5)+' ×',()=>{selectedDay=null;drawStudio();},'clear-day'));
  else title.append(el('small','',text(`近 ${data.count} 天`,`${data.count} days`)));
  list.append(title);
  for (const [model,n] of data.models.slice(0,limit)) {
    const row=el('div','share-row');
    const part=data.totals.total ? n/data.totals.total:0;
    const bar=el('progress');bar.max=1;bar.value=part;bar.setAttribute('aria-label',model);
    row.append(el('span','',model),el('b','',tokens(n)),el('small','',Math.round(part*100)+'%'),bar);
    row.title=`${model} · ${n.toLocaleString(prefs.language)} Token`;
    list.append(row);
  }
  return list;
}
function overview(view) {
  const intro=el('div','studio-intro');
  intro.append(el('strong','',modelName()));
  if (usage?.plan) intro.append(el('span','studio-plan',usage.plan));
  if (usage?.effort) intro.append(el('span','studio-effort',text('推理 · ','Reasoning · ')+effortLabel(usage.effort)));
  const overview=el('div','studio-overview');
  const main=el('div','studio-overview-main'), aside=el('aside','studio-overview-aside');
  const grid=el('div','metrics');
  const data=dailyUsage();
  const totals=data.local?data.totals:stats?.totals;
  if (totals) {
    grid.append(metric(data.focus?text('当日 Token','Day tokens'):text('总计 Token','Total tokens'),totals.total),metric(text('输入','Input'),totals.input),
      metric(text('输出','Output'),totals.output),metric(text('缓存命中','Cache hit'),hitRate(totals)));
  } else {
    grid.append(metric(text('账号 Token','Account tokens'),usage?.lifetime),metric(text('模型','Models'),usage?.models?.length),
      metric(text('配额池','Quota pools'),usage?.limits?.length||null),metric(data.focus?text('当日 Token','Day tokens'):text('区间 Token','Period tokens'),data.totals.total));
  }
  main.append(grid);
  if (totals) intro.append(el('span','scope',text(`本机 · ${stats.count} 个会话`,`Local · ${stats.count} chats`)));
  activityChart(main,data);
  const quotaHead=el('div','quota-preview-head');
  quotaHead.append(el('span','',text('模型配额','Model quotas')));
  quotaHead.append(button(text('查看全部','View all'),()=>{studioTab='quota';drawStudio();},'quota-more'));
  if (data.models.length) aside.append(modelBreakdown(data,2));
  aside.append(quotaHead);
  const pool=primaryPool();
  const row=pool && quotaGroup(pool,true);
  if (row) {
    row.title=row.textContent;
    aside.append(row);
  } else {
    const note=quotaWidget(true).querySelector('.ctrl-desc');
    aside.append(el('span','ctrl-desc',note?.textContent||text('暂无可用配额','No quota data available')));
  }
  overview.append(main,aside);
  view.append(intro,overview);
}
function showModels(view) {
  const data=dailyUsage();
  if (data.models.length) view.append(modelBreakdown(data));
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
function primaryPool() {
  return usage?.limits?.find(l=>l.name===usage.model) || usage?.limits?.find(l=>/^codex$/i.test(l.name)) || usage?.limits?.[0];
}
function drawMeter() {
  const fill=contextFill();
  const pct=fill==null?'--':Math.round(100*fill)+'%';
  const cache=hitRate(average?stats?.total:stats?.last);
  const label=text('上下文 ','Context ')+pct;
  const hit=text('缓存 ','Cache ')+cache;
  const pool=primaryPool();
  const windows=[pool?.primary,pool?.secondary].filter(w=>validCount(w?.used));
  const limits=meter.querySelector('.meter-limits');
  limits.replaceChildren();
  const remaining=[];
  for (const [i,w] of windows.entries()) {
    const amount=Math.max(0,100-w.used)+'%';
    const period=w.minutes%1440===0 && w.minutes ? `${w.minutes/1440}d` : w.minutes%60===0 && w.minutes ? `${w.minutes/60}h` : w.minutes ? `${w.minutes}m` : text('余','Left');
    const cell=el('span','',period+' ');
    cell.append(el('b','',amount));limits.append(cell);
    remaining.push(`${quotaDuration(w.minutes,i)} ${text('剩余','left')} ${amount}`);
  }
  if (!remaining.length) limits.append(el('span','',text('额度 --','Quota --')));
  meter.querySelector('.meter-cache').replaceChildren(text('缓存 ','Cache '),el('b','',cache));
  const size=fill==null ? '' : `${tokens(stats.last.total)} / ${tokens(stats.window)}`;
  const detail=meter.querySelector('.meter-size');
  detail.textContent=outputRate || size;
  detail.classList.toggle('rate',!!outputRate);
  meter.title=[label,size,hit,outputRate,...(remaining.length?[pool.name,...remaining]:[text('配额不可用','Quota unavailable')])].filter(Boolean).join(' · ');
  meter.setAttribute('aria-label',meter.title);
  meter.style.setProperty('--meter-fill',`${fill==null?0:Math.round(100*fill)}%`);
  const context=el('b');context.append(el('span','',text('上下文 ','Context ')),pct);
  meter.querySelector('.meter-copy').replaceChildren(context,el('small','',hit));
  meter.dataset.known=String(fill!=null);
  meter.dataset.pace=fill>=.9?'low':fill>=.75?'tight':'ok';
}
function drawTelemetry() {
  const head=el('div','pair');
  const title=text('上下文用量','Context usage');
  telemetry.setAttribute('aria-label',title);
  head.append(el('strong','',title),button(text('关闭','Close'),closeTelemetry,'close','close'));
  const details=el('div','reading');
  const fill=contextFill();
  const showVial=fill!=null && stats.window>0 && pane.w>=305;
  const signature=showVial ? [stats.window,dark,still,app.dataset.agCsAccent].join(':') : null;
  if (contextVial && contextVial.signature!==signature) { releaseVials(); contextVial=null; }
  if (stats?.last || stats?.total) {
    const line=el('div','pair');
    line.append(el('span','',`${tokens(stats.last?.total)} / ${tokens(stats.window)} Token`),
      button(average?text('会话平均','Average'):text('最近一次','Latest'),()=>{average=!average;drawStudio();},'sample'));
    const record=average?stats.total:stats.last;
    const grid=el('div','metrics');
    grid.append(metric(text('缓存命中','Cache hit'),hitRate(record)),metric(text('缓存读取','Cached input'),record?.cached),
      metric(text('输入','Input'),record?.input),metric(text('输出','Output'),record?.output));
    const breakdown=el('div','breakdown');
    if (showVial) {
      const canvas=contextVial?.canvas || el('canvas','context-vial');
      canvas.title=`${title} · ${Math.round(fill*100)}%`;
      canvas.setAttribute('aria-label',canvas.title);
      breakdown.append(canvas);
      if (!contextVial) contextVial={canvas,signature};
    }
    breakdown.append(grid);
    details.append(line,breakdown);
    if (outputRate) {
      const speed=el('div','pair output-rate');
      speed.append(el('span','',text('估算输出速度','Estimated output rate')),el('b','',outputRate));
      details.append(speed);
    }
    if (hitRate(stats.last)!=='--' && hitRate(stats.total)!=='--') {
      const compare=el('div','cache-compare');
      for (const [label,item] of [[text('最近一次','Latest'),stats.last],[text('会话平均','Session'),stats.total]]) {
        const row=el('div','cache-bar');
        const bar=el('progress');bar.max=item.input;bar.value=item.cached;
        bar.setAttribute('aria-label',label);
        row.title=`${item.cached.toLocaleString(prefs.language)} / ${item.input.toLocaleString(prefs.language)}`;
        row.append(el('span','',label),bar,el('b','',hitRate(item)));
        compare.append(row);
      }
      details.append(compare);
    }
  } else details.append(el('span','scope',!prefs.localStats ? text('本地统计已关闭','Local statistics off') : text('暂无可核对的会话用量','No matching usage record')));
  const quota=quotaWidget(true);
  const refresh=button(text('刷新配额','Refresh usage'),()=>readUsage(true));
  refresh.disabled=usage?.status==='loading' || !bridge || !!pendingModel;
  quota.querySelector('.pair').append(refresh);
  telemetry.replaceChildren(head,details,quota);
  if (contextVial) {
    if (!contextVial.engine) contextVial.engine=fillVial(contextVial.canvas,fill,stats.window);
    else if (contextVial.fill!==fill) {
      contextVial.engine.setLevel(fill);
      if (still) contextVial.engine.step(.016);
    }
    contextVial.fill=fill;
  }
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
  if (data.type!=='stats' || data.revision!==revision || !statsEnabled) return;
  stats=data.stats;
  sampleOutput(stats?.total?.output);
  drawStudio();
});
const studioRefresh=setInterval(()=>{
  if (active && (!studio.hidden || !meter.hidden)) readUsage();
},30000);
addEventListener('pagehide',()=>{clearInterval(studioRefresh);clearTimeout(rateExpiry);});
