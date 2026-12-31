// Local Codex statistics tests modified 2026-12-31 by Xiayuxuann. GPL-3.0-only.
const {test}=require('node:test');
const {execFileSync}=require('node:child_process');
const {mkdirSync,writeFileSync,mkdtempSync,appendFileSync,utimesSync}=require('node:fs');
const {join,resolve}=require('node:path');
const assert=require('node:assert/strict');
const {Usage}=require('../macos/usage.cjs');

function fixture(compile=true){
  mkdirSync('build',{recursive:true});
  const sandbox=mkdtempSync(resolve('build/usage-'));
  const out=join(sandbox,'UsageTests.exe');
  if (compile) {
    const dotnet=join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319');
    execFileSync(join(dotnet,'csc.exe'),['/nologo','/r:System.Web.Extensions.dll','/out:'+out,resolve('tests/UsageTests.cs'),resolve('windows/Usage.cs')]);
  }
  const folder=join(sandbox,'sessions/2026/12/14');
  mkdirSync(folder,{recursive:true});
  const id='12345678-9abc-4def-b012-345678912345';
  const index=join(sandbox,'session_index.jsonl');
  writeFileSync(index,JSON.stringify({id,thread_name:'Test'})+'\n');
  const log=join(folder,'rollout-2026-12-14T08-00-00-'+id+'.jsonl');
  return {sandbox,out,id,index,log};
}
function interruptedLog(log) {
  const turn=model=>JSON.stringify({type:'turn_context',payload:{model}})+'\n';
  const rows=Array.from({length:64},(_,i)=>JSON.stringify({type:'event_msg',timestamp:'2026-12-14T08:01:00Z',
    payload:{type:'token_count',info:{total_token_usage:{total_tokens:i+1}}}})+'\n'+'x'.repeat(32768)+'\n');
  const data=turn('alpha')+rows.slice(0,40).join('')+turn('beta')+rows.slice(40).join('');
  writeFileSync(log,data);
  return data;
}
function checkResume({cold,warm,full,cancelled,resumed,rewritten}) {
  console.log('History scan checks:',{cold,warm});
  assert.equal(cancelled,null,'Never publish partially read history');
  assert.deepEqual(resumed,full);
  assert.deepEqual(resumed.days.map(d=>[d.model,d.tokens]),[['alpha',40],['beta',24]]);
  assert.deepEqual(rewritten.days.map(d=>[d.model,d.tokens]).sort(),[['beta',24],['gamma',40]]);
  assert.ok(warm<cold*.8,`Resume the interrupted file instead of starting over: ${warm} vs ${cold} scan checks`);
}
test('Windows slows down idle conversations without changing Home pacing',{skip:process.platform!=='win32'},()=>{
  const {sandbox,out,log}=fixture();
  writeFileSync(log,'{}\n');
  const data=JSON.parse(execFileSync(out,[sandbox,log,'pacing'],{encoding:'utf8'}));
  console.log('Windows scheduled intervals (ms):',data);
  assert.deepEqual(data.delays,[1600,1600,1600,12000,12000,12000]);
  assert.equal(data.immediate,true);
  assert.deepEqual(data.activeDelays,Array(6).fill(1600));
  assert.deepEqual(data.after,[1600,1600,1600,12000]);
  assert.equal(data.overview,30000);
});
test('Windows resumes interrupted Home history at a complete record and invalidates rewritten data',{skip:process.platform!=='win32'},()=>{
  const {sandbox,out,log}=fixture();
  interruptedLog(log);
  checkResume(JSON.parse(execFileSync(out,[sandbox,log,'checkpoint'],{encoding:'utf8'})));
});
test('Windows pauses in-flight history when the foreground window changes',{skip:process.platform!=='win32'},()=>{
  const {sandbox,out,log}=fixture();
  interruptedLog(log);
  const result=JSON.parse(execFileSync(out,[sandbox,log,'background'],{encoding:'utf8'}));
  assert.equal(result.checks,8,'Stop at the next block when the host goes inactive');
  assert.equal(result.cancelled,null);
  assert.equal(result.resumed.totals.total,64);
});
test('macOS resumes interrupted Home history at a complete record and invalidates rewritten data',async()=>{
  const {sandbox,log}=fixture(false);
  const rows=interruptedLog(log);
  const source=new Usage(sandbox),other=new Usage(sandbox),initial=new Usage(sandbox);
  const view={home:true};
  let cold=0,warm=0,checks=0;
  for (const reader of [initial,source,other]) await reader.refresh(()=>true);
  const full=await initial.read(view,()=>{cold++;return true;});
  const cancelled=await source.read(view,()=>++checks<Math.floor(cold/2));
  const resumed=await source.read(view,()=>{warm++;return true;});
  checks=0;
  await other.read(view,()=>++checks<Math.floor(cold/2));
  writeFileSync(log,rows.replace('alpha','gamma'));
  const later=new Date(Date.now()+3000);
  utimesSync(log,later,later);
  checkResume({cold,warm,full,cancelled,resumed,rewritten:await other.read(view)});
});
test('Home reuses its snapshot until a log is rewritten, truncated or removed',{skip:process.platform!=='win32'},()=>{
  const {sandbox,out,log}=fixture();
  const row={type:'event_msg',timestamp:'2026-12-14T08:00:00Z',payload:{type:'token_count',info:{total_token_usage:{total_tokens:123}}}};
  writeFileSync(log,JSON.stringify(row)+'\n');
  const data=JSON.parse(execFileSync(out,[sandbox,log,'reuse'],{encoding:'utf8'}));
  assert.equal(data.first.totals.total,123);
  assert.equal(data.thread.total.total,123);
  assert.equal(data.changed.totals.total,456);
  assert.equal(data.truncated,null);
  assert.deepEqual(data.restored,data.first);
  assert.equal(data.removed,null);
  assert.ok(data.reused && data.cached,'Skip repeated aggregation for unchanged history');
});
test('leaving Home cancels a long history append without publishing partial or duplicate totals',{skip:process.platform!=='win32'},()=>{
  const {sandbox,out,log}=fixture();
  const row={type:'event_msg',timestamp:'2026-12-14T08:00:00Z',payload:{type:'token_count',info:{total_token_usage:{total_tokens:10}}}};
  writeFileSync(log,JSON.stringify(row)+'\n');
  const {initial,cancelled,resumed,cached}=JSON.parse(execFileSync(out,[sandbox,log,'cancel'],{encoding:'utf8'}));
  assert.equal(initial.totals.total,10);
  assert.equal(cancelled,null);
  assert.equal(resumed.totals.total,20);
  assert.deepEqual(cached,resumed);
});
test('the composer retains the last sample through large appends and resets on truncation',{skip:process.platform!=='win32'},()=>{
  const {sandbox,out,log}=fixture();
  const event={type:'event_msg',payload:{type:'token_count',info:{last_token_usage:{total_tokens:33}}}};
  writeFileSync(log,JSON.stringify(event)+'\n');
  const result=JSON.parse(execFileSync(out,[sandbox,log,'tail'],{encoding:'utf8'}));
  assert.equal(result.first.last.total,33);
  assert.deepEqual(result.longReply,result.first);
  assert.deepEqual(result.partial,result.first);
  assert.equal(result.complete.last.total,45);
  assert.equal(result.empty,null);
});
test('Windows usage reader rejects duplicate titles and ignores non-usage events',{skip:process.platform!=='win32'},()=>{
  const {sandbox,out,id,index,log}=fixture();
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
  const routed=key=>JSON.parse(execFileSync(out,[sandbox,key],{encoding:'utf8'}));
  assert.equal(routed(id).last.total,27);
  assert.equal(routed(id.slice(0,-1)+'6'),null);
  appendFileSync(index,JSON.stringify({id:id.slice(0,-1)+'6',thread_name:'Renamed'})+'\n');
  assert.equal(run().thread.total.total,3000000001);
});
test('usage markers crossing read buffers are parsed once, ignoring stale bytes and unrelated events',{skip:process.platform!=='win32'},()=>{
  const {sandbox,out,log}=fixture();
  const turn=JSON.stringify({type:'turn_context',payload:{model:'alpha'}})+'\n';
  const row=JSON.stringify({type:'event_msg',timestamp:'2026-12-14T08:00:00Z',payload:{type:'token_count',info:{total_token_usage:{total_tokens:73}}}})+'\n';
  const split=(text,needle)=>' '.repeat(65536-text.indexOf(needle)-4)+text;
  const head=split(turn,'turn_context');
  const padding=' '.repeat(65536-head.length%65536-1)+'\n';
  writeFileSync(log,head+padding+split(row,'token_count')+JSON.stringify({type:'response_item',text:'token_count'})+'\n');
  const result=JSON.parse(execFileSync(out,[sandbox],{encoding:'utf8'}));
  assert.equal(result.overview.totals.total,73);
  assert.equal(result.overview.days[0].model,'alpha');
});
test('local model history deduplicates, resumes incomplete lines and resets on truncation',{skip:process.platform!=='win32'},()=>{
  const {sandbox,out,log}=fixture();
  const turn=model=>JSON.stringify({type:'turn_context',payload:{model,instructions:'never return this'}})+'\n';
  const record=(day,n)=>JSON.stringify({timestamp:new Date(2026,11,day,0,5).toISOString(),type:'event_msg',payload:{type:'token_count',info:{
    total_token_usage:{total_tokens:n*10,input_tokens:n*8,cached_input_tokens:n*2,output_tokens:n*2}
  }}})+'\n';
  const tail=record(15,15);
  const append=join(sandbox,'append.jsonl'),replace=join(sandbox,'replace.jsonl');
  writeFileSync(log,turn('alpha')+record(14,10)+record(14,10)+JSON.stringify({text:'x'.repeat(180000)})+'\n'+turn('beta')+tail.slice(0,65));
  writeFileSync(append,tail.slice(65)+record(15,15)+record(15,16)+turn('alpha')+record(15,2));
  writeFileSync(replace,turn('beta')+record(15,5));
  const raw=execFileSync(out,[sandbox,log,append,replace],{encoding:'utf8'});
  assert.doesNotMatch(raw,/never return this/);
  const {initial,cached,appended,rewritten}=JSON.parse(raw);
  assert.deepEqual(cached,initial);
  assert.equal(initial.totals.total,100);
  assert.equal(appended.totals.total,180);
  assert.deepEqual(appended.days.map(d=>[d.date,d.model,d.tokens,d.cached]),[
    ['2026-12-14','alpha',100,20],['2026-12-15','alpha',20,4],['2026-12-15','beta',60,12]
  ]);
  assert.equal(rewritten.totals.total,50);
});
