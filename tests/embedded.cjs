// Embedded Windows adapter tests added 2026-12-18 by Xiayuxuann. GPL-3.0-only.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try {
    const page=await browser.newPage({viewport:{width:1350,height:910}});
    page.setDefaultTimeout(3500);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('https://prism.test/',r=>r.fulfill({contentType:'text/html',body:`<!DOCTYPE html>
      <style>body{margin:0;background:var(--app-color-background-surface,#abc);color:var(--color-text,black)}
        #side{width:240px;height:100vh}main{position:fixed;inset:60px 0 0 240px}
        .box{position:absolute;bottom:20px;left:10%;width:80%;height:100px}
        .ProseMirror{height:60px}.buttons{display:flex;justify-content:space-between}.buttons button{height:26px;width:78px}
        .home .box{bottom:38%}</style>
      <button id="side" onclick="this.dataset.hit='yes'">Sidebar</button>
      <span class="text-conversation-title">Local fixture title</span>
      <main class="group/thread-scroll-layout"><div class="box"><div><div contenteditable="true" class="ProseMirror"></div></div>
      <div class="buttons"><button>Plus</button><button>Send</button></div></div></main>`}));
    await page.goto('https://prism.test/');
    const cdp=await page.context().newCDPSession(page);
    const {frameTree}=await cdp.send('Page.getFrameTree');
    const {executionContextId:contextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'prism-test'});
    const evaluate=async expression=>{
      const {result,exceptionDetails}=await cdp.send('Runtime.evaluate',{contextId,expression,returnByValue:true,awaitPromise:true});
      assert.equal(exceptionDetails,undefined,exceptionDetails?.exception?.description);
      return result.value;
    };
    const bundle=execFileSync('powershell.exe',['-NoProfile','-Command',`[Console]::OutputEncoding=[Text.Encoding]::UTF8
      $a=[Reflection.Assembly]::LoadFrom((Resolve-Path 'build/Prism.Windows/Prism.Windows.exe'))
      $a.GetType('Embedded').GetMethod('Bundle',[Reflection.BindingFlags]'Static,NonPublic').Invoke($null,@((Resolve-Path 'build/Prism.Windows').Path,'{"winter":true,"language":"zh-CN","theme":"obsidian","accent":"iris"}'))`],{encoding:'utf8',maxBuffer:8000000});
    assert.ok(bundle.length>50000,'The runtime must supply its real packaged renderer');
    assert.equal(await evaluate(bundle),true);
    assert.equal(await evaluate(bundle),false,'A second renderer cannot mount on the same page');
    assert.equal(await page.evaluate(()=>typeof window.prismNext),'undefined');
    assert.equal(await evaluate('window.prismNext()'),'stats:on');
    assert.equal(JSON.parse((await evaluate('window.prismNext()')).slice(5)).revision,1);
    const scene=page.locator('.prism-body');
    await evaluate(`Object.defineProperty(document,'hidden',{value:true,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'))`);
    assert.equal(await scene.getAttribute('data-ag-cs-win-blur'),'1','A focus event must not wake a hidden scene');
    await page.waitForFunction(()=>document.querySelector('prism-codex').shadowRoot.getElementById('waves').width===1,null,{timeout:5000});
    await evaluate(`delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))`);
    assert.equal(await scene.getAttribute('data-ag-cs-win-blur'),'0');
    assert.ok(await page.locator('#waves').evaluate(el=>el.width>1));
    assert.ok(await page.locator('#snow').isVisible());
    await page.locator('.ProseMirror').pressSequentially('test');
    const snow=page.locator('#snow canvas');
    await snow.waitFor();
    await snow.waitFor({state:'detached'});
    assert.equal(await page.locator('#meter').evaluate(el=>getComputedStyle(el).getPropertyValue('--accent')),'#bc9bff');
    const meter=page.locator('#meter');
    await meter.waitFor();
    const actor=page.locator('.ag-v2-mascot-actor').first();
    const start=await actor.boundingBox();
    await page.mouse.move(start.x+48,start.y+48);
    await page.mouse.down();
    await page.mouse.move(start.x+48,start.y-104,{steps:8});
    await page.locator('.ag-v2-mascot-actor[data-dragging="1"]').waitFor();
    await page.waitForTimeout(90);
    assert.ok((await actor.boundingBox()).y<start.y-100);
    await page.mouse.up();
    await page.waitForFunction(y=>Math.abs(document.querySelector('prism-codex').shadowRoot.querySelector('.ag-v2-mascot-actor').getBoundingClientRect().y-y)<2,start.y);
    const send=data=>evaluate(`window.prismReceive(${JSON.stringify(data)})`);
    await send({type:'stats',revision:1,stats:{last:{total:550,input:500,cached:250},window:1000}});
    assert.match(await meter.innerText(),/55%/);
    await meter.click();
    assert.ok(await page.locator('#telemetry .context-vial').isVisible());
    await page.locator('#side').click();
    assert.equal(await page.locator('#side').getAttribute('data-hit'),'yes');
    assert.ok(await page.locator('#telemetry').isHidden());
    await page.locator('#prism').click();
    await page.locator('.theme[data-value=obsidian]').click();
    const color=()=>page.evaluate(()=>getComputedStyle(document.body).backgroundColor);
    assert.equal(await color(),'rgb(14, 14, 17)');
    await page.locator('.theme[data-value=crystal]').click();
    assert.equal(await color(),'rgb(244, 247, 251)');
    await page.locator('#prism').click();
    for (const width of [930,1490,1170]) {
      await page.setViewportSize({width,height:910});
      await page.waitForTimeout(70);
      const b=await meter.boundingBox();
      assert.ok(b.x>240 && b.y>=850 && b.y+b.height<=876 && b.x+b.width<width);
      assert.equal((await page.locator('#light').boundingBox()).x,240);
    }
    await page.evaluate(()=>document.querySelector('main').className='group/home-composer-layout home');
    await page.locator('#studio').waitFor();
    const date=new Date().toLocaleDateString('sv-SE');
    await send({type:'stats',revision:2,stats:{count:1,days:[{date,model:'Test',tokens:21}]}});
    assert.equal(await page.locator('.daily-cell:enabled').count(),1);
    assert.ok(await meter.isHidden());
    assert.equal(await page.locator('.ag-v2-mascot-actor').count(),4);
    const nextView=()=>evaluate(`Promise.race([new Promise(resolve=>setTimeout(()=>resolve(null),1800)),
      (async()=>{for(;;){const msg=await window.prismNext();if(msg.startsWith('view:'))return JSON.parse(msg.slice(5));}})()])`);
    assert.equal((await nextView()).home,true);
    const id='01234567-89ab-4cde-8901-234567890123';
    await page.evaluate(id=>{
      history.pushState(null,'','/local/'+id);
      document.querySelector('main').className='group/thread-scroll-layout';
    },id);
    await meter.waitFor();
    assert.equal((await nextView()).id,id);
    await page.evaluate(()=>history.pushState(null,'','/local/01234567-89ab-4cde-8901-234567890124'));
    assert.equal((await nextView())?.id,'01234567-89ab-4cde-8901-234567890124');
    await send({type:'stats',revision:3,stats:{last:{total:450},window:1000}});
    assert.doesNotMatch(await meter.innerText(),/45%/);
    await page.locator('#prism').click();
    await page.locator('.rail-btn[data-icon=ai]').click();
    await page.locator('[data-pref=localStats] button').click();
    await page.locator('#prism').click();
    assert.equal((await nextView()).id,undefined);
    await page.evaluate(id=>history.pushState(null,'','/local/'+id),id);
    await meter.waitFor();
    const view=await nextView();
    assert.ok(view && !view.home && !view.id && !view.title);
    await page.locator('#prism').click();
    await page.locator('[data-pref=localStats] button').click();
    await page.locator('#prism').click();
    const restored=await nextView();
    assert.ok(restored.id===id && !restored.title);
    await send({type:'stats',revision:restored.revision,stats:{last:{total:750},window:1000}});
    assert.match(await meter.innerText(),/75%/);
    await page.evaluate(()=>document.querySelector('main').remove());
    await page.locator('#conversation').waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('prism-codex').shadowRoot.getElementById('waves').width===1,null,{timeout:5000});
    assert.equal((await nextView()).visible,false);
    await evaluate('window.prismDispose()');
    assert.equal(await evaluate('typeof window.prismNext'),'undefined');
    assert.equal(await color(),'rgb(170, 187, 204)');
    assert.equal(await page.locator('#prism').count(),0);
    assert.equal(await evaluate(bundle),true);
    assert.equal(await evaluate('window.prismNext()'),'stats:on');
    await page.locator('#prism').waitFor({state:'detached',timeout:14500});
    assert.equal(await color(),'rgb(170, 187, 204)');
    assert.deepEqual(errors,[]);
    console.log('PASS isolated renderer: chat bounds, inline vial, theme, click-through, home, resize, typing, route changes, local opt-out and buffer cleanup');
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
