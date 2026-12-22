// Incremental local counters for macOS, 2026-12-22 by Xiayuxuann. GPL-3.0-only.
'use strict';
const fs=require('node:fs/promises');
const {constants,createReadStream}=require('node:fs');
const {join}=require('node:path');
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const number=n=>Number.isSafeInteger(n) && n>=0?n:null;
const zero=()=>({total:0,input:0,cached:0,output:0});
const tokens=t=>t?{total:number(t.total_tokens),input:number(t.input_tokens),cached:number(t.cached_input_tokens),output:number(t.output_tokens)}:null;
function add(to,from) {
  for (const key of Object.keys(to)) to[key]=to[key]==null || from[key]==null?null:to[key]+from[key];
}
function collect(log,event) {
  const p=event?.payload;
  if (event?.type==='turn_context') {
    log.model=typeof p?.model==='string' && p.model.length<=128?p.model:null;
    return;
  }
  if (event?.type!=='event_msg' || p?.type!=='token_count' || !p.info) return;
  const total=tokens(p.info.total_token_usage);
  log.thread={last:tokens(p.info.last_token_usage),total,window:number(p.info.model_context_window)};
  if (total?.total==null) return;
  const prev=log.prev.total<=total.total?log.prev:zero();
  log.prev=total;
  if (total.total===prev.total) return;
  const delta=zero();
  for (const key of Object.keys(delta)) delta[key]=total[key]!=null && prev[key]!=null && total[key]>=prev[key]?total[key]-prev[key]:null;
  add(log.sum,delta);
  const when=new Date(event.timestamp);
  if (!Number.isFinite(when.getTime())) return;
  const date=[when.getFullYear(),String(when.getMonth()+1).padStart(2,'0'),String(when.getDate()).padStart(2,'0')].join('-');
  const key=JSON.stringify([date,log.model]);
  if (!log.buckets.has(key)) log.buckets.set(key,zero());
  add(log.buckets.get(key),delta);
}
class ScanPaused extends Error {
  constructor(offset) {super('View changed');this.offset=offset;}
}
// Skip oversized records without keeping a whole prompt or tool response in memory.
async function lines(path,start,end,marker,visit,active) {
  if (start>=end) return start;
  const stream=createReadStream(path,{start,end:end-1,flags:constants.O_RDONLY|(constants.O_NOFOLLOW||0)});
  let offset=start,tail=Buffer.alloc(0),skip=false,complete=start;
  for await (const chunk of stream) {
    if (!active()) throw new ScanPaused(complete);
    let pos=0;
    while (pos<chunk.length) {
      const newline=chunk.indexOf(10,pos);
      const part=chunk.subarray(pos,newline<0?chunk.length:newline);
      if (part.length+tail.length>131072) skip=true;
      if (!skip) {
        const row=tail.length?Buffer.concat([tail,part]):part;
        if (newline<0) tail=row;
        else if (marker.some(key=>row.includes(key))) {
          let event;
          try {event=JSON.parse(row.toString());} catch {}
          if (event) visit(event);
        }
      }
      if (newline<0) break;
      tail=chunk.subarray(0,0);skip=false;pos=newline+1;complete=offset+pos;
    }
    offset+=chunk.length;
  }
  return complete;
}
class Usage {
  files=new Map();
  logs=new Map();
  refreshAt=0;
  constructor(root) {this.root=root;}
  async refresh(active) {
    const index=join(this.root,'session_index.jsonl'), base=join(this.root,'sessions');
    const info=await fs.lstat(index);
    if (!info.isFile() || !(await fs.lstat(base)).isDirectory()) throw Error('Unavailable index');
    const signature=info.size+':'+info.mtimeMs;
    if (signature===this.signature && Date.now()<this.refreshAt) return;
    const ids=new Set(),files=new Map();
    await lines(index,0,info.size,['"id"'],row=>{if (uuid.test(row.id)) ids.add(row.id);},active);
    async function walk(dir,depth) {
      for (const file of await fs.readdir(dir,{withFileTypes:true})) {
        if (!active()) throw Error('View changed');
        const path=join(dir,file.name);
        if (depth<3) {
          if (file.isDirectory() && (depth===0?/^\d{4}$/:/^\d{2}$/).test(file.name)) await walk(path,depth+1);
        } else if (file.isFile() && file.name.startsWith('rollout-') && file.name.endsWith('.jsonl')) {
          const id=file.name.slice(-42,-6);
          if (ids.has(id)) files.set(id,path);
        }
      }
    }
    await walk(base,0);
    this.files=files;this.signature=signature;this.refreshAt=Date.now()+30000;
  }
  async scan(file,info,active) {
    let log=this.logs.get(file);
    if (!log || log.ino!==info.ino || info.size<log.size || (log.paused && info.size!==log.size) ||
        (info.size===log.size && info.mtimeMs!==log.stamp))
      log={ino:info.ino,offset:0,prev:zero(),sum:zero(),model:null,buckets:new Map()};
    if (log.paused || log.size!==info.size) {
      this.logs.delete(file);
      try {
        log.offset=await lines(file,log.offset,info.size,['"token_count"','"turn_context"'],row=>collect(log,row),active);
        log.paused=false;
      } catch (error) {
        if (!(error instanceof ScanPaused)) throw error;
        log.offset=error.offset;
        log.paused=true;
      }
      log.size=info.size;log.stamp=info.mtimeMs;
      this.logs.set(file,log);
    }
    return log;
  }
  // A cold thread needs only the last sample. Do not populate the Home history
  // cache with partial totals or reread a long conversation on every poll.
  async thread(file,info,active) {
    const prior=this.latest;
    const same=prior?.file===file && prior.ino===info.ino;
    if (same && prior.size===info.size && prior.stamp===info.mtimeMs) return prior.thread;
    const append=same && info.size>prior.size;
    const log={prev:zero(),sum:zero(),buckets:new Map(),thread:append?prior.thread:null};
    const start=append?prior.offset:Math.max(0,info.size-1024*1024);
    const offset=await lines(file,start,info.size,['"token_count"'],row=>collect(log,row),active);
    this.latest={file,ino:info.ino,size:info.size,stamp:info.mtimeMs,offset,thread:log.thread};
    return log.thread;
  }
  async read(view,active=()=>true) {
    if (!view.home && !uuid.test(view.id)) return null;
    await this.refresh(active);
    if (!view.home) {
      const file=this.files.get(view.id);
      if (!file) return null;
      const info=await fs.lstat(file);
      return info.isFile()?this.thread(file,info,active):null;
    }
    const files=[];
    for (const file of this.files.values()) {
      if (!active()) return null;
      const info=await fs.lstat(file).catch(()=>null);
      if (info?.isFile()) files.push({file,info});
    }
    if (!active()) return null;
    const recent=files.sort((a,b)=>b.info.mtimeMs-a.info.mtimeMs).slice(0,100);
    if (this.overview && recent.length===this.logs.size && recent.every(({file,info})=>{
      const log=this.logs.get(file);
      return log && !log.paused && log.ino===info.ino && log.size===info.size && log.stamp===info.mtimeMs;
    })) return this.overview;
    this.overview=null;
    const keep=new Set(recent.map(item=>item.file));
    for (const file of this.logs.keys()) if (!keep.has(file)) this.logs.delete(file);
    const totals=zero(),daily=new Map();
    let count=0;
    for (const {file,info} of recent) {
      if (!active()) return null;
      const log=await this.scan(file,info,active).catch(()=>null);
      if (log?.paused) return null;
      if (!log?.sum.total) continue;
      count++;add(totals,log.sum);
      for (const [key,value] of log.buckets) {
        if (!daily.has(key)) daily.set(key,zero());
        add(daily.get(key),value);
      }
    }
    const days=Array.from(daily,([key,{total,...detail}])=>{
      const [date,model]=JSON.parse(key);return {date,model,tokens:total,...detail};
    });
    if (!active() || !count) return null;
    this.overview={count,totals,days};
    return this.overview;
  }
}
module.exports={Usage};
