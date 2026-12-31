// Embedded adapter tests modified 2026-12-31 by Xiayuxuann. GPL-3.0-only.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const mac=process.argv.includes('--macos') || process.platform==='darwin';

(async()=>{
  const browser=await chromium.launch(process.platform==='win32'?{channel:'msedge'}:{});
  try {
    const page=await browser.newPage({viewport:{width:1350,height:910}});
    page.setDefaultTimeout(3500);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('https://prism.test/',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:`<!DOCTYPE html>
      <html data-theme="dark"><style>body{margin:0;background:var(--app-color-background-surface,#abc);color:var(--color-text,black)}
        html[data-theme=dark]{--color-background-panel:#18181b;--app-color-icon-primary:#eee;--color-background-composer-action-bar:#1d1d20}
        #side{background:var(--app-color-background-shell);color:var(--app-color-icon-primary);width:240px;height:100vh}
        main{position:fixed;inset:60px 0 0 240px;background:var(--color-background-panel)}
        .buttons{background:var(--color-background-composer-action-bar)}
        .foot{position:absolute;inset:0;pointer-events:none}
        .foot::before,.foot::after{content:'';position:absolute;inset:auto 0 0;height:16px;background:var(--color-background-panel)}
        .foot::before{height:49px;bottom:16px;background:linear-gradient(transparent,var(--color-background-panel) calc(100% - 22px))}
        .box{position:absolute;bottom:20px;left:10%;width:80%;height:100px;pointer-events:auto}
        .ProseMirror{height:60px}.buttons{display:flex;justify-content:space-between}.buttons button{height:26px;width:78px}
        .home .box{bottom:38%}</style>
      <button id="side" onclick="this.dataset.hit='yes'">Sidebar</button>
      <nav data-sidebar-navigation-root hidden>
        <div data-sidebar-primary-navigation><button aria-label="搜索"></button>
          <div data-codex-tab-conversation-drop-target><button><svg></svg><span>新聊天</span></button></div>
        </div>
        <button data-sidebar-destination="builtin:skills"><span>插件</span></button>
        <button id="user-thread">新聊天</button>
      </nav>
      <span class="text-conversation-title">Local fixture title</span>
      <main class="group/thread-scroll-layout"><div data-app-action-timeline-scroll><div class="foot"><div data-thread-scroll-footer>
      <div class="box"><div><div contenteditable="true" class="ProseMirror"></div></div>
      <div class="buttons"><button>Plus</button><button>Send</button></div></div></div></div></div></main>`}));
    await page.goto('https://prism.test/');
    const cdp=await page.context().newCDPSession(page);
    const {frameTree}=await cdp.send('Page.getFrameTree');
    const {executionContextId:contextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'prism-test'});
    const evaluate=async (expression,world=contextId)=>{
      const {result,exceptionDetails}=await cdp.send('Runtime.evaluate',{contextId:world,expression,returnByValue:true,awaitPromise:true});
      assert.equal(exceptionDetails,undefined,exceptionDetails?.exception?.description);
      return result.value;
    };
    const initial={winter:true,wallpaper:true,language:'zh-CN',theme:'obsidian',accent:'iris',habitat:'cactus'};
    const bundle=mac?require('../macos/bundle.cjs').bundle(initial):
      execFileSync('powershell.exe',['-NoProfile','-Command',`[Console]::OutputEncoding=[Text.Encoding]::UTF8
      $a=[Reflection.Assembly]::LoadFrom((Resolve-Path 'build/Prism.Windows/Prism.Windows.exe'))
      $a.GetType('Embedded').GetMethod('Bundle',[Reflection.BindingFlags]'Static,NonPublic').Invoke($null,@((Resolve-Path 'build/Prism.Windows').Path,'${JSON.stringify(initial)}'))`],{encoding:'utf8',maxBuffer:8000000});
    assert.ok(bundle.length>50000,'The runtime must supply its real packaged renderer');
    const prior=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'prism-prior'});
    assert.equal(await evaluate(bundle,prior.executionContextId),true);
    await evaluate('setTimeout(()=>window.prismDispose(),400);true',prior.executionContextId);
    assert.equal(await evaluate(bundle),true,'An upgrade must wait for the preceding renderer to leave');
    assert.equal(await page.locator('prism-codex').count(),1);
    // Headless Chromium has no native overlay. Supply only its reserved rectangle.
    const caption=page.locator('prism-codex');
    const captionBox=(width,height)=>caption.evaluate((el,[w,h])=>{
      el.style.setProperty('--prism-caption-width',w+'px');
      el.style.setProperty('--prism-caption-height',h+'px');
    },[width,height]);
    const captionPaint=()=>caption.evaluate(el=>{
      const css=getComputedStyle(el,'::after');
      if (css.content==='none') return null;
      return [css.backgroundColor,css.width,css.height,css.right,css.pointerEvents];
    });
    await page.emulateMedia({colorScheme:'light'});
    const backing=(ink,width=138,height=36)=>mac ? null : [ink,width+'px',height+'px','0px','none'];
    assert.deepEqual(await captionPaint(),backing('rgb(244, 244, 247)',0,0),'No titlebar geometry, no visible strip');
    await captionBox(138,36);
    assert.deepEqual(await captionPaint(),backing('rgb(244, 244, 247)'),'Dark Prism with dark native symbols');
    if (!mac) {
      await captionBox(184,48);
      const icon=await page.locator('#prism').boundingBox();
      assert.ok(icon.x+icon.width<=1350-184,'Keep the Prism button outside the native controls');
      await captionBox(138,36);
    }
    await page.emulateMedia({colorScheme:'dark'});
    assert.equal(await captionPaint(),null);
    assert.equal(await evaluate('typeof window.prismNext',prior.executionContextId),'undefined');
    assert.equal(await evaluate(bundle),false,'A second renderer cannot mount on the same page');
    assert.equal(await page.evaluate(()=>typeof window.prismNext),'undefined');
    assert.equal(await evaluate('window.prismNext()'),'stats:on');
    assert.equal(await evaluate('window.prismNext()'),'activity:on');
    assert.equal(JSON.parse((await evaluate('window.prismNext()')).slice(5)).revision,1);
    assert.equal(await evaluate('!!window.__agVialCore'),false,'Inline usage does not need the detailed water simulation');
    const scene=page.locator('.prism-body');
    const navLabels=()=>page.evaluate(()=>[...document.querySelectorAll('nav button')].map(b=>b.ariaLabel||b.textContent));
    const originalLabels=['搜索','新聊天','插件','新聊天'];
    const englishLabels=['Search','New chat','Plugins','新聊天'];
    const nativeLang=code=>page.evaluate(code=>document.documentElement.lang=code,code);
    await nativeLang('en-US');
    assert.deepEqual(await navLabels(),englishLabels,'Refresh only fixed sidebar labels');
    await nativeLang('zh-CN');
    assert.deepEqual(await navLabels(),originalLabels);
    assert.equal(await page.locator('nav button svg').count(),1);
    // The actor elements keep their CSS size even when the rig has released every bitmap.
    const paintedPets=()=>page.locator('#companions .ag-v2-mascot-canvas').evaluateAll(nodes=>nodes.filter(c=>{
      const {width,height}=c;
      if (!width || !height || !c.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) return false;
      const {data}=c.getContext('2d').getImageData(0,0,width,height);
      for (let i=3;i<data.length;i+=4) if (data[i]>128) return true;
      return false;
    }).length);
    assert.equal(await paintedPets(),4);
    const habitat=await evaluate(`(async()=>{
      const prop=document.querySelector('prism-codex').shadowRoot.querySelector('.ag-v2-habitat-prop');
      const schedule=window.setTimeout,wait=ms=>new Promise(r=>schedule(r,ms));
      let wakeups=0;
      window.setTimeout=(fn,...args)=>{if(fn.name==='watchCompanions') wakeups++;return schedule(fn,...args);};
      try {
        await wait(550);
        const unlit=wakeups;
        prop.setAttribute('data-habitat-light','warm');
        await wait(320);
        const lit=!!prop.style.getPropertyValue('--prism-breath-phase');
        prop.removeAttribute('data-habitat-light');
        const before=wakeups;
        await wait(320);
        return {unlit,lit,after:wakeups-before};
      } finally {window.setTimeout=schedule;}
    })()`);
    console.log('Habitat timers:',habitat);
    assert.deepEqual(habitat,{unlit:0,lit:true,after:0},'Sample breathing only while the habitat emits light');
    // Count work inside the isolated world, not the editor's own layout and selection reads.
    const work=await evaluate(`(async()=>{
      const input=document.querySelector('.ProseMirror'), timeline=document.querySelector('[data-app-action-timeline-scroll]');
      const feed=document.createElement('section');timeline.prepend(feed);
      const rect=Range.prototype.getBoundingClientRect, query=Element.prototype.querySelector;
      let carets=0,searches=0;
      Range.prototype.getBoundingClientRect=function(){carets++;return rect.call(this)};
      Element.prototype.querySelector=function(s){if (feed.contains(this)) searches++;return query.call(this,s)};
      const tick=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      try {
        input.focus();document.getSelection().collapse(input,0);
        await tick();
        for(let i=0;i<200;i++) {
          const item=document.createElement('article');item.append(document.createElement('span'));feed.append(item);
        }
        await tick();
        input.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
        for(let i=0;i<4;i++) {
          input.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
          await tick();
        }
        const composing=carets;
        input.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'字'}));
        input.dispatchEvent(new InputEvent('input',{bubbles:true}));
        await tick();
        return {searches,composing,committed:carets-composing};
      } finally {Range.prototype.getBoundingClientRect=rect;Element.prototype.querySelector=query;feed.remove();}
    })()`);
    console.log('History and IME work:',work);
    const scrolling=await evaluate(`(async()=>{
      const timeline=document.querySelector('[data-app-action-timeline-scroll]');
      const probe=document.createElement('video');probe.muted=true;
      const source=document.createElement('canvas');
      const stream=source.captureStream(1);
      probe.srcObject=stream;
      document.querySelector('prism-ambient').shadowRoot.getElementById('wall').append(probe);
      try {
        probe.play().catch(()=>{});
        source.getContext('2d').fillRect(0,0,8,8);
        document.getElementById('side').dispatchEvent(new Event('scroll'));
        const sidebar=probe.paused;
        timeline.dispatchEvent(new Event('scroll'));
        const chat=probe.paused;
        await new Promise(resolve=>setTimeout(resolve,450));
        return {sidebar,chat,resumed:!probe.paused};
      } finally {probe.remove();stream.getTracks().forEach(track=>track.stop());}
    })()`);
    assert.deepEqual(scrolling,{sidebar:false,chat:true,resumed:true},'Freeze video only on conversation scroll and resume without a click');
    assert.deepEqual(work,{searches:0,composing:0,committed:1});
    const runInput=()=>evaluate(`(async()=>{
      const input=document.querySelector('.ProseMirror');
      input.focus();document.getSelection().collapse(input,0);
      const rect=Range.prototype.getBoundingClientRect,fire=EventTarget.prototype.dispatchEvent;
      let carets=0,typing=0;
      Range.prototype.getBoundingClientRect=function(){carets++;return rect.call(this)};
      EventTarget.prototype.dispatchEvent=function(e){if(e.data?.type==='typing') typing++;return fire.call(this,e)};
      try {
        for (let i=0;i<3;i++) {
          input.dispatchEvent(new InputEvent('input',{bubbles:true}));
          await new Promise(r=>requestAnimationFrame(r));
        }
        return {carets,typing};
      } finally {Range.prototype.getBoundingClientRect=rect;EventTarget.prototype.dispatchEvent=fire;}
    })()`);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.locator('#snow').waitFor({state:'hidden'});
    assert.deepEqual(await runInput(),{carets:0,typing:3},'Do not measure the caret for companion-only typing');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.locator('#snow').waitFor();
    assert.deepEqual(await runInput(),{carets:3,typing:3},'Resume caret effects without remounting Prism');
    const bursts=await evaluate(`(async()=>{
      const input=document.querySelector('.ProseMirror'),side=document.getElementById('side');
      const tick=()=>new Promise(r=>requestAnimationFrame(r));
      await tick();await tick();
      const fire=EventTarget.prototype.dispatchEvent,rect=input.getBoundingClientRect;
      const move=(target,x)=>target.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:x,clientY:820}));
      let messages=0,lastX,reads=0;
      EventTarget.prototype.dispatchEvent=function(e){
        if(e.data?.type==='pointer'){messages++;lastX=e.data.x;}
        return fire.call(this,e);
      };
      input.getBoundingClientRect=function(){reads++;return rect.call(this);};
      try {
        for (let i=0;i<120;i++) move(input,400+i);
        await tick();
        const burst={messages,lastX};
        move(input,600);move(side,15);
        await tick();
        burst.afterExit=messages;
        reads=0;
        for (let i=0;i<6;i++) {window.dispatchEvent(new Event('resize'));await tick();}
        return {...burst,reads};
      } finally {EventTarget.prototype.dispatchEvent=fire;delete input.getBoundingClientRect;}
    })()`);
    console.log('120 pointer moves and 6 resize frames:',bursts);
    assert.deepEqual(bursts,{messages:1,lastX:519,afterExit:1,reads:6});
    const traffic=await evaluate(`(async()=>{
      const chat=document.querySelector('[data-app-action-timeline-scroll]'), side=document.getElementById('side');
      const input=document.querySelector('.ProseMirror');
      const send=EventTarget.prototype.dispatchEvent, schedule=window.setTimeout;
      const messages=[];
      let timers=0;
      EventTarget.prototype.dispatchEvent=function(event){
        if (event.type==='message' && ['pointer','leave'].includes(event.data?.type))
          messages.push(event.data.burst?'click':event.data.type);
        return send.call(this,event);
      };
      const move=target=>target.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:320,clientY:240}));
      try {
        move(chat);
        await new Promise(r=>requestAnimationFrame(r));
        for(let i=0;i<120;i++) move(side);
        chat.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,clientX:320,clientY:240}));
        window.dispatchEvent(new PointerEvent('pointerout'));
        move(side);
        window.setTimeout=(...args)=>{timers++;return schedule(...args)};
        for(let i=0;i<120;i++) {
          chat.dispatchEvent(new Event('scroll'));
          if(i%2===0) input.dispatchEvent(new InputEvent('input',{bubbles:true}));
        }
        return {timers,messages};
      } finally {window.setTimeout=schedule;EventTarget.prototype.dispatchEvent=send;}
    })()`);
    console.log('Input burst: timers and pointer messages:',traffic.timers,traffic.messages.length);
    assert.ok(traffic.timers<=2,'Reuse recovery timers during a scroll and typing burst');
    assert.deepEqual(traffic.messages,['pointer','leave','click','leave'],'Leave once per exit, including after a click without motion');
    await evaluate(`Object.defineProperty(document,'hidden',{value:true,configurable:true});
      document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'))`);
    assert.equal(await scene.getAttribute('data-ag-cs-win-blur'),'1','A focus event must not wake a hidden scene');
    assert.equal(await paintedPets(),0,'Allow the rig to release hidden canvases');
    const hiddenWork=await evaluate(`(async()=>{
      const bounds=Element.prototype.getBoundingClientRect;
      const input=document.querySelector('.ProseMirror');
      let reads=0;
      Element.prototype.getBoundingClientRect=function(){
        if (this.matches('.ProseMirror')) reads++;
        return bounds.call(this);
      };
      try {
        input.replaceWith(input.cloneNode(true));
        document.querySelector('.box').style.width='70%';
        for(let i=0;i<3;i++) {
          document.querySelector('.buttons').title='change '+i;
          window.dispatchEvent(new Event('resize'));
          await new Promise(r=>requestAnimationFrame(r));
        }
        return reads;
      } finally {Element.prototype.getBoundingClientRect=bounds;}
    })()`);
    console.log('Hidden editor bounds reads:',hiddenWork);
    assert.equal(hiddenWork,0,'Ignore composer and resize churn while minimized');
    await page.waitForFunction(()=>document.querySelector('prism-ambient').shadowRoot.getElementById('waves').width===1,null,{timeout:5000});
    await evaluate(`Object.defineProperty(document,'hasFocus',{value:()=>false,configurable:true});
      delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))`);
    assert.equal(await scene.getAttribute('data-ag-cs-win-blur'),'1');
    const aligned=()=>page.waitForFunction(()=>{
      const pets=document.querySelector('prism-codex').shadowRoot.getElementById('companions');
      return Math.abs(pets.getBoundingClientRect().width-document.querySelector('.box').getBoundingClientRect().width)<1;
    });
    await aligned();
    await page.locator('.box').evaluate(box=>box.style.removeProperty('width'));
    await aligned();
    assert.ok(await page.locator('#waves').evaluate(el=>el.width>1),'Restore a still frame before the window gets focus');
    assert.ok(await pixels()>200,'A restored buffer must contain a visible frame');
    const restoredPets=await paintedPets();
    await evaluate(`delete document.hasFocus;window.dispatchEvent(new Event('focus'))`);
    assert.equal(await scene.getAttribute('data-ag-cs-win-blur'),'0');
    assert.ok(await page.locator('#waves').evaluate(el=>el.width>1));
    assert.equal(await page.locator('main > prism-ambient').count(),1);
    assert.equal(await page.locator('prism-ambient').evaluate(el=>getComputedStyle(el).zIndex),'-1');
    assert.equal(await page.locator('#horizon').evaluate(el=>Math.round(el.getBoundingClientRect().height)),272);
    // A title-bar maximize can blur the renderer, then restore focus without another focus event.
    async function pixels(clip={x:270,y:138,width:230,height:220}) {
      const png=await page.screenshot({clip});
      return page.evaluate(async data=>{
        const img=await createImageBitmap(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/png'}));
        const ctx=new OffscreenCanvas(img.width,img.height).getContext('2d');
        ctx.drawImage(img,0,0);
        const rgba=ctx.getImageData(0,0,img.width,img.height).data;
        img.close();
        let glyphs=0;
        for(let i=0;i<rgba.length;i+=4) if(rgba[i]>16 || rgba[i+1]>16 || rgba[i+2]>19) glyphs++;
        return glyphs;
      },png.toString('base64'));
    }
    await page.waitForTimeout(150);
    assert.ok(await pixels()>200,'Expected glyphs before resizing');
    const edge=await pixels({x:480,y:906,width:600,height:4});
    await evaluate(`Object.defineProperty(document,'hasFocus',{value:()=>false,configurable:true});window.dispatchEvent(new Event('blur'))`);
    await page.setViewportSize({width:1810,height:1080});
    await page.waitForTimeout(220);
    assert.equal(await scene.getAttribute('data-ag-cs-win-blur'),'1');
    assert.ok(await pixels()>200,'A paused maximize must not erase the last painted frame');
    assert.deepEqual([restoredPets,await paintedPets()],[4,4],'Keep all sprites painted after restore and maximize before focus returns');
    const pausedAspect=await page.locator('#waves').evaluate(c=>c.width/c.height);
    await evaluate('delete document.hasFocus');
    await page.setViewportSize({width:1820,height:1080});
    await page.waitForTimeout(200);
    assert.equal(await scene.getAttribute('data-ag-cs-win-blur'),'0','Resize must reconcile the foreground state without a click');
    assert.equal(await page.locator('html').getAttribute('data-ag-cs-win-blur'),'0','Companions must resume too');
    assert.ok(await pixels()>200,'Maximized renderer must repaint without pointer input');
    await page.setViewportSize({width:1350,height:910});
    await page.waitForTimeout(170);
    assert.ok(await pixels()>200,'Restore must repaint without pointer input');
    assert.equal(await paintedPets(),4);
    const dragWork=await evaluate(`(async()=>{
      const pane=document.querySelector('main'),wave=document.querySelector('prism-ambient').shadowRoot.getElementById('waves');
      const widths=[],tick=()=>new Promise(r=>requestAnimationFrame(r));
      const observer=new MutationObserver(()=>widths.push(wave.width));
      observer.observe(wave,{attributes:true,attributeFilter:['width']});
      try {
        for (let i=1;i<=6;i++) {
          pane.style.right=(i*5)+'px';
          window.dispatchEvent(new Event('resize'));
          await tick();
        }
        await new Promise(r=>setTimeout(r,190));await tick();
        return widths;
      } finally {observer.disconnect();pane.style.removeProperty('right');window.dispatchEvent(new Event('resize'));}
    })()`);
    console.log('Glyph buffer widths during edge drag:',dragWork);
    assert.deepEqual(dragWork,[1080],'Stretch during a small resize burst, rebuild once at the final size');
    await page.waitForFunction(()=>document.querySelector('prism-ambient').shadowRoot.getElementById('waves').width===1110);
    await aligned();
    assert.equal(await paintedPets(),4);
    // A responsive layout can collapse the editor before the next size is available.
    await page.locator('.box').evaluate(async box=>{
      const frames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      box.style.width='0px';
      await frames();
      box.style.removeProperty('width');
      await frames();
    });
    const mounted=await page.locator('main > prism-ambient').count();
    assert.ok(edge>600,'The native footer must not cover the last rows of glow');
    assert.ok(Math.abs(pausedAspect-1570/1020)<.003,'A visible blurred window should have a correctly sized still frame');
    assert.equal(mounted,1,'An editor that regains its width must not need a click to recover');
    for (const dpr of [1.1,1]) {
      await cdp.send('Emulation.setDeviceMetricsOverride',{width:1350,height:910,mobile:false,deviceScaleFactor:dpr});
      await evaluate(`window.dispatchEvent(new Event('resize'))`);
      await page.waitForFunction(w=>document.querySelector('prism-ambient').shadowRoot.getElementById('waves').width===w,Math.round(1110*dpr));
    }
    await page.locator('.buttons button').last().evaluate(el=>el.setAttribute('aria-label','Stop generating'));
    await page.locator('#light[data-phase=start],#light[data-phase=running]').waitFor();
    await page.locator('.buttons button').last().evaluate(el=>el.setAttribute('aria-label','Send'));
    await page.locator('#light[data-phase=complete]').waitFor();
    const runEvents=await evaluate(`(async()=>{
      const events=[];
      for (;;) {
        const msg=await Promise.race([Promise.resolve(window.prismNext()),new Promise(r=>setTimeout(r,500))]);
        if (!msg) return events;
        if (msg.startsWith('run:')) events.push(msg);
        if (msg==='run:off') return events;
      }
    })()`);
    assert.deepEqual(runEvents,['run:on','run:off'],'Notify the usage scheduler only at run boundaries');
    const stop=page.locator('.buttons button').first();
    await stop.evaluate(el=>{el.hidden=true;el.setAttribute('aria-label','停止');});
    await page.waitForTimeout(100);
    assert.notEqual(await page.locator('#light').getAttribute('data-phase'),'start','Ignore inactive controls');
    await stop.evaluate(el=>el.hidden=false);
    await page.locator('#light[data-phase=start],#light[data-phase=running]').waitFor();
    await stop.evaluate(el=>el.setAttribute('aria-label','Plus'));
    await page.locator('#light[data-phase=complete]').waitFor();
    // The app can replace the control in its own click handler, before the next measurement.
    await stop.evaluate(el=>{
      el.dataset.testid='input-cancel-button';
      el.innerHTML='<span>Stop</span>';
      el.onclick=()=>{delete el.dataset.testid;el.textContent='Plus';el.onclick=null;};
    });
    await page.locator('#light[data-phase=start],#light[data-phase=running]').waitFor();
    await stop.locator('span').click();
    await page.locator('#light[data-phase=idle],#light[data-phase=complete]').waitFor();
    assert.equal(await page.locator('#light').getAttribute('data-phase'),'idle','Stopping a task must not trigger completion');
    await stop.evaluate(el=>el.setAttribute('aria-label','停止生成'));
    await page.locator('#light[data-phase=start],#light[data-phase=running]').waitFor();
    await page.locator('.buttons button').last().click();
    await stop.evaluate(el=>el.setAttribute('aria-label','Plus'));
    await page.locator('#light[data-phase=complete]').waitFor();
    await page.evaluate(()=>document.querySelector('prism-ambient').remove());
    await page.locator('main > prism-ambient').waitFor();
    assert.ok(await page.locator('#snow').isVisible());
    await page.locator('.ProseMirror').pressSequentially('test');
    const snow=page.locator('#snow canvas');
    await snow.waitFor();
    await snow.waitFor({state:'detached'});
    assert.equal(await page.locator('#meter').evaluate(el=>getComputedStyle(el).getPropertyValue('--accent')),'#bc9bff');
    const meter=page.locator('#meter');
    await meter.waitFor();
    const sendButton=page.locator('.buttons button').last();
    const toolbarFit=()=>page.waitForFunction(()=>{
      const m=document.querySelector('prism-codex').shadowRoot.querySelector('#meter.inline');
      if (!m) return false;
      const r=m.getBoundingClientRect();
      return [...document.querySelector('.buttons').children].every(node=>{
        const b=node.getBoundingClientRect();
        return r.right<=b.left-8 || r.left>=b.right+8;
      });
    });
    const original=await meter.boundingBox();
    await sendButton.evaluate(el=>el.style.width='390px');
    await toolbarFit();
    assert.ok((await meter.boundingBox()).x<original.x-100,'Track a wider native control without a viewport or editor resize');
    await sendButton.evaluate(el=>el.style.removeProperty('width'));
    await page.waitForFunction(x=>document.querySelector('prism-codex').shadowRoot.querySelector('#meter').getBoundingClientRect().x===x,original.x);
    await sendButton.evaluate(el=>{
      const ring=document.createElement('span');
      ring.id='native-gauge';ring.style.cssText='width:22px;height:22px';
      ring.ariaLabel='Context usage: 38.5%';el.before(ring);
    });
    const gauge=page.locator('#native-gauge');
    const context=page.locator('#meter .meter-copy b');
    const reading=async (label,expected)=>{
      await gauge.evaluate((el,value)=>el.ariaLabel=value,label);
      await context.filter({hasText:expected}).waitFor();
    };
    await toolbarFit();
    await context.filter({hasText:'39%'}).waitFor();
    await meter.click();
    const popup=page.locator('#telemetry');
    assert.match(await popup.innerText(),/Codex.*39%/);
    assert.doesNotMatch(await popup.innerText(),/Token/,'Do not infer token counts from a percentage');
    await reading('上下文用量：64％','64%');
    assert.match(await popup.locator('.context-vial').getAttribute('title'),/64%/);
    await page.keyboard.press('Escape');
    for (const label of ['Context usage: -5%','Context usage: 107%','Context usage: 60% left','Cache 75%','Quota 33%']) {
      await reading('Context usage: 0%','0%');
      await reading(label,'--');
    }
    await page.locator('.ProseMirror').evaluate(el=>el.insertAdjacentHTML('beforeend','<span aria-label="Context usage: 97%"></span>'));
    await reading('上下文用量 31%','31%');
    await reading('Model 70%','--');
    await reading('Context usage: 42% used','42%');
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
    assert.doesNotMatch(await meter.getAttribute('title'),/42%/,'Use the verified count when available');
    await gauge.evaluate(el=>el.remove());
    await meter.click();
    assert.ok(await page.locator('#telemetry .context-vial').isVisible());
    assert.equal(await evaluate('typeof window.__agVialCore?.mountPhysicalWaterVial'),'function');
    await page.locator('#side').click();
    assert.equal(await page.locator('#side').getAttribute('data-hit'),'yes');
    assert.ok(await page.locator('#telemetry').isHidden());
    const startup=await evaluate(`({
      dock:document.querySelector('prism-codex').shadowRoot.getElementById('dock').shadowRoot.styleSheets.length,
      slider:!!window.AntigravityCodexEffortSlider
    })`);
    console.log('Unused controls at startup:',startup);
    assert.deepEqual(startup,{dock:0,slider:false},'Do not initialize the unused Dock stylesheet or effort slider');
    await page.locator('#prism').click();
    assert.ok(await page.locator('.prism-dock').isVisible());
    assert.equal(await evaluate('!!window.AntigravityCodexEffortSlider'),false);
    await page.locator('.rail-btn[data-icon=system]').click();
    const shortcut=page.locator('[data-pref=shortcutOnly] [role=switch]');
    const search=page.locator('.dock-search-input');
    assert.notEqual(await search.getAttribute('aria-label'),'搜索设置','Do not impersonate native settings in UI Automation');
    assert.equal(await shortcut.count(),0);
    assert.match(await page.locator('[data-pref=mode]').innerText(),/内嵌模式/);
    if (mac) {
      assert.equal(await page.locator('[data-pref=appLanguage]').count(),0);
      assert.equal(await page.locator('.release button').count(),1);
      assert.match(await page.locator('.release').innerText(),/macOS/);
      assert.match(await page.locator('#prism').getAttribute('title'),/Option/);
      await page.keyboard.press('Alt+Shift+KeyP');
      assert.equal(await page.locator('#prism').getAttribute('aria-expanded'),'false');
      await page.keyboard.press('Alt+Shift+KeyP');
    }
    await page.locator('[data-pref=language] select').selectOption('en');
    assert.deepEqual(await navLabels(),originalLabels,'Prism-only language leaves the host alone');
    assert.notEqual(await search.getAttribute('aria-label'),'Search settings');
    await page.locator('[data-pref=language] select').selectOption('zh-CN');
    await page.locator('.rail-btn[data-icon=appearance]').click();
    await page.locator('.theme[data-value=obsidian]').click();
    const footerPaint=()=>page.locator('.foot').evaluate(n=>[getComputedStyle(n,'::before').backgroundImage,getComputedStyle(n,'::after').backgroundColor]);
    const transparent=['none','rgba(0, 0, 0, 0)'];
    assert.deepEqual(await footerPaint(),transparent);
    for (const key of ['glow','ripple']) await page.locator(`[data-pref=${key}] button`).click();
    assert.match((await footerPaint())[0],/linear-gradient/);
    assert.equal((await footerPaint())[1],'rgb(14, 14, 17)');
    const tint=page.locator('[data-pref=tint] input');
    await tint.fill('10');
    assert.deepEqual(await footerPaint(),transparent);
    await tint.fill('0');
    assert.match((await footerPaint())[0],/linear-gradient/);
    for (const key of ['glow','ripple']) await page.locator(`[data-pref=${key}] button`).click();
    const color=()=>page.evaluate(()=>getComputedStyle(document.body).backgroundColor);
    assert.equal(await color(),'rgb(14, 14, 17)');
    await page.locator('.theme[data-value=crystal]').click();
    assert.deepEqual(await footerPaint(),transparent);
    assert.equal(await color(),'rgb(244, 247, 251)');
    const shell=()=>page.evaluate(()=>{
      const get=sel=>getComputedStyle(document.querySelector(sel));
      const dock=document.querySelector('prism-codex').shadowRoot.getElementById('dock');
      return [document.documentElement.dataset.theme,get('body').backgroundColor,get('#side').backgroundColor,
        get('main').backgroundColor,get('#side').color,get('.buttons').backgroundColor,getComputedStyle(dock).getPropertyValue('--swiss-canvas').trim()];
    });
    const checkPalette=async(mode,base,ink,card,hex)=>assert.deepEqual(await shell(),[mode,base,base,base,ink,card,hex]);
    const light=()=>checkPalette('light','rgb(244, 247, 251)','rgb(32, 39, 53)','rgb(255, 255, 255)','#f4f7fb');
    const checkCaptionPixels=async expected=>{
      if (mac) return;
      const png=await page.screenshot({clip:{x:1212,y:0,width:138,height:36}});
      const samples=await page.evaluate(async data=>{
        const img=await createImageBitmap(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/png'}));
        const ctx=new OffscreenCanvas(138,36).getContext('2d');
        ctx.drawImage(img,0,0,138,36);img.close();
        return [23,69,115].map(x=>[...ctx.getImageData(x,18,1,1).data]);
      },png.toString('base64'));
      assert.deepEqual(samples,Array(3).fill([...expected,255]),'Paint behind all three native controls');
    };
    await light();
    assert.deepEqual(await captionPaint(),backing('rgb(32, 39, 53)'),'Crystal with white native symbols');
    await checkCaptionPixels([32,39,53]);
    await page.mouse.move(1320,12);
    assert.equal(await page.evaluate(()=>document.elementFromPoint(innerWidth-16,12)?.tagName!=='PRISM-CODEX'),true);
    await captionBox(124,32);
    assert.deepEqual(await captionPaint(),backing('rgb(32, 39, 53)',124,32));
    await captionBox(138,36);
    await page.emulateMedia({colorScheme:'light'});
    assert.equal(await captionPaint(),null,'Native colors caught up');
    await page.emulateMedia({colorScheme:'dark'});
    await page.evaluate(()=>document.documentElement.dataset.theme='dark');
    await light();
    await page.locator('.theme[data-value=charcoal]').click();
    await checkPalette('dark','rgb(20, 20, 19)','rgb(245, 241, 235)','rgb(32, 31, 29)','#141413');
    assert.equal(await captionPaint(),null);
    await page.locator('.head-btn[data-icon=theme]').click();
    await checkPalette('light','rgb(246, 244, 238)','rgb(48, 44, 38)','rgb(255, 253, 248)','#f6f4ee');
    assert.deepEqual(await captionPaint(),backing('rgb(48, 44, 38)'),'Alabaster with white native symbols');
    await checkCaptionPixels([48,44,38]);
    await page.emulateMedia({colorScheme:'dark'});
    await page.locator('[data-pref=theme] [role=switch]').click();
    await checkPalette('dark','rgb(14, 14, 17)','rgb(244, 244, 247)','rgb(22, 22, 27)','#0e0e11');
    await page.emulateMedia({colorScheme:'light'});
    await page.waitForFunction(()=>document.documentElement.dataset.theme==='light');
    await light();
    assert.equal(await captionPaint(),null,'Automatic mode needs no backing');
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
    assert.equal(await page.locator('.daily-cell:enabled').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(113, 68, 188)','Embedded heatmap uses the light iris accent');
    assert.ok(await meter.isHidden());
    assert.equal(await page.locator('.ag-v2-mascot-actor').count(),4);
    const unobstructed=async()=>{
      const {heading,studio,pets,box,chart}=await page.evaluate(async()=>{
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const root=document.querySelector('prism-codex').shadowRoot;
        const bounds=node=>{
          const {top,bottom,height}=node.getBoundingClientRect();
          return {top,bottom,height};
        };
        return {heading:bounds(document.querySelector('#welcome')),studio:bounds(root.querySelector('#studio')),
          pets:bounds(root.querySelector('#companions')),box:bounds(document.querySelector('.box')),chart:bounds(root.querySelector('.daily'))};
      });
      assert.ok(studio.height>=90 && studio.bottom<=pets.top && pets.bottom<=box.top,JSON.stringify({studio,pets,box}));
      for (const block of [studio,pets]) assert.ok(block.bottom<=heading.top-8 || block.top>=heading.bottom+8,
        `Leave space for the native new chat greeting: ${JSON.stringify({block,heading})}`);
      assert.ok(chart.height>=40 && chart.top>=studio.top && chart.bottom<=studio.bottom,
        `Keep the heatmap in view on short windows: ${JSON.stringify({studio,chart})}`);
    };
    await page.evaluate(()=>{
      const title=document.createElement('h1');
      title.id='welcome';title.textContent='我们要构建什么？';
      title.style.cssText='position:absolute;bottom:calc(38% + 215px);margin:0;left:15%;width:70%;line-height:44px;text-align:center';
      document.querySelector('main').prepend(title);
    });
    await unobstructed();
    await page.locator('#welcome').evaluate(node=>node.style.bottom='calc(38% + 170px)');
    await unobstructed();
    await page.locator('#welcome').evaluate(node=>{
      const wrapper=document.createElement('div');
      wrapper.id=node.id;wrapper.style.cssText=node.style.cssText;
      wrapper.style.bottom='calc(38% + 215px)';
      wrapper.innerHTML='<span>What should we build?</span>';
      node.replaceWith(wrapper);
    });
    await page.setViewportSize({width:950,height:770});
    await unobstructed();
    await page.locator('#welcome').evaluate(node=>node.append(document.createElement('br'),'A second line'));
    await unobstructed();
    await page.locator('#welcome').evaluate(node=>{
      node.replaceChildren();
      node.style.cssText='position:absolute;inset:0 0 58%;pointer-events:none';
    });
    await page.setViewportSize({width:1170,height:910});
    await page.waitForFunction(()=>document.querySelector('prism-codex').shadowRoot.getElementById('studio').offsetHeight===282);
    await page.locator('#welcome').evaluate(node=>node.remove());
    assert.equal(await page.locator('.daily-cell:enabled').count(),1,'Preserve history through title changes');
    const marquee=page.locator('#composer-marquee');
    const target=page.locator('.ProseMirror');
    const hover=async x=>target.hover({position:{x,y:14}});
    await hover(75);
    assert.equal(await marquee.isVisible(),false);
    await page.locator('#prism').click();
    const follow=page.locator('[data-pref=marquee] [role=switch]');
    assert.equal(await follow.getAttribute('aria-checked'),'false');
    await follow.click();
    await page.locator('#prism').click();
    await hover(75);
    await marquee.waitFor();
    const glowAt=async()=>{
      const {x,y,width}=await marquee.boundingBox();
      const png=await page.screenshot({clip:{x,y,width,height:4}});
      return page.evaluate(async data=>{
        const img=await createImageBitmap(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/png'}));
        const ctx=new OffscreenCanvas(img.width,img.height).getContext('2d');
        ctx.drawImage(img,0,0);img.close();
        return [75,460].map(x=>{
          const rgba=ctx.getImageData(x-40,0,80,4).data;
          let count=0;
          for(let i=0;i<rgba.length;i+=4) if(rgba[i+2]-rgba[i+1]>65 && rgba[i]-rgba[i+1]>18) count++;
          return count;
        });
      },png.toString('base64'));
    };
    assert.notEqual(await marquee.evaluate(el=>getComputedStyle(el).maskImage),'none');
    assert.deepEqual(await marquee.boundingBox(),await page.locator('.box').boundingBox());
    assert.equal(await marquee.evaluate(el=>getComputedStyle(el).color),'rgb(113, 68, 188)');
    assert.ok(await marquee.evaluate(el=>el.getAnimations({subtree:true}).length>0));
    const left=await glowAt();
    await hover(460);
    const right=await glowAt();
    console.log('Marquee accent pixels:',{left,right});
    assert.ok(left[0]>40 && left[1]<5 && right[0]<5 && right[1]>40,'The accent follows the pointer across the border');
    await target.click({position:{x:40,y:15}});
    assert.equal(await target.evaluate(el=>document.activeElement===el),true);
    await page.emulateMedia({reducedMotion:'reduce'});
    await marquee.waitFor({state:'hidden'});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.waitForFunction(()=>document.querySelector('prism-codex').shadowRoot.querySelector('.prism-body').dataset.agCsMotion==='ultra');
    await hover(120);
    await marquee.waitFor();
    await page.locator('#side').hover();
    await marquee.waitFor({state:'hidden'});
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
    await hover(70);
    await marquee.waitFor();
    await send({type:'active',value:false});
    assert.equal(await marquee.isHidden(),true);
    await send({type:'active',value:true});
    await page.locator('.buttons').evaluate(el=>el.insertAdjacentHTML('beforeend','<button id="native-gauge" aria-label="Context usage: 33%"></button>'));
    await context.filter({hasText:'33%'}).waitFor();
    await page.evaluate(()=>history.pushState(null,'','/local/01234567-89ab-4cde-8901-234567890124'));
    assert.equal((await nextView())?.id,'01234567-89ab-4cde-8901-234567890124');
    assert.doesNotMatch(await context.innerText(),/33%/,'Do not carry a reused ring over to a new thread');
    await reading('Context usage: 34%','34%');
    await send({type:'stats',revision:3,stats:{last:{total:450},window:1000}});
    assert.doesNotMatch(await meter.innerText(),/45%/);
    await send({type:'usage',status:'ok',model:'demo',effort:'high',models:[{name:'demo',label:'Demo',levels:['low','high'],normal:'high'}],limits:[]});
    await page.locator('#prism').click();
    await page.locator('.rail-btn[data-icon=ai]').click();
    await page.locator('.effort-track .ces-track').waitFor();
    assert.equal(await evaluate('!!window.__agCodexEffortSliderInstance'),false,'Only the local control should be mounted');
    await page.locator('[data-pref=localStats] button').click();
    await page.locator('#prism').click();
    assert.equal((await nextView()).id,undefined);
    await page.evaluate(id=>history.pushState(null,'','/local/'+id),id);
    await meter.waitFor();
    const view=await nextView();
    assert.ok(view && !view.home && !view.id && !view.title);
    await reading('Context usage: 36%','--');
    await toolbarFit();
    assert.doesNotMatch(await meter.getAttribute('title'),/36%/,'Local statistics opt-out includes the native reading');
    await page.locator('#prism').click();
    await page.locator('[data-pref=localStats] button').click();
    await page.locator('#prism').click();
    const restored=await nextView();
    assert.ok(restored.id===id && !restored.title);
    await send({type:'stats',revision:restored.revision,stats:{last:{total:750},window:1000}});
    assert.match(await meter.innerText(),/75%/);
    await page.evaluate(()=>document.querySelector('main').remove());
    await page.locator('#conversation').waitFor({state:'hidden'});
    assert.equal(await page.locator('prism-ambient').count(),0);
    assert.equal((await nextView()).visible,false);
    await nativeLang('en-US');
    assert.deepEqual(await navLabels(),englishLabels);
    await evaluate('window.prismDispose()');
    assert.equal(await caption.count(),0);
    assert.deepEqual(await navLabels(),originalLabels,'Restore labels on detach');
    assert.equal(await evaluate('typeof window.prismNext'),'undefined');
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');
    assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute('data-ag-cs-theme')),false);
    assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute('data-ag-cs-win-blur')),false);
    assert.equal(await color(),'rgb(170, 187, 204)');
    assert.equal(await page.locator('#prism').count(),0);
    assert.equal(await page.locator('[data-prism-scene]').count(),0);
    assert.equal(await evaluate(bundle),true);
    assert.equal(await evaluate('window.prismNext()'),'stats:on');
    await page.locator('#prism').waitFor({state:'detached',timeout:14500});
    assert.equal(await color(),'rgb(170, 187, 204)');
    assert.deepEqual(errors,[]);
    console.log(`PASS isolated renderer: footer glow (${edge}/2400), paused resize (${pausedAspect.toFixed(3)}), DPI, editor recovery, inline vial, theme, home, typing, route changes and cleanup`);
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
