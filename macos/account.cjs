// Codex app-server adapter, 2026-12-22 by Xiayuxuann. GPL-3.0-only.
'use strict';
const {spawn}=require('node:child_process');
const {dirname}=require('node:path');
const {createInterface}=require('node:readline');
const {version}=require('../package.json');
const number=value=>Number.isSafeInteger(value) && value>=0?value:null;
const text=value=>typeof value==='string' && value.length<=160?value:null;
function windowInfo(w) {
  if (number(w?.usedPercent)==null) return null;
  return {used:w.usedPercent,minutes:number(w.windowDurationMins),reset:number(w.resetsAt)};
}
function snapshot(replies) {
  const result=replies[2]?.result, quota=result?.rateLimits, balance=quota?.credits;
  const limits=[], models=[];
  function add(id,q) {
    const primary=windowInfo(q?.primary),secondary=windowInfo(q?.secondary);
    if (primary || secondary) limits.push({name:text(q.limitName)||text(q.normalModelSlug)||text(id)||'Codex',primary,secondary});
  }
  for (const [id,q] of Object.entries(result?.rateLimitsByLimitId||{})) add(id,q);
  if (!limits.length) add(quota?.limitId,quota);
  for (const m of replies[3]?.result?.data||[]) {
    const name=text(m?.model);
    if (!name || m.hidden) continue;
    const levels=(m.supportedReasoningEfforts||[]).map(e=>text(e?.reasoningEffort)).filter(Boolean);
    models.push({name,label:text(m.displayName)||name,levels,normal:text(m.defaultReasoningEffort),preferred:m.isDefault===true});
  }
  const config=replies[4]?.result?.config,activity=replies[6]?.result;
  const days=(activity?.dailyUsageBuckets||[]).filter(d=>text(d?.startDate) && number(d.tokens)!=null)
    .map(d=>({date:d.startDate.slice(0,10),tokens:d.tokens})).sort((a,b)=>a.date.localeCompare(b.date)).slice(-30);
  const status=limits.length?'ok':/chatgpt authentication required/i.test(replies[2]?.error?.message)?'signIn':'unavailable';
  return {type:'usage',status,models,limits,model:text(config?.model),effort:text(config?.model_reasoning_effort),
    plan:text(quota?.planType),credits:balance?{unlimited:balance.unlimited===true,balance:text(balance.balance)}:null,
    lifetime:number(activity?.summary?.lifetimeTokens),days};
}
function modelEdits(usage,pair) {
  if (!Array.isArray(pair) || pair.length!==2 || !usage?.models?.some(m=>m.name===pair[0] && m.levels.includes(pair[1]))) return null;
  return ['model','model_reasoning_effort'].map((keyPath,i)=>({keyPath,value:pair[i],mergeStrategy:'replace'}));
}
async function account(cli,edits,signal) {
  const child=spawn(cli,['app-server','--stdio'],{cwd:dirname(cli),stdio:['pipe','pipe','ignore'],signal,timeout:18000});
  const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
  child.on('error',()=>lines.close());
  child.stdin.on('error',()=>lines.close());
  const write=msg=>child.stdin.write(JSON.stringify(msg)+'\n');
  const methods=edits?[[5,'config/batchWrite',{edits}]]:[[2,'account/rateLimits/read',{excludeResetCreditDetails:true}],
    [3,'model/list',{limit:100}],[4,'config/read',{includeLayers:false}],[6,'account/usage/read',{}]];
  const replies={}, pending=new Set([1]);
  try {
    write({id:1,method:'initialize',params:{clientInfo:{name:'obsidian_prism_codex',version}}});
    for await (const line of lines) {
      let msg;
      try {msg=JSON.parse(line);} catch {continue;}
      if (!msg || msg.method || !pending.delete(msg.id)) continue;
      if (msg.id===1) {
        if (!msg.result) break;
        write({method:'initialized'});
        for (const [id,method,params] of methods) {pending.add(id);write({id,method,params});}
      } else replies[msg.id]=msg;
      if (!pending.size) break;
    }
  } finally {
    lines.close();child.stdin.end();
    if (child.exitCode===null) {
      const timer=setTimeout(()=>child.kill(),1500);
      timer.unref();child.once('exit',()=>clearTimeout(timer));
    }
  }
  if (!edits) return snapshot(replies);
  const status=replies[5]?.result?.status;
  return {type:'saved',status:['ok','okOverridden'].includes(status)?status:'error'};
}
module.exports={account,snapshot,modelEdits};
