// Windows render recovery tests modified 2026-12-17 by Xiayuxuann. GPL-3.0-only.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync,spawnSync}=require('node:child_process');
const {mkdirSync,mkdtempSync,existsSync,readFileSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {randomUUID}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');

test('WPF render thread failure restarts once, respects stop and ignores other errors',{skip:process.platform!=='win32'},async()=>{
  mkdirSync('build',{recursive:true});
  const cwd=mkdtempSync(resolve('build/recovery-'));
  const net=join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319');
  const exe=join(cwd,'RecoveryTests.exe');
  execFileSync(join(net,'csc.exe'),['/nologo','/target:winexe','/r:'+join(net,'WPF/WindowsBase.dll'),'/out:'+exe,resolve('tests/RecoveryTests.cs'),resolve('windows/RenderRecovery.cs')],{stdio:'inherit'});
  const env={...process.env,PRISM_TEST_MUTEX:'Local\\PrismTest-'+randomUUID()};
  const run=arg=>spawnSync(exe,[arg],{cwd,env,windowsHide:true,timeout:10000,stdio:'ignore'}).status;
  const log=join(cwd,'events');
  assert.equal(run('other'),0);
  assert.equal(run('stop'),1);
  assert.ok(!existsSync(log));
  assert.equal(run('switch'),0);
  const handoff=join(cwd,'handoff');
  for(let i=0;i<60 && !existsSync(handoff);i++) await delay(100);
  assert.equal(readFileSync(handoff,'utf8'),'fresh\n');
  assert.ok(!existsSync(log),'A normal mode switch is not a render failure');
  assert.equal(run('failure'),1);
  for(let i=0;i<80 && !readFileSync(log,'utf8').includes('stopped');i++) await delay(100);
  assert.deepEqual(readFileSync(log,'utf8').trim().split('\n'),['Restarting Prism after render failure','Render recovery stopped after repeated failure']);
});
