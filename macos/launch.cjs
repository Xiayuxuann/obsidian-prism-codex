// Mac embedded launcher, 2026-12-31 by Xiayuxuann. GPL-3.0-only.
'use strict';
const fs=require('node:fs');
const {join,basename}=require('node:path');
const {homedir}=require('node:os');
const {spawn,spawnSync,execFileSync}=require('node:child_process');
const {Pipe,mount}=require('./pipe.cjs');
const {account,modelEdits}=require('./account.cjs');
const {Usage}=require('./usage.cjs');
const identifier='com.openai.codex';
// Match the identity used by OpenAI's codex-rs/cli/src/desktop_app/mac.rs.
const requirement=`identifier "${identifier}" and anchor apple generic and certificate leaf[subject.OU] = "2DC432GLL2"`;
function inspect(app) {
  const field=key=>execFileSync('/usr/bin/plutil',['-extract',key,'raw','-o','-',join(app,'Contents/Info.plist')],
    {encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
  const info={CFBundleIdentifier:field('CFBundleIdentifier'),CFBundleExecutable:field('CFBundleExecutable')};
  try {info.CFBundleIconFile=field('CFBundleIconFile');} catch { /* Optional. */ }
  return info;
}
function verify(app) {
  return spawnSync('/usr/bin/codesign',['--verify','--deep','--strict','-R='+requirement,app],{stdio:'ignore'}).status===0;
}
function discover(dirs=['/Applications',join(homedir(),'Applications')],info=inspect,valid=verify) {
  for (const dir of dirs) for (const name of ['Codex.app','ChatGPT.app']) {
    const app=join(dir,name);
    if (!fs.existsSync(app)) continue;
    try {
      const {CFBundleIdentifier:id,CFBundleExecutable:exe,CFBundleIconFile:file}=info(app);
      if (id!==identifier || !exe || basename(exe)!==exe || exe==='.' || exe==='..' || !valid(app)) continue;
      const resources=join(app,'Contents/Resources');
      const icon=file && basename(file)===file ? join(resources,file.endsWith('.icns')?file:file+'.icns'):null;
      return {app,exe:join(app,'Contents/MacOS',exe),cli:join(resources,'codex'),icon:icon && fs.existsSync(icon)?icon:null};
    } catch { /* Skip incomplete app bundles. */ }
  }
  return null;
}
function dialog(message,confirm=false) {
  const buttons=confirm?'buttons {"Cancel", "Allow"} default button "Cancel" cancel button "Cancel"':'buttons {"OK"} default button "OK"';
  const result=spawnSync('/usr/bin/osascript',['-e',`on run argv
    display dialog (item 1 of argv) with title "ChatGPT(Prism)" ${buttons}
    return button returned of result
  end run`,message],{encoding:'utf8'});
  return result.status===0 && result.stdout.trim()==='Allow';
}
function consent() {
  const path=join(__dirname,'..','.allow-embedded-v1');
  try { if (fs.readFileSync(path,'utf8')==='allowed') return true; } catch {}
  if (!dialog('Allow Prism to launch Codex with a private debugging pipe? Prism can change the UI, request quotas and read local token statistics (switch off under AI). No network debugging port. Trust this code before continuing. Closing the helper can close Codex.\n\n允许 Prism 通过私有调试管道启动 Codex？Prism 可修改界面、查询配额并读取本地用量统计（可在 AI 中关闭）。不开放网络调试端口。仅在信任代码时继续。强制结束助手可能同时退出 Codex。',true)) return false;
  fs.writeFileSync(path,'allowed',{flag:'wx',mode:0o600});
  return true;
}
function running() {
  const script=`ObjC.import('AppKit'); $.NSRunningApplication.runningApplicationsWithBundleIdentifier('${identifier}').count > 0`;
  return execFileSync('/usr/bin/osascript',['-l','JavaScript','-e',script],{encoding:'utf8'}).trim()==='true';
}
async function serve(renderer,cli) {
  const stop=new AbortController();
  let view,local,usage,statsMode='off',active=false,reading=false,busy=false,timer,last;
  let generating=false,followUps=0;
  const send=data=>{if (!stop.signal.aborted) renderer.send(data).catch(()=>stop.abort());};
  const allowed=()=>active && view?.visible && (statsMode==='on' || statsMode===(view.home?'home':'thread'));
  function refresh(ms=0) {
    clearTimeout(timer);
    if (!reading && allowed() && !stop.signal.aborted) timer=setTimeout(stats,ms);
  }
  function wakeThread(running) {
    generating=running;
    followUps=3;
    refresh();
  }
  function statsDelay() {
    if (view.home) return 30000;
    if (generating) return 1800;
    if (!followUps) return 12000;
    followUps--;
    return 1800;
  }
  async function stats() {
    if (!allowed()) return;
    reading=true;
    const current=view;
    local??=new Usage(process.env.CODEX_HOME || join(homedir(),'.codex'));
    const result=await local.read(current,()=>allowed() && current===view && !stop.signal.aborted).catch(()=>null);
    reading=false;
    if (current===view && allowed() && result!==last?.result) {
      const key=JSON.stringify(result);
      if (key!==last?.key) send({type:'stats',revision:current.revision,stats:result});
      last={key,result};
    }
    refresh(current!==view?0:statsDelay());
  }
  async function request(msg) {
    const save=msg!=='usage', type=save?'saved':'usage';
    if (busy || !active) return send({type,status:'busy'});
    busy=true;
    try {
      const edits=save?modelEdits(usage,JSON.parse(msg.slice(6))):null;
      if (save && !edits) throw Error('Invalid model');
      const result=await account(cli,edits,stop.signal);
      if (!save) usage=result;
      send(result);
    } catch {send({type,status:'unavailable'});} finally {busy=false;}
  }
  try {
    while (!stop.signal.aborted) {
      const msg=await renderer.next();
      if (typeof msg!=='string' || msg.length>4096 || msg==='stop') break;
      if (msg==='activity:on' || msg==='activity:off') {
        active=msg==='activity:on';
        // A read belongs to one uninterrupted view, even if focus returns before it resolves.
        if (!active && reading && view) view={...view};
        refresh();
      } else if (/^stats:(on|off|home|thread)$/.test(msg)) {
        statsMode=msg.slice(6);view=null;last=undefined;
        if (statsMode==='off' || statsMode==='thread') local=null;
        refresh();
      } else if (msg.startsWith('view:')) {
        const next=JSON.parse(msg.slice(5));
        if (!Number.isSafeInteger(next?.revision) || next.revision<=(view?.revision||0)) continue;
        view=next;last=undefined;wakeThread(next.running===true);
      } else if (msg==='run:on' || msg==='run:off') {
        if (view?.visible && !view.home) wakeThread(msg==='run:on');
      } else if (msg==='usage' || msg.startsWith('model:')) {refresh();void request(msg);}
      else if (msg==='github' && active) spawn('/usr/bin/open',['https://github.com/Xiayuxuann/obsidian-prism-codex'],{stdio:'ignore'}).on('error',()=>{});
    }
  } finally {stop.abort();clearTimeout(timer);await renderer.dispose();}
}
async function launch() {
  if (process.platform!=='darwin') throw Error('Requires macOS');
  const host=discover();
  if (!host) return dialog('No verified Codex desktop app found. 请先安装官方 Codex 桌面版。');
  if (running()) return dialog('Quit Codex completely (Command+Q), then reopen ChatGPT(Prism). 请先完全退出 Codex 再启动。');
  if (!consent()) return;
  const child=spawn(host.exe,['--remote-debugging-pipe'],{cwd:homedir(),stdio:['ignore','ignore','ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
  const pipe=new Pipe(child.stdio[3],child.stdio[4]);
  child.once('exit',()=>pipe.end());
  let renderer;
  try {
    const language=/^zh/i.test(Intl.DateTimeFormat().resolvedOptions().locale)?'zh-CN':'en';
    renderer=await mount(pipe,{language});
    await serve(renderer,host.cli);
  } catch {
    if (!renderer || !pipe.closed)
      dialog('Prism could not connect to this Codex window. Quit Codex and retry. 当前窗口未能加载 Prism，请完全退出 Codex 后重试。');
  }
  // Electron quits on pipe EOF. Keep the idle descriptors until Codex itself exits,
  // including after the user turns off Prism. Never terminate the host from here.
}
if (require.main===module) launch().catch(()=>dialog('Prism failed to start. Please check your installation. 请检查安装。'));
module.exports={discover,serve};
