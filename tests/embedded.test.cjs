// Scope checks for the optional launcher, 2026-12-18 by Xiayuxuann. GPL-3.0-only.
const {test}=require('node:test');
const {execFileSync}=require('node:child_process');
const {mkdirSync,mkdtempSync}=require('node:fs');
const {join,resolve}=require('node:path');

test('embedded launch accepts only the official local main page and matching endpoint',{skip:process.platform!=='win32'},()=>{
  mkdirSync('build',{recursive:true});
  const cwd=mkdtempSync(resolve('build/embed-'));
  const exe=join(cwd,'EmbeddedTests.exe');
  const compiler=join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
  execFileSync(compiler,['/nologo','/r:System.Web.Extensions.dll','/r:System.Management.dll','/out:'+exe,resolve('windows/Embedded.cs'),resolve('tests/EmbeddedTests.cs')],{stdio:'inherit'});
  execFileSync(exe,[],{cwd,stdio:'inherit',timeout:12000});
});
