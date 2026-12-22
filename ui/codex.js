// Codex settings adapter modified 2026-12-22 by Xiayuxuann. GPL-3.0-only.
'use strict';
let usage, pendingModel, lastRequest=0, vials=[], vialFrame, vialTime, pendingTheme=false;
let themeTimer, writingTheme, queuedTheme, savedTheme=prefs.theme;
const languages={'zh-CN':'简体中文',en:'English'};
let languageResult, languageTimeout;
let languageCheckedAt=0;
let effortModule, effortSlider;
function loadEffortSlider() {
  if (embedded) return Promise.resolve(window.AntigravityCodexEffortSlider);
  if (!effortModule) effortModule=new Promise((resolve,reject)=>{
    // Mount only the control. The upstream menu observers target another host.
    window.__agCodexEffortSliderDisableAutoBoot=true;
    const script=el('script');
    script.onload=()=>resolve(window.AntigravityCodexEffortSlider);
    script.onerror=()=>reject(new Error('Effort slider unavailable'));
    script.src='../upstream/vendor/effort-slider/upstream-client.js';
    document.head.append(script);
  });
  return effortModule;
}
function releaseEffort() {
  effortSlider?.unmount();
  effortSlider=null;
}
const efforts={none:['关闭','None'],minimal:['最低','Minimal'],low:['低','Low'],medium:['中','Medium'],high:['高','High'],xhigh:['超高','Extra high'],max:['最高','Max']};
function effortLabel(value) {
  return Object.hasOwn(efforts,value) ? text(...efforts[value]) : value;
}
function releaseVials() {
  cancelAnimationFrame(vialFrame);
  vialFrame=null;
  for (const vial of vials) vial.dispose();
  vials=[];
}
function wakeVials() {
  if (vialFrame || !active || still) return;
  vialTime=performance.now();
  vialFrame=requestAnimationFrame(function tick(now){
    vialFrame=null;
    if (!active || still) return;
    for (const v of vials) v.step((now-vialTime)/1000);
    vialTime=now;
    if (vials.some(v=>!v.isSettled())) vialFrame=requestAnimationFrame(tick);
  });
}
function fillVial(canvas, fill, maxTokens) {
  if (!canvas.isConnected || (!open && telemetry.hidden)) return;
  // Choose the rig's Canvas2D path before mount so opening a small vial needs no GPU program.
  canvas.getContext('2d');
  const vial=window.__agVialCore.mountPhysicalWaterVial(canvas,{
    isDark:dark,reduceMotion:still,fill,maxTokens,streaming:false,onWake:wakeVials,
    getState:()=>({isDark:dark,fill,maxTokens,accentTone:app.dataset.agCsAccent,palette:app.dataset.agCsPalette,lightPreset:dock.dataset.lightPaper})
  });
  vials.push(vial);
  canvas.onpointerenter=()=>{if(!still) vial.agitate();};
  wakeVials();
  return vial;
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
  if (!compact) requestAnimationFrame(()=>fillVial(canvas,Math.min(100,Math.max(0,first.used))/100,100));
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
  // An automatic refresh launches a short-lived app-server, even when quotas require sign-in.
  const cooldown=usage?.status==='signIn' ? 600000 : usage?.status==='busy' ? 5000 : 120000;
  if (!bridge || pendingModel || usage?.status==='loading' || (!force && Date.now()-lastRequest<cooldown)) return;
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
  const slider=el('div','effort-track');
  selector.setAttribute('aria-label',text('默认模型','Default model'));
  level.setAttribute('aria-label',text('推理强度','Reasoning effort'));
  for (const model of models) selector.add(new Option(model.label,model.name));
  selector.value=(models.find(m=>m.name===usage.model) || models.find(m=>m.preferred) || models[0]).name;
  const save=button(text('保存为默认值','Save defaults'),()=>{
    pendingModel=[selector.value,level.value];
    selector.disabled=level.disabled=save.disabled=true;
    effortSlider?.refresh();
    send('model:'+JSON.stringify(pendingModel));
  });
  const seat={
    get levels(){return models[selector.selectedIndex].levels;},
    get currentEffort(){return level.value;},
    get locked(){return !!pendingModel;},
    formatEffortLabel:effortLabel,
    selectEffort(value){if (!pendingModel) level.value=value;}
  };
  level.onchange=()=>effortSlider?.refresh();
  selector.onchange=()=>{
    const selected=models[selector.selectedIndex];
    level.replaceChildren();
    for (const value of selected.levels) level.add(new Option(effortLabel(value),value));
    const current=usage.model===selected.name ? usage.effort : null;
    level.value=selected.levels.includes(current) ? current : selected.normal;
    if (level.selectedIndex===-1 && level.length) level.selectedIndex=0;
    selector.disabled=!!pendingModel;
    level.disabled=save.disabled=!level.value || !!pendingModel;
    slider.hidden=level.length<2;
    effortSlider?.refresh();
  };
  selector.onchange();
  const line=el('div','pair effort-row');
  line.append(el('span','ctrl-label',level.getAttribute('aria-label')),level);
  form.append(el('span','ctrl-label',selector.getAttribute('aria-label')),selector,line,slider,save);
  loadEffortSlider().then(api=>{
    if (!open || !slider.isConnected) return;
    effortSlider=api.mountCodexEffortSlider({container:slider,seat});
    const css=document.getElementById('ag-codex-effort-slider-styles');
    if (css && !shadow.getElementById(css.id)) shadow.prepend(css.cloneNode(true));
  }).catch(()=>{slider.hidden=true;});
  return form;
}
function checkLanguage(force=false) {
  if (macOS) return;
  if (!bridge || languageResult?.status==='pending' || (!force && Date.now()-languageCheckedAt<5000)) return;
  languageCheckedAt=Date.now();
  send(force?'refreshLanguage':'checkLanguage');
}
function languageWidget() {
  const group=el('div','account-block');
  const row=el('div','row-actions');
  const {status,language,visible}=languageResult||{};
  for (const [id,label] of Object.entries(languages)) {
    const b=button(label,()=>{
      if (pendingTheme || languageResult?.status==='pending') return;
      languageResult={language:id,status:'pending'};
      update('language',id);
      go('system');
      languageTimeout=setTimeout(()=>finishLanguage(id,'error'),12000);
      send('language:'+id);
    });
    b.disabled=status==='pending' || !bridge;
    row.append(b);
  }
  group.append(el('span','ctrl-label',text('Codex 与 Prism 语言','Codex and Prism language')),row);
  const name=languages[language];
  const messages={
    pending:text('正在检查 Codex 界面…','Checking the Codex interface…'),
    ok:text(`Codex 界面已显示${name}。`,`Codex is displaying ${name}.`),
    selected:text(`Codex 已选${name}，界面仍未切换${visible?'，当前显示 '+languages[visible]:''}。桌面端尚未应用翻译。`,`Codex selected ${name} but the interface has not switched${visible?'; still showing '+languages[visible]:''}.`),
    saved:text(`Codex 已保存${name}，未能确认桌面显示语言。`,`Codex saved ${name}. Could not verify the desktop language.`),
    visible:text(`Codex 当前显示 ${languages[visible]}。`,`Codex is displaying ${languages[visible]}.`),
    unknown:text('未能识别桌面语言。','Could not detect the desktop language.'),
    error:text('未能确认 Codex 语言，请在 Codex 的常规设置中检查应用语言。','Could not verify Codex. Check App language in Codex General settings.')
  };
  if (status || !bridge) {
    const note=el('span','ctrl-desc',bridge?messages[status]:text('仅桌面版可用','Desktop only'));
    note.setAttribute('role','status');group.append(note);
  }
  if (bridge && ['selected','saved','unknown','error'].includes(status)) {
    const actions=el('div','row-actions');
    actions.append(button(text('重新检查','Check again'),()=>checkLanguage(true)),
      button(text('打开 Codex 常规设置','Open Codex General'),()=>{toggle(false);send('settings:general');}));
    group.append(actions);
  }
  return group;
}
function finishLanguage(language,status) {
  if (languageResult?.status!=='pending' || languageResult.language!==language) return;
  clearTimeout(languageTimeout);
  languageCheckedAt=0;
  languageResult={language,status:['ok','selected'].includes(status)?status:'error'};
  if (open) renderDock();
}
function codexControls() {
  if (tab==='ai' && !modified && !prefs.hideAI) readUsage();
  if (!prefs.hideAI) section('ai',text('模型与配额','Models & limits'),[
    ['quota','',()=>quotaWidget(),'用量 每周 小时 usage quota'],
    ...(usage?.models?.length ? [['model','',modelWidget,'模型 推理强度 reasoning effort']] : [])
  ]);
  const pages=[['general','常规','General'],['appearance','外观','Appearance'],['notifications','通知','Notifications'],['personalization','个性化','Personalization'],['keys','键盘快捷键','Keyboard shortcuts']];
  section('system',text('语言','Language'),[
    ...macOS ? [] : [['appLanguage','',languageWidget,'中文 简体 English language 语言']],
    pick('language','仅 Prism 界面','Prism only',languages)
  ]);
  if (!macOS) section('system',text('Codex 全局设置','Codex settings'),[
    commands('settings',pages.map(([id,zh,en])=>[zh,en,()=>{
      if (!bridge) {toast(text('仅桌面版可用','Desktop only'));return;}
      toggle(false);send('settings:'+id);
    }]))
  ]);
}
function flushTheme() {
  if (!queuedTheme || writingTheme) return;
  writingTheme=queuedTheme;
  queuedTheme=null;
  send('theme:'+writingTheme);
}
function applyTheme(value) {
  if (pendingTheme || languageResult?.status==='pending') return;
  if (prefs.theme===value && (writingTheme || queuedTheme)) return;
  if (prefs.theme!==value) {
    update('theme',value);
    syncThemeControls();
  }
  if (!bridge || macOS) return;
  queuedTheme=value;
  clearTimeout(themeTimer);
  themeTimer=setTimeout(flushTheme,110);
}
function syncAppearance() {
  if (pendingTheme || writingTheme || queuedTheme || languageResult?.status==='pending') return;
  pendingTheme=true;
  send('syncAppearance:'+prefs.theme);
}
bridge?.addEventListener('message',({data})=>{
  if (data.type==='languageState') {
    if (languageResult?.status==='pending') return;
    const language=languages[data.saved] ? data.saved:null;
    const visible=languages[data.visible] ? data.visible:null;
    const status=language ? (!visible?'saved':visible===language?'ok':'selected') : (visible?'visible':'unknown');
    languageResult={language,visible,status};
    if (open) main.querySelector('[data-pref=appLanguage]')?.replaceChildren(languageWidget());
  } else if (data.type==='usage') {
    usage=data;
    drawStudio();
    if (open && (tab==='ai'||query)) renderBody();
  } else if (data.type==='saved') {
    if (data.status==='ok' && pendingModel) [usage.model,usage.effort]=pendingModel;
    pendingModel=null;
    drawStudio();
    if (open) renderBody();
    toast(data.status==='ok'?text('已保存 Codex 默认值','Codex defaults saved'):data.status==='okOverridden'?text('已保存，存在优先级更高的配置','Saved, overridden by higher-priority settings'):text('保存失败','Could not save defaults'));
  } else if (data.type==='themeSaved') {
    if (data.theme!==writingTheme) return;
    writingTheme=null;
    if (data.status==='ok') savedTheme=data.theme;
    if (queuedTheme) {flushTheme();return;}
    if (embedded) {
      if (data.status!=='ok') toast(text('当前窗口已应用，Codex 默认主题未同步。','Applied here. Codex default was not updated.'));
    } else if (data.status==='ok') {
      toast(text('已保存。Codex 未刷新时可重启应用。','Saved. Reopen Codex if its colors are unchanged.'));
    } else {
      update('theme',savedTheme);
      syncThemeControls();
      toast(text('未能保存 Codex 主题，已还原。','Unable to save Codex theme. Reverted.'));
    }
  } else if (data.type==='settings') {
    if (data.language) { finishLanguage(data.language,data.status);return; }
    if (data.theme) pendingTheme=false;
    if (data.theme && data.status!=='error') {
      savedTheme=data.theme;
      toast(data.status==='ok'?text('已应用到 Codex','Applied to Codex'):text('已切换深浅模式，配色需在外观页确认','Mode applied. Check colors in Appearance.'));
    } else if (data.status==='error') {
      toggle(true);
      toast(text('无法操作 Codex 设置，请检查当前窗口和快捷键。','Codex settings unavailable. Check window focus and shortcuts.'));
    }
  }
});
addEventListener('pagehide',()=>{clearTimeout(themeTimer);clearTimeout(languageTimeout);releaseVials();releaseEffort();});
