// Codex CLI adapter modified 2026-12-22 by Xiayuxuann for macOS. GPL-3.0-only.
'use strict';
if (process.platform==='darwin') {
  try { require('../macos/install.cjs').cli(process.argv.slice(2)); }
  catch (error) { console.error(error.message);process.exitCode=1; }
  return;
}
const { existsSync,readFileSync }=require('node:fs');
const { spawn,spawnSync }=require('node:child_process');
const { join,resolve }=require('node:path');
const { homedir }=require('node:os');
const root=resolve(__dirname,'..');
const folder=join(homedir(),'.gemini','config','plugins','obsidian-prism');
const binary=join(folder,'Prism.Windows','Prism.Windows.exe');
const status=join(folder,'Prism.Data','status.txt');
const shortcutOnly=()=>existsSync(join(folder,'Prism.Data','shortcut-only'));
const installer=join(root,'dist','obsidian-prism-codex-installer.exe');
const mode=process.argv[2];
const run=(file,args,opts={})=>{
  const res=spawnSync(file,args,{stdio:'inherit',cwd:root,encoding:'utf8',...opts});
  if (res.error) throw res.error;
  if (res.status!==0) throw Error(`${file} exited with ${res.status}`);
  return res.stdout;
};
if (process.platform!=='win32' || process.arch!=='x64') throw Error('Windows x64 required');
if (mode==='--status') {
  const installed=existsSync(binary);
  const cmd=`$installedPath=$env:PRISM_EXE
  $daemon=Get-Process -Name Prism.Windows -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $installedPath } | Select-Object -First 1
  $target=Get-Process -Name ChatGPT,Codex -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Path -like '*WindowsApps\\OpenAI.Codex_*' } | Select-Object -First 1
  $login=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Software\\Microsoft\\Windows\\CurrentVersion\\Run')
  $startup=$login -and ($login.GetValue('Obsidian Prism for Codex') -eq ('"'+$installedPath+'"'))
  [pscustomobject]@{daemonAlive=[bool]$daemon;codexWindow=[long]$target.MainWindowHandle;startAtLogin=$startup} | ConvertTo-Json -Compress`;
  const state=JSON.parse(run('powershell.exe',['-NoProfile','-Command',cmd],{stdio:'pipe',env:{...process.env,PRISM_EXE:binary}}));
  const info=installed && state.daemonAlive && existsSync(status)?readFileSync(status,'utf8').trim():'';
  const parent=Number(info.match(/(?:Ready child=\d+|Embedded) parent=(\d+)/)?.[1]);
  const mode=parent ? (info.includes('Embedded parent=')?'embedded':'overlay'):null;
  console.log(JSON.stringify({installed,...state,shortcutOnly:shortcutOnly(),attached:!!parent && parent===state.codexWindow,mode,folder,info},null,2));
} else if (['--install','--uninstall','--build'].includes(mode)) {
  if(mode!=='--uninstall'||!existsSync(installer)) run('powershell.exe',['-NoProfile','-File',join(root,'build.ps1')]);
  const startup=process.argv.slice(3).filter(a=>['--startup','--no-startup'].includes(a));
  if (startup.length>1) throw Error('Choose one startup mode');
  if (mode==='--install' && process.argv.includes('--overlay')) startup.push('--overlay');
  if(mode!=='--build') run(installer,[mode,...startup]);
  if(mode==='--install' && shortcutOnly()) console.log('Prism installed. Fully quit Codex, then open Codex (Prism) from Start.');
  else if(mode==='--install') {
    const child=spawn(binary,process.argv.includes('--verify')?['--verify']:[],{stdio:'ignore',detached:true,cwd:folder});
    child.unref();
    console.log('Prism installed at '+folder);
  }
} else throw Error('Expected --build, --install, --uninstall or --status');
