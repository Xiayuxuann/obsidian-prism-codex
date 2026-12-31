// macOS preview tests, 2026-12-31 by Xiayuxuann. GPL-3.0-only.
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join,resolve}=require('node:path');
const {execFileSync}=require('node:child_process');
const {install,uninstall,paths,status}=require('../macos/install.cjs');
const {bundle}=require('../macos/bundle.cjs');
const {discover,serve}=require('../macos/launch.cjs');
const {PassThrough}=require('node:stream');
const {mainPage,Pipe,mount}=require('../macos/pipe.cjs');
const {snapshot,modelEdits}=require('../macos/account.cjs');
const {Usage}=require('../macos/usage.cjs');

function fixture(t) {
  fs.mkdirSync('build',{recursive:true});
  const home=fs.mkdtempSync(resolve("build/mac user's home-"));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  return home;
}
test('install, repair and remove only the user-owned Mac runtime and launcher',t=>{
  const home=fixture(t), {folder,app,runtime}=paths(home);
  assert.equal(folder,join(home,'.gemini/config/plugins/obsidian-prism'));
  assert.equal(app,join(home,'Applications/ChatGPT(Prism).app'));
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(join(folder,'keep.txt'),'unrelated');
  install(home);
  const entry=join(app,'Contents/MacOS/Prism');
  const plist=join(app,'Contents/Info.plist');
  assert.ok(status(home).installed);
  assert.match(fs.readFileSync(plist,'utf8'),/CFBundleExecutable/);
  assert.ok(fs.readFileSync(plist,'utf8').includes('<key>CFBundleName</key><string>ChatGPT(Prism)</string>'));
  assert.ok(fs.existsSync(join(runtime,'NOTICE')));
  assert.equal(fs.existsSync(join(runtime,'tools/film')),false);
  assert.equal(fs.existsSync(join(runtime,'assets/demo')),false);
  if (process.platform==='darwin') {
    execFileSync('/usr/bin/plutil',['-lint',plist]);
    execFileSync('/bin/sh',['-n',entry]);
    fs.accessSync(entry,fs.constants.X_OK);
  }
  fs.unlinkSync(join(runtime,'ui/surface.js'));
  install(home);
  assert.equal(require(join(runtime,'macos/bundle.cjs')).bundle(),bundle());
  uninstall(home);
  assert.equal(status(home).installed,false);
  assert.equal(fs.existsSync(app),false);
  assert.equal(fs.readFileSync(join(folder,'keep.txt'),'utf8'),'unrelated');
});
test('migrate only the managed legacy Mac launcher',t=>{
  const home=fixture(t), app=join(home,'Applications/ChatGPT(Prism).app'),old=join(home,'Applications/Codex (Prism).app');
  install(home);
  fs.renameSync(app,old);
  install(home);
  assert.equal(fs.existsSync(old),false);
  fs.renameSync(app,old);
  uninstall(home);
  assert.equal(fs.existsSync(old),false);
  fs.mkdirSync(old);
  fs.writeFileSync(join(old,'foreign'),'keep');
  install(home);
  uninstall(home);
  assert.equal(fs.readFileSync(join(old,'foreign'),'utf8'),'keep');
});
test('do not replace or uninstall an unrelated launcher or install through links',t=>{
  const home=fixture(t), {app,runtime}=paths(home);
  fs.mkdirSync(app,{recursive:true});
  fs.writeFileSync(join(app,'foreign'),'keep');
  assert.throws(()=>install(home),/unmanaged/i);
  assert.throws(()=>uninstall(home),/unmanaged/i);
  assert.equal(fs.existsSync(runtime),false);
  fs.renameSync(app,app+'.other');
  fs.mkdirSync(join(home,'.gemini'),{recursive:true});
  fs.symlinkSync(app+'.other',join(home,'.gemini/config'),'junction');
  assert.throws(()=>install(home),/link/i);
  assert.deepEqual(fs.readdirSync(app+'.other'),['foreign']);
});
test('repair rolls back the runtime and launcher together after a failed second rename',t=>{
  const home=fixture(t), {app,runtime}=paths(home);
  install(home);
  const file=join(runtime,'NOTICE'),old='previous installation';
  fs.writeFileSync(file,old);
  const rename=fs.renameSync;
  const mock=t.mock.method(fs,'renameSync',(from,to)=>{
    if (to===app && from.endsWith('new')) throw Error('Simulated failure');
    return rename(from,to);
  });
  assert.throws(()=>install(home),/Simulated failure/);
  mock.mock.restore();
  assert.equal(fs.readFileSync(file,'utf8'),old);
  assert.equal(status(home).installed,true);
});
test('Launch Services runs the generated app with an isolated test entry instead of Codex',{skip:process.platform!=='darwin'},t=>{
  const home=fixture(t), {app,runtime}=paths(home);
  install(home);
  fs.copyFileSync(join(__dirname,'macos-launch-fixture.cjs'),join(runtime,'macos/launch.cjs'));
  execFileSync('/usr/bin/open',['-n','-W',app],{timeout:20000});
  assert.equal(fs.readFileSync(join(runtime,'macos/launched'),'utf8'),'ok');
});
test('only signed Codex bundles and local main views are eligible',t=>{
  const home=fixture(t), apps=join(home,'Applications');
  for (const name of ['Codex','ChatGPT']) fs.mkdirSync(join(apps,name+'.app/Contents/MacOS'),{recursive:true});
  const inspect=app=>app.endsWith('Codex.app') ? {CFBundleIdentifier:'com.openai.codex',CFBundleExecutable:'Codex'} :
    {CFBundleIdentifier:'com.openai.chat',CFBundleExecutable:'ChatGPT'};
  assert.equal(discover([apps],inspect,()=>false),null);
  assert.equal(discover([apps],inspect,()=>true).exe,join(apps,'Codex.app/Contents/MacOS/Codex'));
  assert.equal(discover([apps],()=>({...inspect('Codex.app'),CFBundleExecutable:'../other'}),()=>true),null);
  for (const url of ['app://-/','app://-/index.html?x=1','app://-/local/01234567-89ab-4cde-8901-234567890123']) assert.ok(mainPage(url));
  for (const url of ['app://-/popup','app://-/index.html/other','https://example.org','app://other/index.html']) assert.ok(!mainPage(url));
});
test('quota snapshots exclude private fields and restrict edits to advertised model combinations',()=>{
  const usage=snapshot({2:{result:{rateLimits:{planType:'plus',primary:{usedPercent:12,windowDurationMins:300},email:'private'}}},
    3:{result:{data:[{model:'example',supportedReasoningEfforts:[{reasoningEffort:'high'}]},{model:'private',hidden:true}]}},
    4:{result:{config:{model:'example',other:'private'}}},6:{result:{dailyUsageBuckets:[{startDate:'2026-12-18',tokens:67,other:'private'}]}}});
  assert.doesNotMatch(JSON.stringify(usage),/private/);
  assert.equal(usage.limits[0].primary.used,12);
  assert.equal(usage.days[0].tokens,67);
  assert.equal(modelEdits(usage,['example','unknown']),null);
  assert.equal(modelEdits(usage,['unknown','high']),null);
  assert.deepEqual(modelEdits(usage,['example','high']).map(e=>e.keyPath),['model','model_reasoning_effort']);
  assert.equal(snapshot({}).status,'unavailable');
});
test('private pipe handles split UTF-8 frames, limits evaluation to one isolated context and detaches cleanly',async()=>{
  const writer=new PassThrough(),reader=new PassThrough(),pipe=new Pipe(writer,reader);
  const url='app://-/index.html',calls=[];
  const messages=['stats:off','activity:on','view:{"visible":true,"revision":1}','stop'];
  writer.on('data',data=>{
    const request=JSON.parse(data.toString().slice(0,-1));
    const {id,method,sessionId,params}=request;
    calls.push(method);
    const results={
      'Target.getTargets':{targetInfos:[{targetId:'one',type:'page',url},{targetId:'other',type:'page',url:'app://-/popup'}]},
      'Target.attachToTarget':{sessionId:'private'},'Page.getFrameTree':{frameTree:{frame:{url,id:'frame'}}},
      'Page.createIsolatedWorld':{executionContextId:23},'Target.detachFromTarget':{}
    };
    if (method==='Target.attachToTarget') assert.equal(params.targetId,'one');
    if (method==='Runtime.evaluate') {
      assert.equal(sessionId,'private');assert.equal(params.contextId,23);
      results[method]={result:{value:params.expression==='window.prismNext()'?messages.shift():true}};
    }
    assert.ok(results[method]);
    const frame=Buffer.from(JSON.stringify({id,sessionId,result:results[method],test:'中文'})+'\0');
    reader.write(frame.subarray(0,-6));reader.write(frame.subarray(-6));
  });
  const renderer=await mount(pipe);
  await serve(renderer,'unused');
  assert.equal(messages.length,0);
  assert.equal(calls.at(-1),'Target.detachFromTarget');
  assert.equal(pipe.pending.size,0);
  assert.equal(writer.destroyed,false,'Removing Prism must not close Electron');
  writer.removeAllListeners('data');
  const pending=pipe.call('Target.getTargets');
  pipe.end();
  await assert.rejects(pending,/closed/);
});
test('never mount into multiple main windows or a redirected frame',async()=>{
  const page={targetId:'one',type:'page',url:'app://-/index.html'};
  const calls=[];
  let targetInfos=[page,{...page,targetId:'two'}];
  const pipe={async call(method){
    calls.push(method);
    if (method==='Target.getTargets') return {targetInfos};
    if (method==='Target.attachToTarget') return {sessionId:'private'};
    if (method==='Page.getFrameTree') return {frameTree:{frame:{url:'https://example.org/'}}};
  }};
  await assert.rejects(mount(pipe),/Ambiguous/);
  assert.deepEqual(calls,['Target.getTargets']);
  targetInfos=[page];
  await assert.rejects(mount(pipe),/Unexpected main frame/);
  assert.equal(calls.at(-1),'Target.detachFromTarget');
  assert.equal(calls.includes('Runtime.evaluate'),false);
});
test('Mac idle reads slow down and wake immediately on generation, completion and focus',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let reads=0;
  t.mock.method(Usage.prototype,'read',async()=>{reads++;return null;});
  async function advance(ms) {
    t.mock.timers.tick(ms);
    await new Promise(resolve=>setImmediate(resolve));
  }
  async function* messages() {
    yield 'stats:on';yield 'activity:on';yield 'view:{"visible":true,"home":false,"revision":1}';
    await advance(0);
    for(let i=0;i<3;i++) await advance(1800);
    assert.equal(reads,4);
    await advance(11999);assert.equal(reads,4,'Leave an idle thread alone');
    await advance(1);assert.equal(reads,5);
    yield 'run:on';await advance(0);assert.equal(reads,6);
    for(let i=0;i<6;i++) await advance(1800);
    assert.equal(reads,12,'Keep active output current throughout the run');
    yield 'run:off';await advance(0);assert.equal(reads,13);
    for(let i=0;i<3;i++) await advance(1800);
    await advance(2000);assert.equal(reads,16,'Follow up after completion, then rest');
    yield 'activity:off';await advance(30000);assert.equal(reads,16);
    yield 'activity:on';await advance(0);assert.equal(reads,17);
    yield 'stats:off';yield 'run:on';await advance(30000);assert.equal(reads,17);
    yield 'stop';
  }
  const feed=messages();
  await serve({next:async()=>(await feed.next()).value,send:async()=>{},dispose:async()=>{}},'unused');
});
test('rapid refocus retries a cancelled Mac overview without publishing a blank heatmap',{timeout:4000},async t=>{
  const started=Promise.withResolvers(), first=Promise.withResolvers(), sent=Promise.withResolvers();
  let reads=0;
  t.mock.method(Usage.prototype,'read',async()=>{
    if (++reads===1) {started.resolve();return first.promise;}
    return {count:1};
  });
  async function* messages() {
    yield 'stats:home';yield 'activity:on';yield 'view:{"visible":true,"home":true,"revision":1}';
    await started.promise;
    yield 'activity:off';yield 'activity:on';
    first.resolve(null);
    await sent.promise;
    yield 'stop';
  }
  const feed=messages();
  await serve({next:async()=>(await feed.next()).value,send:async data=>sent.resolve(data),dispose:async()=>{}},'unused');
  assert.deepEqual(await sent.promise,{type:'stats',revision:1,stats:{count:1}});
  assert.equal(reads,2);
});
test('local usage skips unrelated records, deduplicates and resumes partial counters',async t=>{
  const home=fixture(t), usage=new Usage(home), folder=join(home,'sessions/2026/12/14');
  const id='12345678-9abc-4def-b012-345678912345';
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(join(home,'session_index.jsonl'),JSON.stringify({id,thread_name:'private'})+'\n');
  const path=join(folder,'rollout-2026-12-14T08-00-00-'+id+'.jsonl');
  const record=total=>JSON.stringify({timestamp:new Date(2026,11,14,12).toISOString(),type:'event_msg',payload:{type:'token_count',info:{
    model_context_window:200,last_token_usage:{total_tokens:38},total_token_usage:{total_tokens:total,input_tokens:total-5,cached_input_tokens:20,output_tokens:5}}}})+'\n';
  const turn=model=>JSON.stringify({type:'turn_context',payload:{model,instructions:'private'}})+'\n';
  const last=record(127);
  fs.writeFileSync(path,turn('alpha')+record(80)+record(80)+'x'.repeat(160000)+'\n'+turn('beta')+last.slice(0,30));
  const first=await usage.read({home:true});
  assert.equal(first.days[0].tokens,80);
  assert.strictEqual(await usage.read({home:true}),first,'Reuse unchanged Home totals');
  assert.equal(await usage.read({home:true},()=>false),null,'Do not publish cached data after leaving Home');
  assert.doesNotMatch(JSON.stringify(first),/private/);
  fs.appendFileSync(path,last.slice(30));
  assert.deepEqual((await usage.read({home:true})).days.map(d=>[d.date,d.model,d.tokens]),[['2026-12-14','alpha',80],['2026-12-14','beta',47]]);
  const thread=await usage.read({id});
  assert.equal(thread.window,200);
  assert.equal(thread.last.total,38);
  assert.equal(thread.total.cached,20);
  fs.appendFileSync(path,'x'.repeat(1100000)+'\n'+record(130).slice(0,18));
  assert.deepEqual(await usage.read({id}),thread);
  fs.appendFileSync(path,record(130).slice(18));
  assert.equal((await usage.read({id})).total.total,130);
  assert.equal(await usage.read({id:'../../other'}),null);
  fs.writeFileSync(path,record(25));
  assert.equal((await usage.read({id})).total.total,25);
  const changed=await usage.read({home:true});
  assert.equal(changed.totals.total,25);
  assert.strictEqual(await usage.read({home:true}),changed);
  fs.writeFileSync(path,record(37));
  const later=new Date(Date.now()+5000);
  fs.utimesSync(path,later,later);
  assert.equal((await usage.read({home:true})).totals.total,37);
  fs.unlinkSync(path);
  assert.equal(await usage.read({home:true}),null);
});
