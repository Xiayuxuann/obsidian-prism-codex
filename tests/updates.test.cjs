// Codex port release tests added 2026-12-18 by Xiayuxuann. GPL-3.0-only.
const {test}=require('node:test');
const {execFileSync}=require('node:child_process');
const {mkdirSync,mkdtempSync}=require('node:fs');
const {join,resolve}=require('node:path');

test('stable releases, asset bounds, allowed hosts, progress, SHA-256 and scoped cleanup',{skip:process.platform!=='win32'},()=>{
  mkdirSync('build',{recursive:true});
  const cwd=mkdtempSync(resolve('build/updates-'));
  const exe=join(cwd,'UpdateTests.exe');
  const compiler=join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
  execFileSync(compiler,['/nologo','/r:System.Web.Extensions.dll','/out:'+exe,resolve('windows/Updates.cs'),resolve('tests/UpdateTests.cs')],{stdio:'inherit'});
  execFileSync(exe,[],{cwd,stdio:'inherit',timeout:12000});
});
