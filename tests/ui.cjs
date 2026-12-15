// Run from the repository with Playwright and Edge. GPL-3.0-only, 2026-12-15.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const {mkdirSync}=require('node:fs');
const base=pathToFileURL(resolve('ui/index.html')).href;
async function checkHost(browser) {
  const page=await browser.newPage({viewport:{width:1400,height:900},deviceScaleFactor:1.5});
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
    for (const selector of ['#conversation','#light','#waves','#horizon']) {
      assert.deepEqual(await page.locator(selector).boundingBox(),{x:box.x,y:box.y,width:box.w,height:box.h});
    }
    const hits=await page.evaluate(()=>{
      reportZones();
      return zones().slice(1);
    });
    assert.equal(hits.length,4);
    assert.ok(hits.every(([l,t,r,b])=>l>=box.x && t>=box.y && r<=box.x+box.w && b<=box.y+box.h));
  }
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
  await icon.click();
  assert.ok(await page.locator('.prism-dock').isVisible());
  await icon.click();
  assert.ok(await page.locator('.prism-dock').isHidden());
  await layout(null);
  assert.ok(await view.isHidden());
  assert.equal(await page.evaluate(()=>zones().length),1);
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
  await tab('appearance');await click('.theme:nth-child(3)');
  assert.equal(await lookup('#dock').getAttribute('data-theme'),'light');
  await lookup('input[type=search]').fill('环境光');
  assert.equal(await lookup('.ctrl-row').count(),1);
  await tab('mascot');
  await click('.pet-options button');assert.equal(await count(),3);
  await click('.pet-options button');assert.equal(await count(),4);
  await page.getByRole('button',{name:'加入迷你伙伴'}).click();
  assert.ok(await lookup('.ag-v2-mini-crab-canvas').count()>0);
  await click('[data-pref=winter] button');
  assert.ok(await page.evaluate(()=>{typing(true);return snowfall.getStatus().particleCount>0;}));
  await page.getByRole('button',{name:'羁绊图鉴'}).click();
  assert.equal(await lookup('.ag-cs-codex-entry').count(),18);
  await page.keyboard.press('Escape');
  await tab('wallpaper');
  const file=page.waitForEvent('filechooser');
  await page.getByRole('button',{name:'选择图片或视频'}).click();
  await (await file).setFiles(`build/dock-${width}.png`);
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
  try {await checkHost(browser);for(const size of [1280,390,320]) await check(browser,size);}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
