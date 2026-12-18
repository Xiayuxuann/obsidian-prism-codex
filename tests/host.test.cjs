// Windows host cadence tests added 2026-12-18 by Xiayuxuann. GPL-3.0-only.
const {test}=require('node:test');
const {execFileSync}=require('node:child_process');
const {mkdirSync,mkdtempSync}=require('node:fs');
const {join,resolve}=require('node:path');

test('host cadence slows at rest, lowers memory target and wakes on input',{skip:process.platform!=='win32'},()=>{
  mkdirSync('build',{recursive:true});
  const cwd=mkdtempSync(resolve('build/pace-'));
  const exe=join(cwd,'HostPaceTests.exe');
  const dotnet=join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319');
  const refs=['WindowsBase','UIAutomationClient','UIAutomationTypes'].map(name=>'/r:'+join(dotnet,'WPF',name+'.dll'));
  execFileSync(join(dotnet,'csc.exe'),['/nologo',...refs,'/out:'+exe,resolve('windows/CodexWindow.cs'),resolve('tests/HostPaceTests.cs')],{stdio:'inherit'});
  execFileSync(exe,[],{cwd,timeout:10000});
});
