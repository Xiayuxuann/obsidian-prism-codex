// Isolated Codex renderer adapter, 2026-12-18 by Xiayuxuann. GPL-3.0-only.
function mountPrism(assets) {
  if (!document.body || document.querySelector('prism-codex')) return null;
  const host=document.createElement('prism-codex');
  const root=host.attachShadow({mode:'open'});
  const style=document.createElement('style');
  const theme=document.createElement('style');
  const template=new DOMParser().parseFromString(assets.html,'text/html');
  const app=document.createElement('div');
  app.className='prism-body';
  app.append(...template.body.querySelectorAll(':scope > :not(script)'));
  style.textContent=assets.surface+`\n:host{all:initial;position:fixed;inset:0;pointer-events:none;z-index:10000}
    .prism-body{position:absolute;inset:0;pointer-events:none;font:13px 'Segoe UI','Microsoft YaHei UI',sans-serif;user-select:none}
    #prism,#studio,#meter,#telemetry,#companions{-webkit-app-region:no-drag}`;
  root.append(style,app);
  document.head.append(theme);
  document.body.append(host);
  const bridge=new EventTarget();
  const signal=new AbortController();
  // Remove the isolated UI if the helper crashes without requesting a clean shutdown.
  const messages=[];
  let pending,wake,expiry=setTimeout(dispose,assets.leaseMs);
  function post(message) {
    if (signal.signal.aborted) return;
    if (pending) {clearTimeout(wake);const resolve=pending;pending=null;resolve(message);}
    else if (messages.length<64) messages.push(message);
  }
  window.prismNext=()=>{
    clearTimeout(expiry);
    expiry=setTimeout(dispose,assets.leaseMs);
    if (messages.length) return messages.shift();
    wake=setTimeout(()=>post('idle'),assets.leaseMs/2);
    return new Promise(resolve=>pending=resolve);
  };
  const dispatch=data=>bridge.dispatchEvent(new MessageEvent('message',{data}));
  const listen=(name,fn,opts={})=>window.addEventListener(name,fn,{
    ...(typeof opts==='boolean'?{capture:opts}:opts),signal:signal.signal
  });
  let editor,area,body,header,home,previous,raf,serial=0,statsMode='off',layoutKey,pathname;
  const regionSelector='[class~="group/thread-scroll-layout"],[class~="group/home-composer-layout"]';
  const editorSelector='.ProseMirror[contenteditable=true]';
  const controlSelector='button,[role=button],[role=combobox],select';
  function composerBox(input,region) {
    // The rich text editor can be nested in a scroll wrapper, separate from its toolbar.
    const parent=input?.parentElement;
    let node=parent;
    for (let depth=0;node && node!==region && depth<6;depth++,node=node.parentElement) {
      if (node.querySelector(controlSelector)) return node;
    }
    return parent;
  }
  const rect=el=>{
    if (!el) return null;
    const {x,y,width:w,height:h}=el.getBoundingClientRect();
    return {x,y,w,h};
  };
  function slot(input,box) {
    if (home || !box || !input) return null;
    const buttons=Array.from(body.querySelectorAll(controlSelector),rect)
      .filter(b=>b.w>0 && b.h>0 && b.y>=input.y+input.h-1 && b.y+b.h<=box.y+box.h+1).sort((a,b)=>a.x-b.x);
    if (buttons.length<2) return null;
    const y=Math.max(...buttons.map(b=>b.y)), h=Math.min(...buttons.map(b=>b.y+b.h))-y;
    if (h<18) return null;
    let best=null, x=buttons[0].x+buttons[0].w;
    for (const b of buttons.slice(1)) {
      if (b.x-x>=(best?.w||78)) best={x,y,w:b.x-x,h};
      x=Math.max(x,b.x+b.w);
    }
    return best;
  }
  const queue=()=>{if (!raf && !signal.signal.aborted) raf=requestAnimationFrame(measure);};
  const resize=new ResizeObserver(queue);
  const mutations=new MutationObserver(records=>{
    if (raf) return;
    if (pathname!==location.pathname || (editor && !editor.isConnected) || (area && !area.isConnected)) return queue();
    for (const r of records) {
      if (r.target===area || r.target===editor || r.target.contains(area) ||
          (body?.contains(r.target) && !editor.contains(r.target)) || r.target.closest?.('.text-conversation-title')) return queue();
      if (editor?.contains(r.target)) continue;
      if (r.type==='attributes' && r.target.matches(editorSelector)) return queue();
      for (const n of r.addedNodes) if (n.nodeType===1 && (n.matches('.ProseMirror,.text-conversation-title') ||
          n.querySelector('.ProseMirror,.text-conversation-title'))) return queue();
    }
  });
  function measure() {
    raf=0;
    pathname=location.pathname;
    const available=el=>el.isConnected && el.closest(regionSelector) && el.getBoundingClientRect().width>100;
    const candidate=editor?.matches(editorSelector) && available(editor) ? editor : [...document.querySelectorAll(editorSelector)].find(available);
    const region=candidate?.closest(regionSelector);
    home=!!region?.classList.contains('group/home-composer-layout');
    const pane=home ? region.closest('[class~="[container-name:home-main-content]"]')||region : region;
    const bar=document.querySelector('.shell-header-controls');
    const container=composerBox(candidate,region);
    if (editor!==candidate || pane!==area || header!==bar || body!==container) {
      editor=candidate;area=pane;header=bar;body=container;
      resize.disconnect();
      for (const node of [area,editor,body,header]) if (node) resize.observe(node);
    }
    const track=!home && editor && (statsMode==='on' || statsMode==='thread');
    const id=track ? pathname.match(/^\/(?:local|thread|conversation)\/([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})\/?$/i)?.[1] : undefined;
    const title=track && !id ?
      document.querySelector('.text-conversation-title')?.textContent?.trim().slice(0,512)||'' : '';
    const key=JSON.stringify([!!editor,home,title,pathname,statsMode]);
    if (key!==layoutKey) {
      layoutKey=key;
      // Only a validated local rollout ID or its unique title is needed, never editor content.
      post('view:'+JSON.stringify({revision:++serial,home,visible:!!editor,title,id}));
    }
    const thread=rect(area),composer=rect(editor),box=rect(body);
    const data={type:'layout',home,thread,composer,box,footer:slot(composer,box),revision:serial,viewport:{w:innerWidth,h:innerHeight}};
    const signature=JSON.stringify(data);
    if (signature!==previous) {previous=signature;dispatch(data);}
  }
  let currentPalette;
  function palette(name,accent) {
    const key=name+':'+accent;
    if (key===currentPalette) return;
    currentPalette=key;
    const schemes={obsidian:['dark','#0e0e11','#09090b','#16161b','#f4f4f7','#c4c6cf'],
      charcoal:['dark','#141413','#10100f','#201f1d','#f5f1eb','#cfc9c1'],
      crystal:['light','#f4f7fb','#e8eef6','#ffffff','#202735','#505e72'],
      alabaster:['light','#f6f4ee','#ebe6dc','#fffdf8','#302c26','#675f52']};
    if (!Object.hasOwn(schemes,name)) {theme.textContent='';return;}
    const [mode,bg,side,card,ink,muted]=schemes[name];
    const props={};
    const assign=(keys,value)=>keys.split(' ').forEach(k=>props[k]=value);
    assign('color-scheme',mode);
    assign('--color-surface --color-token-bg-primary --color-token-main-surface-primary --app-color-background-surface --color-background-primary-surface',bg);
    assign('--app-color-background-shell --app-color-background-surface-under --color-token-side-bar-background --color-token-bg-secondary',side);
    assign('--color-surface-elevated-secondary --app-color-background-control --app-color-background-card --app-color-background-editor-opaque --app-color-background-elevated-primary --app-color-background-elevated-primary-opaque --app-color-background-elevated-secondary --app-color-background-application-menu --color-token-dropdown-background --color-background-control-opaque',card);
    assign('--color-text --color-text-primary --color-text-emphasis --color-text-prose --color-token-foreground --color-token-text-primary --app-color-text-foreground --app-color-foreground-application-menu --color-token-dropdown-foreground',ink);
    assign('--color-text-secondary --color-text-tertiary --color-token-text-secondary --color-token-text-tertiary --app-color-text-foreground-secondary --app-color-text-foreground-tertiary',muted);
    assign('--app-color-text-accent --app-color-icon-accent --color-text-accent',accent);
    assign('--color-border --color-border-subtle --color-token-border-default',`color-mix(in srgb,${ink} 14%,transparent)`);
    theme.textContent=`html:root,html:root body{${Object.entries(props).map(([k,v])=>`${k}:${v}!important;`).join('')}background-color:${bg}!important;color:${ink}!important;}`;
  }
  const close=new EventTarget();
  function dispose() {
    if (signal.signal.aborted) return;
    clearTimeout(wake);clearTimeout(expiry);
    signal.abort();mutations.disconnect();resize.disconnect();cancelAnimationFrame(raf);
    close.dispatchEvent(new Event('pagehide'));
    theme.remove();host.remove();
    messages.length=0;pending?.(null);pending=null;
    delete window.prismNext;delete window.prismReceive;delete window.prismDispose;
  }
  window.prismDispose=dispose;
  window.prismReceive=data=>{dispatch(data);};
  listen('pagehide',dispose);
  bridge.postMessage=msg=>{
    if (msg.startsWith('stats:')) {statsMode=msg.slice(6);queue();}
    if (msg==='ready') {
      listen('pointermove',ev=>{if(!ev.composedPath().includes(host)) dispatch({type:'pointer',x:ev.clientX,y:ev.clientY});},{passive:true});
      listen('pointerdown',ev=>{
        if (ev.composedPath().includes(host)) return;
        dispatch({type:'outside'});dispatch({type:'pointer',x:ev.clientX,y:ev.clientY,burst:true});
      },true);
      listen('input',ev=>{if(editor?.contains(ev.target)) dispatch({type:'typing'});},true);
      listen('resize',queue);listen('popstate',queue);
      window.navigation?.addEventListener('currententrychange',queue,{signal:signal.signal});
      mutations.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','contenteditable']});
      listen('focus',()=>dispatch({type:'active',value:true}));
      listen('blur',()=>dispatch({type:'active',value:false}));
      document.addEventListener('visibilitychange',()=>dispatch({type:'active',value:!document.hidden,hidden:document.hidden}),{signal:signal.signal});
      dispatch({type:'active',value:!document.hidden,hidden:document.hidden});
      measure();
    }
    if (!msg.startsWith('zones:') && !msg.startsWith('error:') && msg!=='drag' && msg!=='release') post(msg);
  };
  return {assets,root,app,bridge,palette,host,signal:signal.signal,
    listen:(name,fn,opts)=>name==='pagehide'?close.addEventListener(name,fn):listen(name,fn,opts)};
}
