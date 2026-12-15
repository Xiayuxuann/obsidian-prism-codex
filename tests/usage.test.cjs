// Test the local Codex statistics reader in isolation, 2026-12-15. GPL-3.0-only.
const {test}=require('node:test');
const {execFileSync}=require('node:child_process');
const {mkdirSync,writeFileSync,mkdtempSync,appendFileSync}=require('node:fs');
const {join,resolve}=require('node:path');
const assert=require('node:assert/strict');

test('Windows usage reader rejects duplicate titles and ignores non-usage events',{skip:process.platform!=='win32'},()=>{
  mkdirSync('build',{recursive:true});
  const sandbox=mkdtempSync(resolve('build/usage-'));
  const out=join(sandbox,'UsageTests.exe');
  const dotnet=join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319');
  execFileSync(join(dotnet,'csc.exe'),['/nologo','/r:System.Web.Extensions.dll','/out:'+out,resolve('tests/UsageTests.cs'),resolve('windows/Usage.cs')]);
  const folder=join(sandbox,'sessions/2026/12/14');
  mkdirSync(folder,{recursive:true});
  const id='12345678-9abc-4def-b012-345678912345';
  const index=join(sandbox,'session_index.jsonl');
  writeFileSync(index,JSON.stringify({id,thread_name:'Test'})+'\n');
  const log=join(folder,'rollout-2026-12-14T08-00-00-'+id+'.jsonl');
  const usage={input_tokens:3000000000,cached_input_tokens:0,total_tokens:3000000001,output_tokens:1};
  const event={type:'event_msg',payload:{type:'token_count',info:{model_context_window:4096,total_token_usage:usage,last_token_usage:{total_tokens:27}}}};
  writeFileSync(log,JSON.stringify(event)+'\n'+JSON.stringify({...event,type:'response_item'})+'\n'+JSON.stringify({text:'x'.repeat(65000)})+'\n{"unfinished"');
  const run=()=>JSON.parse(execFileSync(out,[sandbox],{encoding:'utf8'}));
  const result=run();
  assert.equal(result.thread.last.total,27);
  assert.equal(result.thread.last.input,null);
  assert.equal(result.thread.total.cached,0);
  assert.equal(result.overview.totals.total,3000000001);
  assert.equal(result.thread.window,4096);
  appendFileSync(index,JSON.stringify({id:id.slice(0,-1)+'6',thread_name:'Test'})+'\n');
  assert.equal(run().thread,null);
  appendFileSync(index,JSON.stringify({id:id.slice(0,-1)+'6',thread_name:'Renamed'})+'\n');
  assert.equal(run().thread.total.total,3000000001);
});
