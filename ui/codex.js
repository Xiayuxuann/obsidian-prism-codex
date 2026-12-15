// Codex Desktop settings, model catalog and quota windows. GPL-3.0-only, 2026-12-15.
'use strict';
let usage, pendingModel, lastRequest=0, vials=[], vialFrame, pendingTheme=false;
function releaseVials() {
  cancelAnimationFrame(vialFrame);
  for (const vial of vials) vial.dispose();
  vials=[];
}
function fillVial(canvas, used) {
  if (!canvas.isConnected || !open) return;
  const vial=window.__agVialCore.mountPhysicalWaterVial(canvas,{
    isDark:dark,reduceMotion:still,fill:used/100,maxTokens:100,streaming:false
  });
  vials.push(vial);
  const wake=()=>{
    cancelAnimationFrame(vialFrame);
    let previous=performance.now();
    const tick=now=>{
      for (const v of vials) v.step((now-previous)/1000);
      previous=now;
      if (!still && active && open && vials.some(v=>!v.isSettled())) vialFrame=requestAnimationFrame(tick);
    };
    vialFrame=requestAnimationFrame(tick);
  };
  canvas.onpointerenter=()=>{if(!still){vial.agitate();wake();}};
  wake();
}
function quotaDuration(minutes, index) {
  if (!minutes) return index ? text('次级窗口','Secondary') : text('主要窗口','Primary');
  if (minutes===10080) return text('每周','Weekly');
  if (minutes%1440===0) return `${minutes/1440} ${text('天','days')}`;
  if (minutes%60===0) return `${minutes/60} ${text('小时','hours')}`;
  return `${minutes} ${text('分钟','min')}`;
}
function quotaPace(limit) {
  const windows=[limit.primary,limit.secondary].filter(w=>Number.isFinite(w?.used));
  if (!windows.length) return ['idle',text('暂无','Idle')];
  const remaining=Math.min(...windows.map(w=>100-Math.max(0,Math.min(100,w.used))));
  return remaining<=15 ? ['low',text('偏低','Low')] : remaining<=35 ? ['tight',text('注意','Tight')] : ['ok',text('正常','Healthy')];
}
function quotaGroup(limit,compact=false) {
  const row=el('div','quota-group');
  const windows=[limit.primary,limit.secondary];
  const first=windows.find(w=>Number.isFinite(w?.used));
  if (!first) return null;
  const details=el('div','quota-details');
  const head=el('div','pair quota-head');
  const pace=quotaPace(limit), badge=el('span','quota-pace',pace[1]);
  badge.dataset.pace=pace[0];
  head.append(el('strong','',limit.name),badge);
  details.append(head);
  const canvas=el('canvas','usage-vial');
  canvas.title=`${quotaDuration(first.minutes,windows.indexOf(first))} · ${text('已用','Used')} ${first.used}%`;
  canvas.setAttribute('aria-label',canvas.title);
  if (!compact) requestAnimationFrame(()=>fillVial(canvas,Math.min(100,Math.max(0,first.used))));
  windows.forEach((w,i)=>{
    if (!Number.isFinite(w?.used)) return;
    const amount=Math.min(100,Math.max(0,100-w.used));
    const line=el('div','pair');
    line.append(el('span','',quotaDuration(w.minutes,i)),el('b','',`${text('剩余','Left')} ${amount}%`));
    const bar=el('progress');bar.max=100;bar.value=amount;bar.dataset.pace=amount<=15?'low':amount<=35?'tight':'ok';
    bar.setAttribute('aria-label',`${limit.name} · ${line.textContent}`);
    const item=el('div','quota-window');item.append(line,bar);
    if (w.reset) {
      const reset=new Date(w.reset*1000);
      if (Number.isFinite(reset.getTime())) item.append(el('small','',text('重置 ','Resets ')+reset.toLocaleString(prefs.language,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})));
    }
    details.append(item);
  });
  if (!compact) row.append(canvas);
  row.append(details);
  return row;
}
function readUsage(force=false) {
  if (!bridge || pendingModel || usage?.status==='loading' || (!force && Date.now()-lastRequest<120000)) return;
  usage={...usage,status:'loading'};
  lastRequest=Date.now();
  send('usage');
  if (force && open) renderBody();
  drawStudio();
}
function quotaWidget(compact=false) {
  const group=el('div','account-block');
  const status=usage?.status;
  const line=el('div','pair');
  const refresh=button(text('刷新配额','Refresh usage'),()=>readUsage(true));
  refresh.disabled=status==='loading' || !bridge || !!pendingModel;
  line.append(el('strong','',usage?.plan || 'Codex'));
  if (usage?.credits?.unlimited || usage?.credits?.balance!=null) line.append(el('span','balance',usage.credits.unlimited ? text('不限额度','Unlimited') : `${text('余额','Credits')} ${usage.credits.balance}`));
  if (!compact) line.append(refresh);
  group.append(line);
  for (const limit of usage?.limits||[]) {
    const row=quotaGroup(limit,compact);
    if (row) group.append(row);
  }
  if (!usage?.limits?.length) group.append(el('span','ctrl-desc',status==='loading' ? text('正在读取配额…','Reading limits…') : status==='signIn' ?
    text('Codex 要求使用 ChatGPT 登录后才能读取配额。','Codex requires ChatGPT sign-in to read rate limits.') : text('当前连接未提供配额。','No limits available for this connection.')));
  return group;
}
function modelWidget() {
  const form=el('div','account-block');
  const models=usage.models;
  const selector=el('select'), level=el('select');
  selector.setAttribute('aria-label',text('默认模型','Default model'));
  level.setAttribute('aria-label',text('推理强度','Reasoning effort'));
  for (const model of models) selector.add(new Option(model.label,model.name));
  selector.value=(models.find(m=>m.name===usage.model) || models.find(m=>m.preferred) || models[0]).name;
  const save=button(text('保存为默认值','Save defaults'),()=>{
    pendingModel=[selector.value,level.value];
    selector.disabled=level.disabled=save.disabled=true;
    send('model:'+JSON.stringify(pendingModel));
  });
  selector.onchange=()=>{
    const selected=models[selector.selectedIndex];
    level.replaceChildren();
    for (const value of selected.levels) level.add(new Option(value,value));
    const current=usage.model===selected.name ? usage.effort : null;
    level.value=selected.levels.includes(current) ? current : selected.normal;
    if (level.selectedIndex===-1 && level.length) level.selectedIndex=0;
    save.disabled=!level.value || !!pendingModel;
  };
  selector.onchange();
  form.append(el('span','ctrl-label',selector.getAttribute('aria-label')),selector,el('span','ctrl-label',level.getAttribute('aria-label')),level,save);
  return form;
}
function codexControls() {
  if (tab==='ai' && !modified && !prefs.hideAI) readUsage();
  section('ai',text('模型与配额','Models & limits'),[
    ['quota','',()=>quotaWidget(),'用量 每周 小时 usage quota'],
    ...(usage?.models?.length ? [['model','',modelWidget,'模型 推理强度 reasoning effort']] : [])
  ]);
  const pages=[['general','常规','General'],['appearance','外观','Appearance'],['notifications','通知','Notifications'],['personalization','个性化','Personalization'],['keys','键盘快捷键','Keyboard shortcuts']];
  section('system',text('Codex 全局设置','Codex settings'),[
    commands('settings',pages.map(([id,zh,en])=>[zh,en,()=>{
      if (!bridge) {toast(text('仅桌面版可用','Desktop only'));return;}
      toggle(false);send('settings:'+id);
    }]))
  ]);
}
function applyTheme(value) {
  if (!bridge) { change('theme',value);return; }
  if (pendingTheme) return;
  pendingTheme=true;
  toast(text('正在应用到 Codex…','Applying to Codex…'));
  send('theme:'+value);
}
bridge?.addEventListener('message',({data})=>{
  if (data.type==='usage') {
    usage=data;
    drawStudio();
    if (open && (tab==='ai'||query)) renderBody();
  } else if (data.type==='saved') {
    if (data.status==='ok' && pendingModel) [usage.model,usage.effort]=pendingModel;
    pendingModel=null;
    drawStudio();
    if (open) renderBody();
    toast(data.status==='ok'?text('已保存 Codex 默认值','Codex defaults saved'):data.status==='okOverridden'?text('已保存，存在优先级更高的配置','Saved, overridden by higher-priority settings'):text('保存失败','Could not save defaults'));
  } else if (data.type==='settings') {
    pendingTheme=false;
    if (data.theme && data.status!=='error') {
      change('theme',data.theme);
      toast(data.status==='ok'?text('已应用到 Codex','Applied to Codex'):text('已切换深浅模式，配色需在外观页确认','Mode applied. Check colors in Appearance.'));
    } else if (data.status==='error') {
      toggle(true);
      toast(text('无法操作 Codex 设置，请检查当前窗口和快捷键。','Codex settings unavailable. Check window focus and shortcuts.'));
    }
  }
});
addEventListener('pagehide',releaseVials);
