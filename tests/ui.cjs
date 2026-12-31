// Codex UI tests modified 2026-12-31 by Xiayuxuann. GPL-3.0-only.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const {mkdirSync}=require('node:fs');
const base=pathToFileURL(resolve('ui/index.html')).href;
async function checkSettingWork(browser) {
  const page=await browser.newPage({viewport:{width:1024,height:720},colorScheme:'dark'});
  await page.goto(base);
  const result=await page.evaluate(async()=>{
    toggle(true);
    const slider=main.querySelector('[data-pref=ambient] input');
    const original=Storage.prototype.setItem,layout=locate,refresh=refreshStudio;
    let writes=0,layouts=0,refreshes=0;
    Storage.prototype.setItem=function(k,v){if(k===key) writes++;return original.call(this,k,v);};
    locate=(...a)=>{layouts++;return layout(...a);};
    refreshStudio=()=>{refreshes++;return refresh();};
    try {
      for (let i=1;i<=80;i++) {
        slider.value=i;
        slider.dispatchEvent(new Event('input'));
      }
      const preview=prefs.ambient;
      await new Promise(r=>setTimeout(r,260));
      const samples={writes,layouts,refreshes,preview,persisted:JSON.parse(localStorage.getItem(key)).ambient};
      const buttons=[...main.querySelectorAll('.swatch')];
      buttons[2].focus();buttons[2].click();
      samples.retained=buttons.filter(n=>n.isConnected).length;
      samples.selected=shadow.activeElement===buttons[2] && buttons[2].getAttribute('aria-pressed')==='true';
      main.scrollTop=80;
      const scroll=main.scrollTop;
      update('tint',9);
      toggle(false);
      samples.closed=main.querySelectorAll('*').length;
      samples.savedOnClose=JSON.parse(localStorage.getItem(key)).tint;
      toggle(true);
      samples.restored=main.scrollTop===scroll && main.querySelector('[data-pref=tint] input').value==='9';
      return samples;
    } finally {Storage.prototype.setItem=original;locate=layout;refreshStudio=refresh;}
  });
  console.log('80 slider inputs, accent and close:',result);
  assert.deepEqual(result,{writes:1,layouts:0,refreshes:0,preview:80,persisted:80,retained:6,selected:true,closed:0,savedOnClose:9,restored:true});
  await page.close();
}
async function checkPacing(browser) {
  const page=await browser.newPage({viewport:{width:520,height:340}});
  await page.goto(base);
  const samples=await page.evaluate(()=>{
    // Drive the real paint loop with deterministic display callbacks. Exclude GPU time.
    let time=performance.now()+1500,count=0;
    field.draw=()=>count++;
    glow.draw=()=>{};
    prefs.fps=60;
    until=time+20000;
    cancelAnimationFrame(frame);
    const sample=(hz,seconds=1)=>{
      count=0;
      for (let i=0;i<hz*seconds;i++) {
        time+=1000/hz;
        paint(time);
        cancelAnimationFrame(frame);
      }
      return count;
    };
    const smooth=sample(144);
    sample(30,2);
    const underLoad=sample(30);
    sample(144,4);
    const restored=sample(144);
    prefs.adaptive=false;
    const fixed=sample(30,2);
    prefs.fps=15;
    const capped=sample(165);
    prefs.fps=240;prefs.adaptive=true;
    sample(240);
    const high=sample(240);
    return {smooth,underLoad,restored,fixed,capped,high};
  });
  console.log('Effect draws under simulated refresh changes:',samples);
  assert.ok(Math.abs(samples.smooth-60)<=1 && Math.abs(samples.restored-60)<=1,'Avoid drift and recover on high refresh displays');
  assert.ok(samples.underLoad>=12 && samples.underLoad<=20,'Yield after sustained slow frames');
  assert.ok(samples.fixed>=59,'Respect manual pacing');
  assert.ok(Math.abs(samples.capped-15)<=1,'Respect the selected ceiling');
  assert.ok(samples.high>=239,'Allow native 240 Hz callbacks when selected');
  await page.close();
}
async function checkAmbient(browser) {
  const page=await browser.newPage({viewport:{width:1040,height:720},colorScheme:'dark'});
  await page.goto(base);
  const state=await page.evaluate(()=>{
    const rect=$('horizon').getBoundingClientRect();
    return [rect.height/pane.h,rect.bottom,pane.y+pane.h];
  });
  assert.ok(Math.abs(state[0]-.32)<.002,'The original conversation glow occupies the bottom 32%');
  assert.equal(state[1],state[2]);
  const result=await page.evaluate(()=>{
    const calls=[];
    for (const name of ['skimmer','disturb']) {
      const draw=waves[name];
      waves[name]=(...args)=>{calls.push(name);draw(...args);};
    }
    motion(123,121);motion(124,122);
    const tracked=pointer.x===124 && pointer.y===122-pane.y;
    const slow=calls.length;
    pointer.sampleAt-=25;
    motion(392,182);
    motion(415,152,true);
    return {tracked,slow,calls};
  });
  assert.deepEqual(result,{tracked:true,slow:0,calls:['skimmer','disturb']});
  await page.waitForFunction(()=>glow.getExtendedState().spectrum==='default');
  await page.evaluate(()=>update('darkAuraStyle','neon'));
  await page.waitForFunction(()=>glow.getExtendedState().spectrum==='neon',null,{timeout:1500});
  await page.evaluate(()=>update('accent','iris'));
  await page.waitForFunction(()=>glow.getExtendedState().spectrum==='iris',null,{timeout:1500});
  await page.evaluate(()=>update('accent','default'));
  await page.evaluate(()=>update('theme','charcoal'));
  await page.waitForFunction(()=>glow.getExtendedState().spectrum==='warm');
  await page.evaluate(()=>{
    window.glyphFrames=0;
    const draw=field.draw;
    field.draw=(...args)=>{window.glyphFrames++;return draw(...args)};
    syncRun(true,false);
  });
  await page.waitForFunction(()=>window.glyphFrames>0);
  const frozen=await page.evaluate(()=>window.glyphFrames);
  await page.mouse.move(540,280);
  await page.mouse.click(530,245);
  await page.waitForTimeout(310);
  assert.equal(await page.evaluate(()=>window.glyphFrames),frozen,'Streaming should only animate the bottom glow');
  assert.ok(await page.evaluate(()=>stage.getLayoutSnapshot().actors.some(a=>a.pose==='write')),'A worker writes during generation');
  await page.evaluate(()=>syncRun(false,false));
  assert.ok(await page.evaluate(()=>stage.getLayoutSnapshot().actors.every(a=>a.pose!=='write')),'No stale work pose');
  await page.waitForFunction(n=>window.glyphFrames>n,frozen,{timeout:1500});
  await page.evaluate(()=>update('convRipple','off'));
  assert.equal(await page.evaluate(()=>!!glow && !field && $('waves').hidden),true);
  await page.evaluate(()=>update('convRipple','medium'));
  await page.evaluate(()=>update('ambient',0));
  assert.ok(await page.evaluate(()=>!field && !glow && !frame && $('waves').width===1));
  await page.evaluate(()=>update('ambient',100));
  await page.waitForFunction(()=>field && glow && $('waves').width>1);
  await page.evaluate(()=>update('motion',false));
  await page.waitForFunction(()=>!frame && !auraTimer);
  await page.close();
  console.log('PASS Ambient: original conversation bounds, palette, skimmer, click and zero-cost pause');
}
async function checkCompanions(browser) {
  const page=await browser.newPage({viewport:{width:1090,height:740}});
  page.setDefaultTimeout(4000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base);
  await page.locator('#prism').click();
  await page.locator('.rail-btn[data-icon=mascot]').click();
  const lead=page.locator('[data-pref=taskLead] select');
  assert.equal(await lead.count(),1,'Select a task lead from the active companions');
  assert.equal(await lead.inputValue(),'auto');
  const actors=await page.evaluateHandle(()=>Array.from(pets.querySelectorAll('.ag-v2-mascot-canvas')));
  await lead.selectOption('whale');
  assert.ok(await actors.evaluate(list=>list.length===4 && list.every(c=>c.isConnected)),'Reuse all actor canvases on handoff');
  const deepy=page.locator('.pet-options button[aria-label=Deepy]');
  await deepy.click();
  assert.equal(await lead.locator('option:checked').innerText(),'自动');
  assert.equal(await page.evaluate(()=>prefs.taskLead),'whale','Remember an absent leader');
  await deepy.click();
  assert.equal(await lead.inputValue(),'whale');
  await page.locator('[data-pref=winter] button').click();
  const flakes=page.locator('[data-pref=typingSnow] [role=switch]');
  assert.equal(await flakes.getAttribute('aria-checked'),'true');
  assert.ok(await page.evaluate(()=>{typing(true);return snowfall.getStatus().particleCount>0;}));
  await flakes.click();
  assert.deepEqual(await page.evaluate(()=>[prefs.winter,!!snowfall,$('snow').childElementCount,!!stage]),[true,false,1,true]);
  await page.reload();
  const writing=async name=>{
    await page.evaluate(()=>syncRun(true,false));
    await page.waitForFunction(name=>stage.getLayoutSnapshot().actors.filter(a=>a.pose==='write').map(a=>a.id).join()===name,name);
  };
  assert.deepEqual(await page.evaluate(()=>[prefs.taskLead,prefs.winter,prefs.typingSnow,!!snowfall]),['whale',true,false,false]);
  await writing('whale');
  await page.evaluate(()=>update('roster','crab'));
  await writing('cat');
  await page.evaluate(()=>update('roster','quad'));
  await writing('whale');
  await page.evaluate(()=>{syncRun(false,true);update('typingSnow',true);});
  assert.ok(await page.evaluate(()=>{typing(true);return snowfall.getStatus().particleCount>0;}));
  await page.evaluate(()=>update('typing',false));
  assert.equal(await page.evaluate(()=>!!snowfall),false,'No snow engine when typing reactions are off');
  assert.deepEqual(errors,[]);
  console.log('PASS Companions: live task lead, fallback, persistence, canvas reuse and independent snow lifetime');
  await page.close();
}
async function checkWinter(browser) {
  const page=await browser.newPage({viewport:{width:1280,height:760},reducedMotion:'reduce'});
  await page.addInitScript(()=>localStorage.setItem('prism.codex.v1',JSON.stringify({roster:'quad-minis',winter:false})));
  await page.goto(base);
  await page.locator('#prism').click();
  await page.locator('.rail-btn[data-icon=mascot]').click();
  const read=()=>page.evaluate(()=>{
    const canvases=[...pets.querySelectorAll('.ag-v2-mascot-canvas,.ag-v2-mini-crab-canvas'),...shadow.querySelectorAll('.pet-options canvas')];
    // Habitat lighting changes colors between frames. Compare the silhouette and scarf pixels.
    return canvases.map(c=>{
      const {data}=c.getContext('2d').getImageData(0,0,c.width,c.height);
      let area=0,scarf=0;
      for(let j=0;j<data.length;j+=4){
        if(data[j+3]!==255)continue;
        area++;
        const rgb=(data[j]<<16)+(data[j+1]<<8)+data[j+2];
        if([0xef4057,0x2da897,0x9263de].includes(rgb))scarf++;
      }
      return {area,scarf,id:c.parentNode.dataset.mascotId || c.parentNode.getAttribute('aria-label')};
    });
  });
  const before=await read();
  assert.equal(before.length,11);
  const toggle=()=>page.locator('[data-pref=winter] button').click();
  await toggle();
  const after=await read();
  assert.equal(after.length,before.length);
  after.forEach((pixels,i)=>assert.ok(pixels.area>before[i].area,`Missing outfit on canvas ${i}`));
  assert.equal(after.filter(p=>p.scarf>0).length,3);
  assert.ok(await page.locator('#snow').isHidden());
  const outfits=page.locator('[data-pref=outfits] input');
  assert.equal(await outfits.count(),5,'Four outfits and one mini group');
  await outfits.nth(1).uncheck();
  const mixed=await read();
  const removed=mixed.filter((item,i)=>item.area===before[i].area);
  assert.deepEqual(removed.map(item=>item.id),['cat','小紫猫'],'Only Cat and its Dock preview remove their outfits');
  mixed.forEach((item,i)=>assert.equal(item.area,removed.includes(item)?before[i].area:after[i].area));
  await outfits.last().uncheck();
  assert.equal((await read()).filter(p=>p.scarf>0).length,0);
  await toggle();await toggle();
  assert.equal(await outfits.nth(1).isChecked(),false,'Keep individual choices across the master toggle');
  assert.equal(await outfits.last().isChecked(),false);
  await page.screenshot({path:'build/wardrobe.png'});
  await toggle();
  const restored=await read();
  assert.deepEqual(restored,before);
  console.log('PASS Winter: four actors, three minis and four Dock previews redraw immediately under reduced motion');
  await page.close();
}
async function checkGravity(browser) {
  const page=await browser.newPage({viewport:{width:1024,height:768}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  // On startup with winter enabled the rig used to retain a disposed snow frame callback.
  await page.addInitScript(()=>localStorage.setItem('prism.codex.v1',JSON.stringify({winter:true,roster:'r:k1'})));
  await page.goto(base);
  await page.waitForTimeout(400);
  await page.evaluate(()=>update('winter',false));
  const pet=page.locator('.ag-v2-mascot-actor').first();
  const {x,y}=await pet.boundingBox();
  await page.mouse.move(x+48,y+48);
  await page.mouse.down();
  await page.mouse.move(x+48,y-107,{steps:8});
  await page.waitForTimeout(90);
  const held=(await pet.boundingBox()).y;
  assert.ok(held<y-120);
  await page.mouse.up();
  await page.waitForFunction(({held,y})=>{
    const pos=document.querySelector('.ag-v2-mascot-actor').getBoundingClientRect().y;
    return pos>held+4 && pos<y-4;
  },{held,y},{timeout:1800});
  await page.waitForFunction(y=>Math.abs(document.querySelector('.ag-v2-mascot-actor').getBoundingClientRect().y-y)<2,y,{timeout:2500});
  assert.deepEqual(errors,[]);
  console.log('PASS Gravity: winter on at startup, disable, drag, fall and land');
  await page.close();
}
async function checkResize(browser) {
  const page=await browser.newPage({viewport:{width:1480,height:940},deviceScaleFactor:1.25});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const start=window.setInterval,stop=window.clearInterval;
    window.polls=new Set();
    window.setInterval=(fn,ms,...args)=>{
      const handle=start(fn,ms,...args);
      if (ms===30000) polls.add(handle);
      return handle;
    };
    window.clearInterval=id=>{polls.delete(id);stop(id);};
    const webview=window.chrome.webview=new EventTarget();
    webview.postMessage=()=>{};
    window.fromHost=data=>webview.dispatchEvent(new MessageEvent('message',{data}));
  });
  await page.goto(base);
  await page.evaluate(()=>{
    fromHost({type:'active',value:true});
    window.original={type:'layout',revision:3,viewport:{w:1480,h:940},thread:{x:260,y:72,w:1040,h:868},
      box:{x:450,y:824,w:660,h:96},composer:{x:460,y:835,w:640,h:43},footer:{x:550,y:884,w:400,h:26}};
    fromHost(original);
    fromHost({type:'stats',revision:3,stats:{last:{total:1500,cached:100,input:1000},window:3000}});
  });
  // Resize while the native accessibility query is still in flight. Keep both side rails clear.
  const frames=[];
  for (const [width,height] of [[1780,1120],[1460,910],[1280,830],[1050,740],[940,650],[1160,790],[1620,990],[1480,940]]) {
    await page.setViewportSize({width,height});
    frames.push(await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
      const lightBox=light.getBoundingClientRect(), actors=pets.getBoundingClientRect(), bar=meter.getBoundingClientRect();
      const cx=(innerWidth+260-180)/2;
      resolve({left:lightBox.left,right:innerWidth-lightBox.right,bottom:innerHeight-lightBox.bottom,
        gap:innerHeight-actors.bottom,drift:Math.abs(actors.left+actors.width/2-cx),meterGap:innerHeight-bar.top,
        inside:bar.left>=260 && bar.right<=innerWidth-180,context:contextFill()});
    }))));
  }
  const maxError=Math.max(...frames.map(f=>Math.max(Math.abs(f.gap-118),Math.abs(f.meterGap-56),f.drift,Math.abs(f.right-180))));
  console.log(`Resize: ${frames.length} frames before next host measurement, maximum anchor error ${maxError}px`);
  assert.ok(maxError<=1,JSON.stringify(frames));
  assert.ok(frames.every(f=>f.inside && f.context===.5 && f.left===260 && f.bottom===0));
  await page.setViewportSize({width:1680,height:1080});
  await page.evaluate(()=>fromHost({...original,viewport:{w:1680,h:1080},thread:{x:300,y:72,w:1380,h:1008},
    box:{x:660,y:950,w:660,h:110},composer:{x:670,y:962,w:640,h:50},footer:{x:750,y:1020,w:420,h:26}}));
  await page.waitForFunction(()=>app.dataset.agCsResizing==='0' && pane.w===1380,null,{timeout:2500});
  const buffer=await page.locator('#waves').evaluate(c=>[c.width,c.height]);
  const glowPixels=await page.locator('#horizon').evaluate(c=>c.width*c.height);
  assert.ok(glowPixels>100000 && glowPixels<=232000,`Unexpected glow budget: ${glowPixels}`);
  assert.ok(Math.abs(buffer[0]*buffer[1]-1500000)<2000);
  assert.ok(Math.abs(buffer[0]/buffer[1]-1380/1008)<.003);
  assert.equal((await page.locator('#companions').boundingBox()).y,864);
  // A WebGL surface can return after the animation scheduler has gone to sleep.
  await page.waitForFunction(()=>!frame);
  const resumed=await page.evaluate(async()=>{
    let draws=0;
    const render=field.draw;
    field.draw=(...args)=>{draws++;return render(...args);};
    $('waves').dispatchEvent(new Event(field.mode==='webgl2'?'webglcontextrestored':'contextrestored'));
    await new Promise(resolve=>setTimeout(resolve,180));
    field.draw=render;
    return draws;
  });
  assert.ok(resumed>0,'Restoring a lost canvas must redraw even without a click');
  const paused=await page.evaluate(async()=>{
    fromHost({type:'active',value:false,hidden:false});
    let draws=0;
    const render=field.draw;
    field.draw=(...args)=>{draws++;return render(...args);};
    $('waves').dispatchEvent(new Event(field.mode==='webgl2'?'webglcontextrestored':'contextrestored'));
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    field.draw=render;
    const {timerPaused,vramReclaimed}=stage.getLayoutSnapshot().perf;
    const result=[draws,!!frame,!!auraTimer,timerPaused,vramReclaimed];
    fromHost({type:'active',value:true});
    return result;
  });
  assert.deepEqual(paused,[1,false,false,true,false],'Pause the rig without discarding visible sprites');
  const resume=await page.evaluate(async()=>{
    meter.click();
    const engine=contextVial.engine;
    const step=engine.step,frames=[];
    engine.step=dt=>{frames.push(dt);return step(dt);};
    const tick=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const timers=[polls.size];
    engine.agitate();
    fromHost({type:'active',value:false,hidden:true});
    timers.push(polls.size);
    const cancelled=!vialFrame;
    await tick();
    const asleep=frames.length;
    fromHost({type:'active',value:true});
    fromHost({type:'active',value:true});
    timers.push(polls.size);
    await tick();
    const awake=frames.length>asleep && engine===contextVial.engine;
    closeTelemetry();
    toggle(true);timers.push(polls.size);
    toggle(false);timers.push(polls.size);
    return {cancelled,asleep,awake,timers};
  });
  console.log('Vial and dashboard sleep:',resume);
  assert.deepEqual(resume,{cancelled:true,asleep:0,awake:true,timers:[1,0,1,0,1]},'Resume a paused vial and poll only while the dashboard or meter is visible');
  await page.evaluate(()=>fromHost({...original,revision:4,home:true,viewport:{w:1680,h:1080},thread:{x:300,y:72,w:1380,h:1008},
    composer:{x:670,y:558,w:640,h:36},box:{x:660,y:546,w:660,h:96},footer:null}));
  await page.setViewportSize({width:1480,height:880});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
  assert.equal((await page.locator('#companions').boundingBox()).y,360);
  assert.ok(await page.locator('#studio').isVisible());
  await page.evaluate(()=>{
    update('pause',false);
    fromHost({type:'active',value:false,hidden:true});
  });
  assert.deepEqual(await page.evaluate(()=>[!!frame,stage.getLayoutSnapshot().perf.timerPaused]),[false,true]);
  await page.waitForFunction(()=>!field && !glow && $('waves').width===1,null,{timeout:4200});
  await page.evaluate(()=>fromHost({type:'active',value:true}));
  await page.waitForFunction(()=>field && glow && $('waves').width>1 && !stage.getLayoutSnapshot().perf.timerPaused);
  await page.evaluate(()=>{
    fromHost({type:'active',value:true});
    fromHost({type:'layout',revision:5,thread:null});
  });
  assert.deepEqual(await page.evaluate(()=>[!!frame,stage.getLayoutSnapshot().perf.timerPaused]),[false,true]);
  await page.waitForFunction(()=>!field && !glow && $('waves').width===1 && $('horizon').height===1,null,{timeout:5000});
  await page.evaluate(()=>fromHost(original));
  await page.waitForFunction(()=>field && glow && $('waves').width===1300 && !stage.getLayoutSnapshot().perf.timerPaused);
  await page.evaluate(()=>update('habitat','lamp'));
  const lamp=page.locator('.ag-v2-habitat-prop[data-habitat-light]');
  const phase=await lamp.evaluate(el=>getComputedStyle(el,'::before').opacity);
  assert.equal(await lamp.evaluate(el=>getComputedStyle(el,'::before').animationPlayState),'paused');
  await page.waitForFunction(old=>getComputedStyle(pets.querySelector('.ag-v2-habitat-prop'),'::before').opacity!==old,phase,{timeout:1600});
  assert.deepEqual(errors,[]);
  await page.close();
}
async function checkUsageRecovery(browser) {
  const page=await browser.newPage({viewport:{width:1380,height:900},deviceScaleFactor:1.5});
  page.setDefaultTimeout(4000);
  await page.clock.install();
  await page.addInitScript(()=>{
    localStorage.setItem('prism.codex.v1',JSON.stringify({hideAI:true,dashboard:true,meter:true,localStats:true,accent:'iris'}));
    const webview=window.chrome.webview=new EventTarget();
    window.events=[];
    webview.postMessage=m=>events.push(m);
    window.fromHost=data=>webview.dispatchEvent(new MessageEvent('message',{data}));
  });
  await page.goto(base);
  await page.evaluate(()=>{
    fromHost({type:'active',value:true});
    window.homeLayout={type:'layout',home:true,thread:{x:280,y:60,w:1100,h:840},composer:{x:510,y:510,w:640,h:36}};
    fromHost({...homeLayout,revision:1});
  });
  assert.deepEqual(await page.evaluate(()=>[studio.hidden,events.includes('stats:off'),events.includes('usage')]),[true,true,false]);
  await page.locator('#prism').click();
  const ai=page.locator('.rail-btn[data-icon=ai]');
  assert.ok(await ai.isVisible(),'The AI tab must remain reachable when usage is disabled');
  await ai.click();
  const enable=page.locator('[data-pref=hideAI] [role=switch]');
  assert.equal(await enable.getAttribute('aria-checked'),'false');
  assert.match(await enable.getAttribute('aria-label'),/看板.*试管/);
  assert.equal(await page.evaluate(()=>events.includes('usage')),false);
  await enable.click();
  assert.equal(await enable.getAttribute('aria-checked'),'true');
  for (const name of ['meterQuota','meterCache','meterSpeed']) {
    const control=page.locator(`[data-pref=${name}] [role=switch]`);
    assert.equal(await control.getAttribute('aria-checked'),'true');
    await control.click();
    assert.equal(await control.getAttribute('aria-checked'),'false');
  }
  await page.locator('[data-pref=cacheScope] select').selectOption('session');
  assert.deepEqual(await page.evaluate(()=>{
    const {meterQuota,meterCache,meterSpeed,cacheScope}=JSON.parse(localStorage.getItem('prism.codex.v1'));
    return [meterQuota,meterCache,meterSpeed,cacheScope];
  }),[false,false,false,'session']);
  await page.locator('#prism').click();
  assert.deepEqual(await page.evaluate(()=>[prefs.accent,events.includes('stats:on'),events.includes('usage')]),['iris',true,true]);
  await page.evaluate(()=>{
    fromHost({type:'usage',status:'signIn',limits:[]});
    fromHost({...homeLayout,revision:2});
    fromHost({type:'stats',revision:2,stats:{count:1,days:[{date:localDate(new Date()),model:'Test',input:200,cached:100,output:18,tokens:218}]}});
  });
  assert.equal(await page.locator('.daily-cell').count(),182);
  assert.match(await page.locator('#studio').innerText(),/218[\s\S]*ChatGPT/);
  const legend=()=>page.locator('.daily-legend i').evaluateAll(items=>items.map(el=>getComputedStyle(el).backgroundColor));
  const peak=page.locator('.daily-cell[data-level="4"]');
  await page.evaluate(()=>update('theme','obsidian'));
  const iris=await legend();
  assert.equal(new Set(iris).size,5,'The heatmap must distinguish empty days and four usage levels');
  assert.equal(iris[4],'rgb(188, 155, 255)');
  await peak.hover();
  assert.equal(await peak.evaluate(el=>getComputedStyle(el).backgroundColor),iris[4]);
  await page.evaluate(()=>update('accent','amber'));
  const amber=await legend();
  assert.equal(amber[0],iris[0]);
  assert.ok(amber.slice(1).every((color,i)=>color!==iris[i+1]));
  assert.equal(await peak.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(239, 181, 101)');
  await page.evaluate(()=>update('theme','crystal'));
  assert.equal(await peak.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(150, 88, 23)');
  const reuse=await page.evaluate(()=>{
    const days=[...studio.querySelectorAll('.daily-cell')];
    const today=days.at(-1),yesterday=days.at(-2);
    const retained=()=>days.filter(cell=>cell.isConnected).length;
    today.focus();today.click();
    const clicked=retained();
    fromHost({type:'active',value:false});fromHost({type:'active',value:true});
    const focused=retained();
    const obs=new MutationObserver(()=>{});
    obs.observe(studio.querySelector('.daily'),{subtree:true,attributes:true});
    fromHost({type:'stats',revision:2,stats:{count:2,days:[
      {date:yesterday.dataset.day,model:'Small',tokens:100},
      {date:today.dataset.day,model:'Large',tokens:400}
    ]}});
    const touched=new Set(obs.takeRecords().map(r=>r.target)).size;obs.disconnect();
    const updated=retained();
    const result={clicked,focused,updated,touched,focus:document.activeElement===today,
      selected:today.getAttribute('aria-pressed'),total:studio.querySelector('.metric b').textContent,
      level:yesterday.dataset.level,enabled:!yesterday.disabled,title:today.title.includes('Large')};
    yesterday.click();
    result.next=studio.querySelector('.metric b').textContent;
    result.previous=today.getAttribute('aria-pressed');
    studio.querySelector('.clear-day')?.click();
    result.cleared=studio.querySelector('.metric b').textContent;
    return result;
  });
  console.log('Heatmap reuse:',reuse);
  assert.deepEqual(reuse,{clicked:182,focused:182,updated:182,touched:2,focus:true,selected:'true',
    total:'400',level:'2',enabled:true,title:true,next:'100',previous:'false',cleared:'500'});
  const summary=await page.evaluate(()=>{
    const today=studio.querySelector('.daily-cell:last-child'), yesterday=today.previousElementSibling;
    today.click();
    const stable=[...studio.querySelectorAll('.metric b,.share-row progress,.clear-day')];
    yesterday.click();
    const share=studio.querySelector('.share-row');
    const switched={retained:stable.filter(n=>n.isConnected).length,model:share.querySelector('span').textContent,
      label:share.querySelector('progress').getAttribute('aria-label'),date:studio.querySelector('.clear-day').title,
      title:studio.querySelector('.metric').title,rows:studio.querySelectorAll('.share-row').length};
    fromHost({type:'usage',status:'ok',model:'New',plan:'Pro',limits:[{name:'New',primary:{used:30,minutes:300}}]});
    switched.quota=studio.querySelector('.quota-window progress').value;
    switched.selected=yesterday.getAttribute('aria-pressed');
    switched.intro=studio.querySelector('.studio-intro strong').textContent;
    fromHost({type:'usage',status:'signIn',limits:[]});
    switched.unavailable=!studio.querySelector('.quota-group');
    studio.querySelector('.clear-day').click();
    switched.shares=[...studio.querySelectorAll('.share-row progress')].map(p=>p.value);
    return switched;
  });
  assert.deepEqual(summary,{retained:6,model:'Small',label:'Small',date:(await page.locator('.daily-cell').nth(-2).getAttribute('data-day')).slice(5)+' ×',
    title:'100',rows:1,quota:70,selected:'true',intro:'New',unavailable:true,shares:[.8,.2]});
  const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);
  await page.clock.setFixedTime(tomorrow);
  await page.evaluate(()=>{lastRequest=Date.now();});
  await page.clock.fastForward(30000);
  assert.equal(await page.evaluate(()=>usage.status),'signIn','Rolling over the calendar must respect account cooldown');
  assert.equal(await page.locator('.daily-cell').last().getAttribute('data-day'),await page.evaluate(()=>localDate(new Date())));
  assert.ok(await page.locator('.daily-cell').last().isDisabled(),'Start tomorrow with an empty cell');
  await page.clock.setFixedTime(new Date());
  await page.evaluate(()=>{
    fromHost({...homeLayout,revision:3,home:false,composer:{x:510,y:806,w:640,h:32}});
    fromHost({type:'stats',revision:3,stats:{last:{input:200,cached:100,total:218},window:1000}});
  });
  assert.equal(await page.locator('#studio .daily-cell').count(),0,'Release the home view when entering a conversation');
  assert.equal(await page.evaluate(()=>{
    lastRequest=Date.now()-130000;
    readUsage();
    return usage.status;
  }),'signIn','Do not repeatedly start app-server for a signed-out account');
  await page.locator('#meter').click();
  assert.ok(await page.locator('#telemetry').isVisible());
  assert.equal(await page.evaluate(()=>contextVial.engine.getDebugState().rendererMode),'2d');
  assert.ok(await page.locator('.context-vial').evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v)));
  const resizeVial=await page.evaluate(()=>[280,900].map(w=>{
    fromHost({type:'layout',revision:3,home:false,thread:{x:280,y:60,w,h:840},composer:{x:300,y:806,w:w-40,h:32}});
    return [!telemetry.hidden,vials.length,!!telemetry.querySelector('.context-vial')];
  }));
  assert.deepEqual(resizeVial,[[true,0,false],[true,1,true]],'Adapt the open vial immediately, without waiting for another usage sample');
  await page.evaluate(()=>readUsage(true));
  assert.equal(await page.evaluate(()=>usage.status),'loading','Manual refresh must still work');
  const playback=await page.evaluate(()=>{
    const video=document.createElement('video');
    $('wall').append(video);
    prefs.wallpaper=true;
    let paused=true;
    Object.defineProperty(video,'paused',{get:()=>paused});
    video.play=async()=>{paused=false;};video.pause=()=>{paused=true;};
    const sample=opacity=>{update('opacity',opacity);return paused;};
    return [sample(14),sample(0),sample(20)];
  });
  assert.deepEqual(playback,[false,true,false],'Do not play a fully transparent wallpaper');
  await page.close();
  console.log('PASS Usage recovery: opt-in, heatmap without account quota and lightweight vial');
}
async function checkTheme(browser) {
  const page=await browser.newPage({viewport:{width:1024,height:720},colorScheme:'dark'});
  await page.addInitScript(()=>{
    const bridge=window.chrome.webview=new EventTarget();
    window.writes=[];
    bridge.postMessage=m=>{if (m.startsWith('theme:')) writes.push(m);};
  });
  await page.goto(base);
  await page.evaluate(()=>{toggle(true);window.paletteBefore=main.querySelector('.palette');});
  const chosen=page.locator('.theme:nth-child(3)');
  await chosen.click();
  assert.ok(await page.evaluate(()=>paletteBefore===main.querySelector('.palette')),'reuse theme buttons');
  assert.equal(await chosen.getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('.head-btn[data-icon=sun]').count(),1);
  await page.evaluate(()=>{applyTheme('charcoal');applyTheme('alabaster');applyTheme('alabaster');});
  await page.waitForTimeout(220);
  assert.deepEqual(await page.evaluate(()=>writes),['theme:alabaster']);
  await page.evaluate(()=>bridge.dispatchEvent(new MessageEvent('message',{data:{type:'themeSaved',theme:'alabaster',status:'error'}})));
  assert.ok(await page.evaluate(()=>prefs.theme==='auto' && dark && paletteBefore===main.querySelector('.palette')));
  await page.close();
  console.log('PASS Theme: preserve Dock DOM, coalesce repeated choices and restore after failed save');
}
async function checkUpdates(browser) {
  const page=await browser.newPage({viewport:{width:980,height:720},colorScheme:'dark'});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    window.events=[];
    const webview=window.chrome.webview=new EventTarget();
    webview.postMessage=m=>events.push(m);
    window.fromHost=data=>webview.dispatchEvent(new MessageEvent('message',{data}));
  });
  await page.goto(base);
  await page.evaluate(()=>fromHost({type:'active',value:true}));
  await page.locator('#prism').click();
  await page.locator('.rail-btn[data-icon=system]').click();
  const panel=page.locator('.release');
  const send=(status,percent=0)=>page.evaluate(({status,percent})=>fromHost({type:'update',tag:'v0.10.0',status,percent}),{status,percent});
  const actions=()=>page.evaluate(()=>events.filter(m=>m==='github'||m.startsWith('update:')));
  const button=name=>panel.getByRole('button',{name});
  await panel.scrollIntoViewIfNeeded();
  assert.deepEqual(await actions(),[]);
  assert.ok((await panel.boundingBox()).height<=28);
  assert.equal(await panel.locator('.project-star').textContent(),'');
  assert.equal(await panel.locator('.project-star svg').count(),1);
  await panel.locator('.project-star').click();
  assert.deepEqual(await actions(),['github']);
  await panel.locator('xpath=../..').screenshot({path:'build/maintenance.png'});
  await button('检查更新').evaluate(b=>{b.click();b.click();});
  await send('checking');
  assert.ok(await button('检查中').isDisabled());
  await send('current');
  assert.match(await panel.innerText(),/已是最新版/);
  assert.ok((await panel.boundingBox()).height<=28);
  await button('检查更新').click();
  await send('available');
  const system=page.locator('.rail-btn[data-icon=system]');
  assert.equal(await system.getAttribute('data-update'),'1');
  await button('版本说明').click();
  await button('稍后').click();
  assert.equal(await system.getAttribute('data-update'),null);
  assert.deepEqual(await actions(),['github','update:check','update:check','update:notes','update:dismiss']);
  await button('检查更新').click();
  await send('available');
  await page.locator('[data-pref=language] select').selectOption('en');
  await page.setViewportSize({width:320,height:680});
  assert.match(await panel.innerText(),/Unsigned installer/);
  await panel.locator('xpath=../..').screenshot({path:'build/update-en.png'});
  await button('Install update').evaluate(b=>{b.click();b.click();});
  assert.equal((await actions()).filter(m=>m==='update:install').length,1);
  await send('downloading',8);await send('downloading',77);
  assert.equal(await panel.locator('progress').evaluate(p=>p.value),77);
  assert.match(await panel.innerText(),/77%/);
  await button('Cancel download').click();
  assert.equal((await actions()).at(-1),'update:cancel');
  await send('available');
  await button('Install update').click();
  await send('downloading',31);
  await send('installing');
  assert.equal(await panel.locator('.release-cancel').count(),0);
  for (const status of ['invalid','network','limited','failed']) {
    await send(status);
    assert.ok(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth && main.scrollWidth<=main.clientWidth+1));
    await button('Open releases').click();
    assert.equal((await actions()).at(-1),'update:releases');
    await button('Retry').click();
  }
  await send('installing');
  assert.equal(await button('Open releases').count(),0);
  assert.ok(await button('Installing').isDisabled());
  assert.equal(await page.locator('[data-pref=shortcutOnly]').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS Updates: manual check, Star, notes, defer, duplicate clicks, progress, retry and compact bilingual layout');
  await page.close();
}
async function checkHost(browser) {
  const page=await browser.newPage({viewport:{width:1400,height:900},deviceScaleFactor:1.5});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    const messages=window.events=[];
    const webview=new EventTarget();
    webview.postMessage=message=>messages.push(message);
    window.chrome.webview=webview;
    window.fromHost=data=>webview.dispatchEvent(new MessageEvent('message',{data}));
    window.zones=()=>JSON.parse(messages.findLast(m=>m.startsWith('zones:')).slice(6));
  });
  await page.goto(base);
  const layout=thread=>page.evaluate(t=>fromHost({type:'layout',thread:t,composer:t&&{x:t.x+90,y:764,w:640,h:32}}),thread);
  const view=page.locator('#conversation');
  const icon=page.locator('#prism');
  assert.ok(await view.isHidden());
  await page.evaluate(()=>fromHost({type:'active',value:true}));
  assert.equal(await page.evaluate(()=>zones().length),1);
  await icon.click();
  await page.evaluate(()=>dispatchEvent(new Event('blur')));
  assert.ok(await page.locator('.prism-dock').isVisible());
  await page.evaluate(()=>fromHost({type:'outside'}));
  assert.ok(await page.locator('.prism-dock').isHidden());
  for (const box of [{x:0,y:74,w:1400,h:826},{x:287,y:74,w:1113,h:826},{x:287,y:74,w:880,h:762}]) {
    await layout(box);
    for (const selector of ['#conversation','#light','#waves']) {
      assert.deepEqual(await page.locator(selector).boundingBox(),{x:box.x,y:box.y,width:box.w,height:box.h});
    }
    const hits=await page.evaluate(()=>{
      reportZones();
      return zones().slice(1);
    });
    assert.equal(hits.length,5);
    assert.ok(await page.locator('#meter').isVisible());
    assert.ok(hits.every(([l,t,r,b])=>l>=box.x && t>=box.y && r<=box.x+box.w && b<=box.y+box.h));
  }
  await page.waitForFunction(()=>app.dataset.agCsResizing!=='1');
  const recovery=await page.evaluate(async()=>{
    let draws=0;
    const draw=field.draw;
    field.draw=(...args)=>{draws++;return draw(...args)};
    const wait=()=>new Promise(resolve=>setTimeout(resolve,120));
    fromHost({type:'interaction',kind:'scroll'});
    motion(315,240,true);
    await wait();
    const scrolling=draws;
    fromHost({type:'layout',revision:1,thread,composer:editor});
    await wait();
    const recovered=draws;
    fromHost({type:'layout',thread,composer:editor});
    field.draw=draw;
    return {scrolling,recovered};
  });
  assert.equal(recovery.scrolling,0,'Preserve the existing frame during scroll');
  assert.ok(recovery.recovered>0,'Changing conversations must restore the effect loop without a click');
  const cursor=await page.evaluate(()=>{
    motion(100,300,true); motion(350,12,true); motion(1320,300,true); motion(500,870,true);
    const outside=pointer;
    motion(300,140,true);
    return [outside,pointer.x,pointer.y];
  });
  assert.deepEqual(cursor,[null,13,66]);
  await page.waitForTimeout(350);
  const actor=page.locator('.ag-v2-mascot-actor').first();
  const b=await actor.boundingBox();
  await page.mouse.move(b.x+48,b.y+56);
  await page.mouse.down();
  await page.mouse.move(b.x+12,b.y-40,{steps:7});
  const held=page.locator('.ag-v2-mascot-actor[data-dragging="1"]');
  assert.equal(await held.count(),1);
  assert.ok((await held.boundingBox()).y < b.y-64);
  await page.mouse.up();
  assert.equal(await held.count(),0);
  assert.deepEqual(await page.evaluate(()=>events.filter(m=>['drag','release'].includes(m)).slice(-3).includes('drag') && events.includes('release')),true);
  await page.evaluate(()=>{
    fromHost({type:'stats',stats:{last:{input:4000,cached:3000,total:5000,output:1000},total:{input:8000,cached:4000,total:9200,output:1200},window:10000}});
  });
  const meter=page.locator('#meter');
  const popup=page.locator('#telemetry');
  assert.ok(await meter.evaluate(el=>{
    const b=el.getBoundingClientRect();
    return b.left>editor.x+editor.w && b.right<=pane.x+pane.w && el.scrollWidth<=el.clientWidth;
  }));
  assert.match(await meter.innerText(),/50%[\s\S]*75%/);
  await meter.click();
  assert.ok(await popup.isVisible());
  const vial=popup.locator('.context-vial');
  assert.ok(await vial.isVisible());
  assert.equal(await page.evaluate(()=>contextVial.engine.getDebugState().fill),.5);
  await vial.hover();
  await page.screenshot({path:'build/context-vial.png'});
  const popupBounds=await popup.boundingBox();
  assert.ok(popupBounds.y+popupBounds.height<764);
  const liveReading=await popup.evaluate(root=>{
    const sample=root.querySelector('.sample');
    sample.focus();
    const stable=[...root.querySelectorAll('.context-vial,.metric b,.cache-bar progress,.account-block,.close')];
    const fields=[...meter.querySelectorAll('.meter-copy b,.meter-copy small,.meter-cache b')];
    fromHost({type:'stats',stats:{...stats,last:{...stats.last,total:6500,cached:1000}}});
    const result={focused:document.activeElement===sample,retained:stable.filter(n=>n.isConnected).length,
      level:root.querySelector('.context-vial').title,hit:root.querySelector('.metric b').textContent,
      fields:fields.filter(n=>n.isConnected).map(n=>n.textContent),
      cached:root.querySelector('.cache-bar progress').value};
    fromHost({type:'stats',stats:{...stats,last:{...stats.last,total:5000,cached:3000}}});
    return result;
  });
  assert.deepEqual(liveReading,{focused:true,retained:9,level:'上下文用量 · 65%',hit:'25%',cached:1000,
    fields:['25%','上下文 65%','缓存 25%']});
  await popup.locator('.sample').click();
  assert.match(await popup.innerText(),/50%/);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('prism.codex.v1')).cacheScope),'session');
  assert.equal(await page.evaluate(()=>vials.length),1);
  await page.keyboard.press('Escape');
  assert.ok(await popup.isHidden());
  assert.equal(await page.evaluate(()=>vials.length),0);
  await page.evaluate(()=>{
    update('theme','obsidian');
    fromHost({type:'usage',status:'ok',limits:[{name:'Codex',primary:{used:18,minutes:300},secondary:{used:79,minutes:10080}}]});
  });
  for (const width of [115,175,240,325,420]) {
    await page.evaluate(w=>fromHost({type:'layout',thread,composer:editor,box:{x:365,y:750,w:664,h:98},footer:{x:469,y:805,w,h:26}}),width);
    const inline=await meter.evaluate(el=>{
      const b=el.getBoundingClientRect();
      return el.classList.contains('inline') && b.left>=footer.x+8 && b.right<=footer.x+footer.w-8 &&
        b.top>=footer.y && b.bottom<=footer.y+footer.h && el.scrollWidth<=el.clientWidth+1;
    });
    assert.ok(inline,`inline meter at ${width}px`);
  }
  assert.match(await meter.innerText(),/5h 82%[\s\S]*7d 21%[\s\S]*50%/);
  await meter.screenshot({path:'build/inline-meter.png'});
  const stable=await meter.evaluateHandle(el=>[...el.querySelectorAll('.meter-limits b,.meter-cache b,.meter-copy b,.meter-copy small')]);
  const rates=await page.evaluate(()=>{
    const layout=running=>fromHost({type:'layout',thread,composer:editor,box:composerBox,footer,running});
    const sample=(output,now)=>{
      performance.now=()=>now;
      fromHost({type:'stats',stats:{...stats,total:{...stats.total,output}}});
      return meter.title;
    };
    try {
      layout(true);
      return [sample(1200,1000),sample(1285,3000),sample(20,5000),sample(55,17000),sample(140,19000)];
    } finally {delete performance.now;}
  });
  assert.doesNotMatch(rates[0],/TPS/);
  assert.match(rates[1],/42\.5 TPS/);
  assert.equal(await stable.evaluate(nodes=>nodes.filter(n=>n.isConnected).length),5,'TPS changes must not rebuild limits, context or cache');
  await stable.dispose();
  assert.doesNotMatch(rates[2]+rates[3],/TPS/,'No estimate across counter resets or long gaps');
  assert.match(await meter.innerText(),/42\.5 TPS/);
  assert.ok(await meter.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await meter.screenshot({path:'build/speed-meter.png'});
  const combinations=await page.evaluate(()=>{
    const before={...prefs},slot=footer,source=usage,sample=stats,rate=outputRate;
    const failures=[];
    usage={limits:[{name:'Codex',primary:{used:0.1,minutes:300},secondary:{used:0.2,minutes:10080}}]};
    stats={last:{total:1000000,cached:999,input:1000},window:1000000};outputRate='≈125.5 TPS';
    try {
      for (const language of ['zh-CN','en']) for (const meterQuota of [true,false]) for (const meterCache of [true,false]) {
        Object.assign(prefs,{language,meterQuota,meterCache,cacheScope:'latest'});
        for (const w of [78,120,160,185,215,240,268,304,334,395,420]) {
          footer={...slot,w};positionStudio();drawMeter();
          const r=meter.getBoundingClientRect();
          const overflow=[...meter.querySelectorAll('b,span')].some(node=>{
            const b=node.getBoundingClientRect();
            return b.width && (b.left<r.left || b.right>r.right);
          });
          if (overflow || !meter.innerText.includes('100%') || (w===420 && !meter.innerText.includes('TPS')))
            failures.push({language,meterQuota,meterCache,w,text:meter.innerText});
        }
      }
    } finally {
      Object.assign(prefs,before);footer=slot;usage=source;stats=sample;outputRate=rate;drawStudio();
    }
    return failures;
  });
  assert.deepEqual(combinations,[],'Fit the current fields without dropping speed when other fields are off');
  await page.evaluate(()=>{update('meterQuota',false);update('meterCache',false);update('meterSpeed',false);});
  assert.ok(await meter.locator('.meter-limits').isHidden());
  assert.ok(await meter.locator('.meter-cache').isHidden());
  assert.doesNotMatch(await meter.getAttribute('aria-label'),/5h|82%|缓存|TPS/);
  assert.match(await meter.innerText(),/50%/);
  await page.evaluate(()=>{update('meterQuota',true);update('meterCache',true);update('meterSpeed',true);});
  await meter.click();
  assert.ok(await popup.isVisible());
  assert.match(await popup.innerText(),/42\.5 TPS/);
  await page.evaluate(()=>fromHost({type:'layout',thread,composer:editor,box:composerBox,footer,running:false}));
  assert.doesNotMatch(await meter.innerText()+await popup.innerText(),/TPS/,'Stop immediately at task end');
  assert.ok(await popup.evaluate(el=>el.getBoundingClientRect().bottom<composerBox.y));
  await page.keyboard.press('Escape');
  await page.evaluate(()=>{applyTheme('crystal');applyTheme('charcoal');});
  await page.waitForTimeout(200);
  assert.deepEqual(await page.evaluate(()=>events.filter(m=>/^(theme|settings|syncAppearance):/.test(m))),['theme:charcoal']);
  await page.evaluate(()=>fromHost({type:'themeSaved',theme:'charcoal',status:'ok'}));
  assert.equal(await meter.evaluate(el=>getComputedStyle(el).getPropertyValue('--accent')),'#efb565');
  await page.evaluate(()=>{
    fromHost({type:'layout',thread,composer:editor,revision:4});
    fromHost({type:'stats',revision:3,stats:{last:{input:100,cached:44,total:45},window:1000}});
  });
  assert.doesNotMatch(await meter.innerText(),/%/);
  assert.deepEqual(await page.evaluate(()=>[hitRate({input:0,cached:0}),hitRate({input:9,cached:null}),hitRate({input:30,cached:0})]),['--','--','0%']);
  await page.evaluate(()=>{
    fromHost({type:'layout',revision:5,home:true,thread:{x:268,y:74,w:1132,h:826},box:{x:504,y:508,w:660,h:94},composer:{x:514,y:520,w:640,h:36}});
    fromHost({type:'usage',status:'ok',plan:'Pro',model:'demo',effort:'high',models:[{name:'demo',label:'Example model',levels:['low','medium','high','xhigh'],normal:'high'}],limits:[{name:'Example model',primary:{used:18,minutes:300},secondary:{used:79,minutes:10080}}]});
    const days=[];
    for(let i=0;i<182;i++) {
      const d=new Date();d.setDate(d.getDate()-i);
      if(i%5!==3) days.push({date:localDate(d),model:i%3?'Example mini':'Example model',input:2000,cached:1000,tokens:2300+i%17*1000,output:300+i%17*1000});
    }
    days.push({date:days[0].date,model:'Example mini',tokens:700,input:500,cached:250,output:200});
    fromHost({type:'stats',revision:5,stats:{count:11,days,totals:{}}});
  });
  const studio=page.locator('#studio');
  assert.ok(await studio.isVisible());
  assert.ok(await meter.isHidden());
  assert.match(await studio.innerText(),/Example model[\s\S]*11[\s\S]*82%/);
  assert.equal(await studio.locator('.studio-effort').innerText(),'推理 · 高');
  assert.equal(await studio.locator('.daily-range').first().innerText(),'7 天');
  assert.equal(await studio.locator('.daily-cell').count(),182);
  const dates=studio.locator('.daily-cell');
  const activeDate=studio.locator('.daily-cell[tabindex="0"]');
  assert.equal(await activeDate.count(),1,'One keyboard entry point for the heatmap');
  await activeDate.focus();
  const focusedIndex=()=>dates.evaluateAll(cells=>cells.indexOf(document.activeElement));
  assert.equal(await focusedIndex(),181);
  await page.keyboard.press('ArrowLeft');
  assert.equal(await focusedIndex(),174,'Move one week in the 26-week grid');
  await page.keyboard.press('ArrowUp');
  assert.ok(await dates.nth(173).isDisabled());
  assert.equal(await focusedIndex(),172);
  await page.keyboard.press('Home');
  assert.equal(await focusedIndex(),0);
  await page.keyboard.press('End');
  assert.equal(await focusedIndex(),181);
  const monthAxis=studio.locator('.daily-months');
  assert.ok(await monthAxis.evaluate(axis=>{
    const chart=axis.nextElementSibling.getBoundingClientRect();
    const labels=[...axis.children].map(label=>label.getBoundingClientRect());
    return labels.length>=5 && labels.every((r,i)=>r.width && r.left>=chart.left && r.right<=chart.right+1 &&
      r.bottom<=chart.top && (!i || r.left>labels[i-1].right));
  }),'Month labels fit above their weeks without overlapping');
  assert.ok(await studio.evaluate(root=>{
    const colors=Array.from(root.querySelectorAll('.daily-legend i'),el=>getComputedStyle(el).backgroundColor);
    return Array.from(root.querySelectorAll('.daily-cell')).every(el=>getComputedStyle(el).backgroundColor===colors[el.dataset.level]);
  }),'Every day uses the same shade as its legend entry');
  await studio.screenshot({path:'build/home-heat.png'});
  const accountNodes=await studio.evaluateHandle(root=>[root.querySelector('.studio-intro strong'),root.querySelector('.quota-group'),root.querySelector('.quota-more')]);
  await studio.locator('.daily-cell').last().click();
  assert.ok(await accountNodes.evaluate(nodes=>nodes.every(node=>node?.isConnected)),'Selecting a date must preserve model and quota controls');
  await accountNodes.dispose();
  assert.equal(await studio.locator('.metric b').first().innerText(),'3k');
  assert.equal(await studio.locator('.share-row').count(),2);
  assert.equal(await studio.locator('.share-row small').first().innerText(),'77%');
  await studio.locator('.daily-range').first().click();
  assert.equal(await studio.locator('.daily-cell').count(),7);
  assert.equal(await studio.locator('.daily-cell:disabled').count(),1);
  await activeDate.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await focusedIndex(),2,'Skip dates with no reading');
  await page.keyboard.press('Enter');
  assert.equal(await activeDate.getAttribute('aria-pressed'),'true');
  await page.keyboard.press('Enter');
  assert.equal(await studio.locator('.clear-day').count(),0);
  await studio.locator('.daily-range').last().click();
  for (const w of [530,296,1132]) {
    await page.evaluate(w=>fromHost({type:'layout',revision:5,home:true,thread:{x:250,y:70,w,h:772},composer:{x:267,y:510,w:Math.min(660,w-34),h:38}}),w);
    assert.equal(await monthAxis.isVisible(),w>540,'Omit month labels in compact layouts');
    assert.ok(await studio.locator('.studio-view').evaluate(s=>s.clientWidth>=s.scrollWidth),`heatmap at ${w}px`);
  }
  await studio.locator('[data-view=models]').click();
  assert.equal(await studio.locator('.model-levels').innerText(),'低 · 中 · 高 · 超高');
  await studio.locator('.model-settings').click();
  const slider=page.locator('.effort-track .ces-track');
  await slider.waitFor();
  assert.equal(await slider.evaluate(s=>s.offsetHeight),28);
  assert.equal(await page.evaluate(()=>!!window.__agCodexEffortSliderInstance),false);
  const effort=page.getByLabel('推理强度');
  assert.equal(await effort.inputValue(),'high');
  assert.equal(await effort.locator('option:checked').textContent(),'高');
  await slider.click({position:{x:13,y:14}});
  assert.equal(await effort.inputValue(),'low');
  assert.equal(await page.evaluate(()=>events.some(m=>m.startsWith('model:'))),false);
  await effort.selectOption('xhigh');
  await page.locator('.effort-track [aria-valuenow="3"]').waitFor();
  await page.screenshot({path:'build/effort.png'});
  await page.getByRole('button',{name:'保存为默认值'}).click();
  assert.ok(await page.evaluate(()=>events.includes('model:["demo","xhigh"]')));
  await page.evaluate(()=>fromHost({type:'saved',status:'ok'}));
  const system=page.locator('.rail-btn[data-icon=system]');
  await system.click();
  assert.ok(await page.evaluate(()=>events.includes('checkLanguage')));
  const both=page.locator('[data-pref=appLanguage]');
  const report=visible=>page.evaluate(visible=>fromHost({type:'languageState',saved:'zh-CN',visible}),visible);
  await report('en');
  assert.match(await both.innerText(),/已选简体中文.*当前显示 English/);
  await both.getByRole('button',{name:'重新检查'}).click();
  assert.equal(await page.evaluate(()=>events.filter(m=>m==='refreshLanguage').length),1);
  await report(null);
  assert.match(await both.innerText(),/未能确认桌面显示语言/);
  await report('zh-CN');
  assert.match(await both.innerText(),/已显示简体中文/);
  assert.equal(await page.evaluate(()=>effortSlider),null);
  const local=page.locator('[data-pref=language] select');
  await local.selectOption('en');
  assert.equal(await page.locator('.dock-title').innerText(),'System');
  assert.equal(await icon.getAttribute('aria-label'),'Prism Dock');
  assert.equal(await page.evaluate(()=>events.some(m=>m.startsWith('language:'))),false);
  await icon.click();
  assert.equal(await studio.locator('.model-levels').innerText(),'Low · Medium · High · Extra high');
  await icon.click();
  const choose=name=>both.getByRole('button',{name}).click();
  const result=(language,status)=>page.evaluate(({language,status})=>fromHost({type:'settings',language,status}),{language,status});
  await choose('简体中文');
  assert.equal(await page.locator('.dock-title').innerText(),'系统');
  assert.equal(await local.inputValue(),'zh-CN');
  assert.ok(await page.evaluate(()=>events.includes('language:zh-CN')));
  await result('en','ok');
  await report('en');
  assert.ok(await both.locator('button').first().isDisabled());
  await result('zh-CN','selected');
  assert.match(await both.innerText(),/界面仍未切换/);
  await page.screenshot({path:'build/language-zh.png'});
  await choose('English');
  await result('en','error');
  assert.match(await both.innerText(),/Could not verify/);
  await choose('简体中文');
  await result('zh-CN','ok');
  assert.match(await both.innerText(),/已显示简体中文/);
  await icon.click();
  await studio.locator('[data-view=overview]').click();
  assert.equal(await studio.locator('.studio-effort').innerText(),'推理 · 超高');
  await studio.locator('[data-view=quota]').click();
  assert.equal(await studio.locator('progress').count(),2);
  assert.ok(await studio.evaluate(root=>{
    const tab=root.querySelector('[data-view=quota]'),bar=root.querySelector('progress');
    tab.focus();
    fromHost({type:'stats',revision:5,stats:{...stats,count:12}});
    fromHost({type:'active',value:false});fromHost({type:'active',value:true});
    return document.activeElement===tab && bar.isConnected;
  }),'Local history and refocus must not replace the active quota tab');
  await page.evaluate(()=>fromHost({type:'usage',status:'signIn',limits:[]}));
  assert.match(await studio.innerText(),/ChatGPT/);
  assert.equal(await studio.locator('progress').count(),0);
  await page.evaluate(()=>update('localStats',false));
  assert.ok(await page.evaluate(()=>events.includes('stats:off')));
  await page.evaluate(()=>update('localStats',true));
  const lastStats=()=>page.evaluate(()=>events.findLast(m=>m.startsWith('stats:')));
  await page.evaluate(()=>update('dashboard',false));
  assert.equal(await lastStats(),'stats:thread');
  await page.evaluate(()=>update('meter',false));
  assert.equal(await lastStats(),'stats:off');
  await page.evaluate(()=>update('dashboard',true));
  assert.equal(await lastStats(),'stats:home');
  await page.evaluate(()=>update('meter',true));
  assert.equal(await lastStats(),'stats:on');
  for (const w of [530,296]) {
    await page.evaluate(w=>fromHost({type:'layout',revision:5,home:true,thread:{x:250,y:70,w,h:690},composer:{x:267,y:450,w:w-34,h:38}}),w);
    assert.ok(await studio.evaluate(s=>s.clientWidth>=s.scrollWidth && s.getBoundingClientRect().bottom<400));
  }
  console.log('PASS Studio: home tabs, actual quota groups, unavailable limits, local opt-out, stale samples, narrow widths and latest/average cache');
  await icon.click();
  assert.ok(await page.locator('.prism-dock').isVisible());
  await icon.click();
  assert.ok(await page.locator('.prism-dock').isHidden());
  await layout(null);
  assert.ok(await view.isHidden());
  assert.equal(await page.evaluate(()=>zones().length),1);
  await icon.click();
  await system.click();
  await local.selectOption('en');
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  await icon.click();
  await system.click();
  await local.selectOption('zh-CN');
  await page.reload();
  assert.equal(await page.locator('html').getAttribute('lang'),'zh-CN');
  assert.equal(await icon.getAttribute('aria-label'),'Prism 控制坞');
  console.log('PASS Languages: local persistence, native request, confirmed/selected/error, translated effort with unchanged IDs');
  assert.deepEqual(errors,[]);
  assert.deepEqual(await page.evaluate(()=>events.filter(m=>m.startsWith('error:'))),[]);
  console.log('PASS WebView: 150% DPI, dock focus, thread clipping, local waves, hit regions, captured drag and release');
  await page.close();
}
async function check(browser,width) {
  const page=await browser.newPage({viewport:{width,height:760},colorScheme:'dark'});
  const errors=[];
  page.setDefaultTimeout(4000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(base);
  const lookup=selector=>page.locator(selector);
  const click=selector=>lookup(selector).first().click();
  const tab=name=>click(`.rail-btn[data-icon=${name}]`);
  const count=()=>lookup('.ag-v2-mascot-actor').count();
  await page.waitForTimeout(400);
  assert.equal(await count(),4);
  const alpha=await page.evaluate(()=>[...document.querySelectorAll('.ag-v2-mascot-canvas')].map(c=>{
    const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    return data.filter((v,i)=>i%4===3 && v).length;
  }));
  assert.ok(alpha.every(n=>n>100),String(alpha));
  await page.evaluate(()=>{motion(150,300,true);stage.notify('aura-complete');});
  const before=await lookup('#waves').screenshot();
  await page.waitForTimeout(300);
  assert.ok(!before.equals(await lookup('#waves').screenshot()));
  await click('#prism');
  await page.screenshot({path:`build/dock-${width}.png`});
  for(const name of ['appearance','wallpaper','workspace','mascot','ai','system']) {
    await tab(name);
    const layout=await page.evaluate(()=>[sheet.offsetWidth<=innerWidth,main.scrollWidth<=main.clientWidth+1,main.childElementCount]);
    assert.ok(layout[0]&&layout[1]&&layout[2]>1,`${width} ${name}: ${layout}`);
  }
  const adaptive=lookup('[data-pref=adaptive] [role=switch]');
  assert.equal(await adaptive.getAttribute('aria-checked'),'true');
  await adaptive.click();
  assert.equal(await adaptive.getAttribute('aria-checked'),'false');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('prism.codex.v1')).adaptive),false);
  await adaptive.click();
  const fps=lookup('[data-pref=fps] select');
  await fps.selectOption('240');
  assert.equal(await page.evaluate(()=>prefs.fps),240);
  await fps.selectOption('30');
  await tab('appearance');await click('.theme:nth-child(3)');
  assert.equal(await lookup('#dock').getAttribute('data-theme'),'light');
  await click('.scene-presets button:nth-child(3)');
  assert.equal(await count(),0);
  assert.equal(await page.evaluate(()=>!field && !glow && still),true);
  await click('.feedback button');
  assert.equal(await count(),4);
  assert.equal(await page.evaluate(()=>!!field && !!glow && !still),true);
  await page.keyboard.press('/');
  assert.equal(await page.evaluate(()=>shadow.activeElement?.type),'search');
  await lookup('input[type=search]').fill('环境光');
  assert.equal(await lookup('.ctrl-row').count(),1);
  await tab('mascot');
  await click('.pet-options button');assert.equal(await count(),3);
  await click('.pet-options button');assert.equal(await count(),4);
  await page.getByRole('button',{name:'加入迷你伙伴'}).click();
  assert.ok(await lookup('.ag-v2-mini-crab-canvas').count()>0);
  await click('[data-pref=winter] button');
  assert.ok(await lookup('.outfit-options').evaluate(row=>row.scrollWidth<=row.clientWidth+1 &&
    [...row.children].every(label=>label.getBoundingClientRect().right<=row.getBoundingClientRect().right+1)));
  assert.ok(await page.evaluate(()=>{typing(true);return snowfall.getStatus().particleCount>0;}));
  await page.getByRole('button',{name:'羁绊图鉴'}).click();
  assert.equal(await lookup('.ag-cs-codex-entry').count(),18);
  await page.keyboard.press('Escape');
  await tab('wallpaper');
  const file=page.waitForEvent('filechooser');
  await page.getByRole('button',{name:'选择图片或视频'}).click();
  await (await file).setFiles(`build/dock-${width}.png`);
  await lookup('#wall img').waitFor();
  await page.waitForFunction(()=>!field && !!glow && $('waves').hidden,null,{timeout:2000});
  const wallpaper=page.getByRole('switch',{name:'显示本地壁纸'});
  await wallpaper.click();
  assert.equal(await lookup('#wall img').count(),0);
  assert.equal(await page.evaluate(()=>!!mediaUrl),false);
  assert.ok(await page.evaluate(()=>!!field && !$('waves').hidden));
  await wallpaper.click();
  await lookup('#wall img').waitFor();
  await page.reload();
  await lookup('#wall img').waitFor();
  assert.equal(await lookup('#dock').getAttribute('data-theme'),'light');
  await page.keyboard.press('Alt+Shift+p');
  await lookup('.prism-dock').waitFor();
  await page.keyboard.press('4');
  await page.screenshot({path:`build/companions-${width}.png`});
  await page.keyboard.press('Escape');
  assert.equal(await lookup('#dock').getAttribute('data-dock-open'),'0');
  assert.deepEqual(errors,[]);
  console.log(`PASS ${width}px: four canvases (${alpha}), motion, tabs, search, winter, bond, persistence`);
  await page.close();
}
(async()=>{
  mkdirSync('build',{recursive:true});
  const browser=await chromium.launch({channel:'msedge',headless:true});
  try {await checkSettingWork(browser);await checkCompanions(browser);await checkPacing(browser);await checkAmbient(browser);await checkUsageRecovery(browser);await checkTheme(browser);await checkUpdates(browser);await checkWinter(browser);await checkResize(browser);await checkGravity(browser);await checkHost(browser);for(const size of [1280,390,320]) await check(browser,size);}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
