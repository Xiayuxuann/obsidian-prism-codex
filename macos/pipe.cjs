// Private child-process transport, 2026-12-22 by Xiayuxuann. GPL-3.0-only.
'use strict';
const {setTimeout:delay}=require('node:timers/promises');
const {bundle}=require('./bundle.cjs');
const mainPage=url=>typeof url==='string' && /^app:\/\/-\/(?:index\.html|(?:local|thread|conversation)\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})?(?:[?#].*)?$/i.test(url);

// Electron's pipe protocol frames JSON with NUL. No listener, port or external URL.
class Pipe {
  pending=new Map();
  sequence=0;
  closed=false;
  constructor(writer,reader) {
    this.writer=writer;
    let partial='';
    reader.setEncoding('utf8');
    reader.on('data',data=>{
      if (this.closed) return;
      const frames=(partial+data).split('\0');
      partial=frames.pop();
      if (partial.length>4*1024*1024) return this.end();
      for (const frame of frames) {
        let msg;
        try {msg=JSON.parse(frame);} catch {this.end();return;}
        const task=this.pending.get(msg?.id);
        if (!task || task.sessionId!==msg.sessionId) continue;
        if (msg.error) task.finish(new Error('Renderer request failed'));
        else task.finish(null,msg.result);
      }
    });
    for (const stream of [reader,writer]) {
      stream.on('error',()=>this.end());
      stream.on('close',()=>this.end());
    }
  }
  end() {
    this.closed=true;
    for (const task of this.pending.values()) task.finish(new Error('Renderer closed'));
  }
  call(method,params={},sessionId,timeout=5000) {
    if (this.closed) return Promise.reject(new Error('Renderer closed'));
    const id=++this.sequence;
    return new Promise((resolve,reject)=>{
      const finish=(error,result)=>{
        clearTimeout(timer);this.pending.delete(id);
        if (error) reject(error); else resolve(result);
      };
      const timer=setTimeout(()=>finish(new Error('Renderer timed out')),timeout);
      this.pending.set(id,{sessionId,finish});
      this.writer.write(JSON.stringify({id,method,params,sessionId})+'\0');
    });
  }
}
async function mount(pipe,initial={}) {
  const until=Date.now()+20000;
  let page;
  do {
    const {targetInfos}=await pipe.call('Target.getTargets',{filter:[{type:'page'}]},undefined,15000);
    const matches=targetInfos.filter(t=>t.type==='page' && mainPage(t.url));
    if (matches.length>1) throw Error('Ambiguous main window');
    page=matches[0];
    if (!page) await delay(250);
  } while (!page && !pipe.closed && Date.now()<until);
  if (!page) throw Error('No supported main window');
  const {sessionId}=await pipe.call('Target.attachToTarget',{targetId:page.targetId,flatten:true});
  const call=(method,params,timeout)=>pipe.call(method,params,sessionId,timeout);
  const detach=()=>pipe.call('Target.detachFromTarget',{sessionId}).catch(()=>{});
  try {
    const {frameTree:{frame}}=await call('Page.getFrameTree');
    if (!mainPage(frame.url)) throw Error('Unexpected main frame');
    const {executionContextId:contextId}=await call('Page.createIsolatedWorld',{frameId:frame.id,worldName:'ObsidianPrism.Codex'});
    if (!Number.isInteger(contextId) || !sessionId) throw Error('No isolated context');
    const evaluate=async(expression,timeout)=>{
      const {result,exceptionDetails}=await call('Runtime.evaluate',{contextId,expression,awaitPromise:true,returnByValue:true},timeout);
      if (exceptionDetails) throw Error('Renderer unavailable');
      return result.value;
    };
    if (await evaluate(bundle(initial),25000)!==true) throw Error('Prism already attached');
    return {
      next:()=>evaluate('window.prismNext()',18000),
      send:data=>evaluate(`window.prismReceive(${JSON.stringify(data)})`),
      async dispose() {
        await evaluate('window.prismDispose?.()',1000).catch(()=>{});
        await detach();
      }
    };
  } catch (error) {await detach();throw error;}
}
module.exports={Pipe,mount,mainPage};
