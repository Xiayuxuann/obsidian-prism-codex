// Isolated Codex renderer adapter modified 2026-12-31 by Xiayuxuann. GPL-3.0-only.
async function mountPrism(assets) {
  if (!document.body || window.prismDispose) return null;
  if (document.querySelector('prism-codex')) {
    // A previous helper can exit before its isolated renderer has finished cleanup.
    // Never remove another renderer or mount two interfaces on the same page.
    await new Promise(resolve=>{
      const observer=new MutationObserver(()=>{ if (!document.querySelector('prism-codex')) finish(); });
      const timeout=setTimeout(finish,assets.leaseMs+250);
      function finish() { clearTimeout(timeout); observer.disconnect(); resolve(); }
      observer.observe(document.body,{childList:true});
    });
    if (!document.body || document.querySelector('prism-codex')) return null;
  }
  const host=document.createElement('prism-codex');
  const root=host.attachShadow({mode:'open'});
  const scene=document.createElement('prism-ambient');
  const background=scene.attachShadow({mode:'open'});
  const shared=new CSSStyleSheet();
  shared.replaceSync(assets.surface);
  root.adoptedStyleSheets=[shared];
  background.adoptedStyleSheets=[shared];
  const style=document.createElement('style');
  const theme=document.createElement('style');
  const template=new DOMParser().parseFromString(assets.html,'text/html');
  assets.html=assets.surface=null;
  const app=document.createElement('div');
  app.className='prism-body';
  app.append(...template.body.querySelectorAll(':scope > :not(script)'));
  style.textContent=`:host{all:initial;position:fixed;inset:0;pointer-events:none;z-index:10000}
    .prism-body{position:absolute;inset:0;pointer-events:none;font:13px 'Segoe UI','Microsoft YaHei UI',sans-serif;user-select:none}
    #prism,#studio,#meter,#telemetry,#companions{-webkit-app-region:no-drag}`;
  root.append(style,app);
  background.append(app.querySelector('#light'));
  scene.setAttribute('aria-hidden','true');
  scene.style.cssText='position:absolute;inset:0;z-index:-1;overflow:hidden;pointer-events:none;contain:strict';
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
  let editor,area,body,header,waiting,home,previous,raf,caretFrame,serial=0,statsMode='off',layoutKey,pathname;
  let lastActivity,resizeCheck,composing=false,neighbors=[];
  let moveFrame=0,moveTarget,moveX,moveY,mouseLike,tracking=false;
  function cancelMove() {
    if (moveFrame) cancelAnimationFrame(moveFrame);
    moveFrame=0;moveTarget=null;
  }
  function leave() {
    cancelMove();
    if (!tracking) return;
    tracking=false;
    dispatch({type:'leave'});
  }
  function flushMove() {
    const target=moveTarget;
    moveFrame=0;moveTarget=null;
    if (!area?.contains(target) || !target.isConnected || target.closest?.(overlaySelector)) return leave();
    const inComposer=mouseLike && body?.contains(target);
    tracking=true;
    dispatch({type:'pointer',x:moveX,y:moveY,inComposer,foreground:inComposer || !!target.closest?.(interactiveSelector)});
  }
  function cancelInput() {
    cancelAnimationFrame(caretFrame);caretFrame=0;
    if (composing) dispatch({type:'interaction',kind:'end'});
    composing=false;
  }
  function queueTyping() {
    if (caretFrame || !bridge.typing || document.hidden) return;
    caretFrame=requestAnimationFrame(()=>{
      caretFrame=0;
      if (!editor?.isConnected || composing) return;
      const selection=bridge.needsCaret() ? document.getSelection() : null;
      const rect=selection?.rangeCount && editor.contains(selection.focusNode) ? selection.getRangeAt(0).getBoundingClientRect():null;
      dispatch({type:'typing',x:rect?.height ? rect.x:undefined});
    });
  }
  function syncActivity() {
    const hidden=document.hidden, value=!hidden && document.hasFocus();
    const state=hidden?'hidden':value?'focused':'blurred';
    if (state===lastActivity) return;
    const restoring=lastActivity==='hidden';
    lastActivity=state;
    if (!value) {cancelInput();leave();}
    if (hidden) {
      clearTimeout(resizeCheck);
      cancelAnimationFrame(raf);raf=0;
      mutations.disconnect();resize.disconnect();homeStyles.disconnect();
    }
    // Resolve an editor or route replaced during sleep before painting the first visible frame.
    if (restoring) observeLayout();
    post(value?'activity:on':'activity:off');
    dispatch({type:'active',value,hidden});
  }
  function viewportResize() {
    if (document.hidden) return;
    queue();
    // Windows may return focus to the renderer after the last maximize event.
    clearTimeout(resizeCheck);
    resizeCheck=setTimeout(syncActivity,120);
  }
  const regionSelector='[class~="group/thread-scroll-layout"],[class~="group/home-composer-layout"]';
  const editorSelector='.ProseMirror[contenteditable=true]';
  const controlSelector='button,[role=button],[role=combobox],select';
  const gaugeSelector='[aria-label^="上下文用量"],[aria-label^="Context usage" i],[data-context-usage]';
  const toolbarSelector=controlSelector+','+gaugeSelector+',[data-selected-reasoning-effort],[data-composer-navigation-target]';
  const overlaySelector='aside,[data-side-panel-body],[role=dialog],[role=menu],[role=listbox],.monaco-editor';
  const interactiveSelector='button,a,input,select,textarea,label,summary,[contenteditable=true],[role=button],[role=textbox],[role=menuitem],[role=tab],[role=switch]';
  // Keep the ambience below text, without wrapping or moving any Codex children.
  function seat(node) {
    if (scene.parentElement===node && node?.isConnected) return;
    area?.removeAttribute('data-prism-scene');
    scene.remove();
    if (!node) return;
    node.dataset.prismScene=getComputedStyle(node).position==='static'?'relative':'positioned';
    node.append(scene);
  }
  let running=false,stopUntil=0;
  function isStopButton(b) {
    return (b.matches('[data-testid="stop-button"],[data-testid="input-cancel-button"]') ||
      /^(?:stop|interrupt|停止|中断|终止)(?:\b|生成|响应|任务|本轮|输出|$)/i.test(b.ariaLabel||b.title||'')) &&
      !b.closest('[hidden],[aria-hidden=true]') && b.checkVisibility({visibilityProperty:true});
  }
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
  // Codex can render its greeting as a plain sibling rather than a heading. Look only
  // along the Home composer branch, without reading native strings or editor content.
  function homeNeighbors(container,pane) {
    const nodes=new Set(pane.querySelectorAll('h1,h2,[role=heading]'));
    for (let branch=container;branch && branch!==pane;branch=branch.parentElement) {
      for (const node of branch.parentElement.children) {
        if (node!==branch && node!==scene && !node.matches(overlaySelector)) nodes.add(node);
      }
    }
    return [...nodes].filter(node=>node.hasChildNodes() && !container.contains(node) && !node.closest(overlaySelector));
  }
  function homeBands(thread,box) {
    const bands=[];
    for (const node of neighbors) {
      const b=node.getBoundingClientRect();
      if (b.height<10 || b.width<1 || b.right<=box.x || b.left>=box.x+box.w ||
          b.top<thread.y-1 || b.bottom>box.y+1 || !node.checkVisibility({visibilityProperty:true})) continue;
      bands.push({top:b.top-thread.y,bottom:b.bottom-thread.y});
    }
    return bands.sort((a,b)=>b.bottom-a.bottom);
  }
  let watchMeter=false,watched=new Set(),lastContext;
  const readings=new WeakMap();
  function nativeContext(node) {
    const match=node.ariaLabel?.trim().match(/^(?:上下文用量|Context usage)\s*[:：]?\s*(?:已使用|已用)?\s*(\d{1,3}(?:[.,]\d+)?)\s*[%％](?:\s*(?:used|已使用|已用))?$/i);
    if (!match || !node.checkVisibility({visibilityProperty:true}) || node.closest('[aria-hidden=true]')) return null;
    const percent=Number(match[1].replace(',','.'));
    if (percent>100) return null;
    // Codex may reuse the previous conversation's toolbar before refreshing its label.
    const prior=readings.get(node);
    if (prior?.percent===percent && prior.path!==pathname) return null;
    if (prior?.percent!==percent) readings.set(node,{percent,path:pathname});
    return percent/100;
  }
  function toolbar(input,box,track) {
    const next=new Set(),buttons=[];
    let context=null;
    running=false;
    if (!home && body) for (const node of body.querySelectorAll(watchMeter ? toolbarSelector : 'button')) {
      if (editor.contains(node) || node.closest(overlaySelector)) continue;
      if (node.tagName==='BUTTON' && isStopButton(node)) running=true;
      if (!watchMeter) continue;
      next.add(node);
      if (!watched.has(node)) resize.observe(node,{box:'border-box'});
      const b=rect(node);
      if (!b.w || !b.h || b.y<input.y+input.h-1 || b.y+b.h>box.y+box.h+1) continue;
      buttons.push(b);
      if (track && context==null && node.matches(gaugeSelector)) context=nativeContext(node);
    }
    for (const node of watched) if (!next.has(node)) resize.unobserve(node);
    watched=next;
    return {footer:slot(buttons),context};
  }
  function slot(buttons) {
    if (buttons.length<2) return null;
    // A short ring or an extra row of attachments must not collapse the whole gap.
    const row=buttons.filter(b=>b.h>=18).sort((a,b)=>(b.y+b.h/2)-(a.y+a.h/2))[0];
    if (!row) return null;
    const h=Math.min(26,row.h),y=row.y+(row.h-h)/2;
    buttons=buttons.filter(b=>b.y<y+h && b.y+b.h>y).sort((a,b)=>a.x-b.x);
    let best=null, x=buttons[0].x+buttons[0].w;
    for (const b of buttons.slice(1)) {
      if (b.x-x>=(best?.w||78)) best={x,y,w:b.x-x,h};
      x=Math.max(x,b.x+b.w);
    }
    return best;
  }
  const measureFrame=()=>measure(false);
  const queue=()=>{if (!raf && !signal.signal.aborted && !document.hidden) raf=requestAnimationFrame(measureFrame);};
  const resize=new ResizeObserver(queue);
  const homeStyles=new MutationObserver(queue);
  const mutations=new MutationObserver(records=>{
    if (raf) return;
    if (pathname!==location.pathname || (editor && !editor.isConnected) || (area && !area.isConnected)) return queue();
    for (const r of records) {
      if (r.attributeName==='data-app-shell-active-page' || r.target===area || (r.target===editor && r.type==='attributes') || r.target.contains(area) ||
          (body?.contains(r.target) && !editor.contains(r.target)) || r.target.closest?.('.text-conversation-title')) return queue();
      if (editor?.contains(r.target)) continue;
      if (home && area?.contains(r.target)) return queue();
      // Streaming replies and virtualized history cannot replace a still-connected composer.
      // ResizeObserver already covers layout changes, including multiline editor input.
      if (editor && r.target.closest?.('[data-app-action-timeline-scroll]')) continue;
      if (r.type==='attributes' && r.target.matches(editorSelector)) return queue();
      for (const n of r.addedNodes) if (n.nodeType===1 && (n.matches('.ProseMirror,.text-conversation-title') ||
          n.querySelector('.ProseMirror,.text-conversation-title'))) return queue();
    }
  });
  function observeLayout() {
    mutations.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','contenteditable','aria-label','data-testid','data-app-shell-active-page','hidden','aria-hidden','title']});
    cancelAnimationFrame(raf);
    measure(true);
  }
  function measure(reconnect) {
    raf=0;
    if (document.hidden || signal.signal.aborted) return;
    pathname=location.pathname;
    const eligible=el=>el.closest(regionSelector) && !el.closest('[data-app-shell-active-page="false"]');
    const current=editor?.isConnected && editor.matches(editorSelector) && eligible(editor);
    let composer=current ? rect(editor) : null;
    let candidate=composer?.w>100 ? editor : undefined, pending;
    if (!candidate) {
      for (const node of document.querySelectorAll(editorSelector)) {
        if (!eligible(node)) continue;
        pending??=node;
        if (node===editor) continue;
        const bounds=rect(node);
        if (bounds.w>100) {candidate=node;composer=bounds;break;}
      }
      // The composer can collapse for a frame while the thread itself remains visible.
      if (!candidate && current && area?.isConnected && rect(area).w>100) candidate=editor;
      if (candidate) pending=undefined;
      else composer=null;
    }
    const region=candidate?.closest(regionSelector);
    home=!!region?.classList.contains('group/home-composer-layout');
    const pane=home ? region.closest('[class~="[container-name:home-main-content]"]')||region : region;
    const bar=document.querySelector('.shell-header-controls');
    const container=composerBox(candidate,region);
    seat(pane);
    const next=home ? homeNeighbors(container,pane) : [];
    if (reconnect || editor!==candidate || pane!==area || header!==bar || body!==container || waiting!==pending ||
        next.length!==neighbors.length || next.some((node,i)=>node!==neighbors[i])) {
      if (editor!==candidate) cancelInput();
      editor=candidate;area=pane;header=bar;body=container;waiting=pending;
      neighbors=next;
      resize.disconnect();homeStyles.disconnect();
      watched.clear();
      for (const node of [area,editor,body,header,waiting,...neighbors]) if (node) resize.observe(node);
      for (const node of neighbors) homeStyles.observe(node,{attributeFilter:['style']});
    }
    const track=!home && editor && (statsMode==='on' || statsMode==='thread');
    const id=track ? pathname.match(/^\/(?:local|thread|conversation)\/([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})\/?$/i)?.[1] : undefined;
    const title=track && !id && assets.platform!=='darwin' ?
      document.querySelector('.text-conversation-title')?.textContent?.trim().slice(0,512)||'' : '';
    const thread=rect(area),box=rect(body),wasRunning=running;
    const {footer,context}=toolbar(composer,box,track);
    const key=JSON.stringify([!!editor,home,title,pathname,statsMode]);
    if (key!==layoutKey) {
      cancelInput();
      leave();
      stopUntil=0;
      layoutKey=key;
      syncNavigation();
      // Only a validated local rollout ID or its unique title is needed, never editor content.
      post('view:'+JSON.stringify({revision:++serial,home,visible:!!editor,title,id,running:!!track && running}));
    } else if (track && wasRunning!==running) post(running?'run:on':'run:off');
    const data={type:'layout',home,thread,composer,box,footer,running,revision:serial,viewport:{w:innerWidth,h:innerHeight,dpr:devicePixelRatio}};
    if (neighbors.length) data.bands=homeBands(thread,box);
    const signature=JSON.stringify(data);
    if (!running && stopUntil) {
      data.stopped=performance.now()<stopUntil;
      stopUntil=0;
    }
    if (signature!==previous) {previous=signature;dispatch(data);}
    if (context!==lastContext?.value || (context!=null && serial!==lastContext?.revision)) {
      lastContext={type:'context',revision:serial,value:context};
      dispatch(lastContext);
    }
    syncActivity();
  }
  const html=document.documentElement, previousAttrs=new Map();
  let currentPalette,appliedMode;
  function setRoot(name,value) {
    if (!previousAttrs.has(name)) previousAttrs.set(name,html.getAttribute(name));
    if (html.getAttribute(name)!==value) html.setAttribute(name,value);
  }
  // Some desktop builds retain three translated navigation labels across a locale change.
  // Only touch known controls and their exact text nodes, never thread or project names.
  const labels=new Map();
  function restoreNavigation() {
    for (const [node,{key,before,after}] of labels) if (node[key]===after) node[key]=before;
    labels.clear();
  }
  function syncNavigation() {
    const zh=/^zh-(CN|Hans)$/i.test(html.lang);
    if (!zh && !/^en(-US)?$/i.test(html.lang)) return restoreNavigation();
    for (const node of labels.keys()) if (!node.isConnected) labels.delete(node);
    const nav=document.querySelector('[data-sidebar-navigation-root]');
    if (!nav) return;
    function localize(selector,chinese,english,key='nodeValue') {
      const control=nav.querySelector(selector);
      if (!control) return;
      const before=zh?english:chinese, after=zh?chinese:english;
      let node=control;
      if (key==='nodeValue') {
        const walker=document.createTreeWalker(control,NodeFilter.SHOW_TEXT);
        while ((node=walker.nextNode()) && node.nodeValue!==before) {}
      }
      if (!node || node[key]!==before) return;
      if (labels.get(node)?.before===after) labels.delete(node);
      else labels.set(node,{key,before,after});
      node[key]=after;
    }
    localize('[data-sidebar-primary-navigation] [data-codex-tab-conversation-drop-target] button','新聊天','New chat');
    localize('button[data-sidebar-destination="builtin:skills"]','插件','Plugins');
    localize('[data-sidebar-primary-navigation] button:is([aria-label="Search"],[aria-label="搜索"])','搜索','Search','ariaLabel');
  }
  // The host can restore its last disk setting after Prism has painted a newer selection.
  const nativeTheme=new MutationObserver(records=>{
    if (records.some(r=>r.attributeName==='lang')) syncNavigation();
    if (appliedMode && html.dataset.theme!==appliedMode) {
      previousAttrs.set('data-theme',html.getAttribute('data-theme'));
      setRoot('data-theme',appliedMode);
    }
  });
  nativeTheme.observe(html,{attributes:true,attributeFilter:['data-theme','lang']});
  function palette({mode,bg,card,ink,muted,warm},accent,tone) {
    const key=bg+':'+accent;
    if (key===currentPalette) return;
    currentPalette=key;
    appliedMode=mode;
    setRoot('data-theme',mode);
    setRoot('data-ag-cs-theme',mode);
    setRoot('data-ag-cs-palette',warm?'warm':'obsidian');
    setRoot('data-ag-cs-light-preset',warm?'alabaster':'crystal');
    setRoot('data-ag-cs-accent',tone);
    const props={};
    const assign=(keys,value)=>keys.split(' ').forEach(k=>props[k]=value);
    assign('color-scheme',mode);
    assign('--color-surface --color-token-bg-primary --color-token-main-surface-primary --app-color-background-surface --color-background-primary-surface',bg);
    assign('--app-color-background-shell --app-color-background-surface-under --color-token-side-bar-background --color-token-bg-secondary --color-background-panel --color-surface-secondary --color-surface-recovery',bg);
    assign('--color-background-composer-action-bar --color-background-composer-surface --app-color-background-elevated-secondary-opaque --app-color-background-elevated-tertiary-opaque --color-surface-elevated --color-surface-card',card);
    assign('--color-surface-elevated-secondary --app-color-background-control --app-color-background-card --app-color-background-editor-opaque --app-color-background-elevated-primary --app-color-background-elevated-primary-opaque --app-color-background-elevated-secondary --app-color-background-application-menu --color-token-dropdown-background --color-background-control-opaque',card);
    assign('--color-text --color-text-primary --color-text-emphasis --color-text-prose --color-token-foreground --color-token-text-primary --app-color-text-foreground --app-color-foreground-application-menu --color-token-dropdown-foreground',ink);
    assign('--color-text-secondary --color-text-tertiary --color-token-text-secondary --color-token-text-tertiary --app-color-text-foreground-secondary --app-color-text-foreground-tertiary',muted);
    assign('--app-color-icon-primary --color-icon-primary',ink);
    assign('--app-color-icon-secondary --app-color-icon-tertiary --color-icon-secondary --color-icon-tertiary',muted);
    assign('--color-text-inverse --color-text-primary-solid --color-text-composer-primary',bg);
    assign('--app-color-text-accent --app-color-icon-accent --color-text-accent --color-token-text-link-foreground',accent);
    const wash=amount=>`color-mix(in srgb,${ink} ${amount}%,transparent)`;
    assign('--app-color-border --color-border --color-border-subtle --color-token-border-default --app-color-border-application-menu-separator',wash(13));
    assign('--app-color-border-heavy --color-token-border-heavy --color-token-input-border',wash(20));
    assign('--app-color-border-light --color-token-border-light --color-token-text-code-block-background --app-color-simple-scrim',wash(6));
    assign('--color-token-list-hover-background --color-token-interactive-bg-secondary-hover --color-background-primary-ghost-hover --color-background-secondary-ghost-hover',wash(8));
    assign('--color-token-interactive-bg-secondary-selected --app-color-background-accent',`color-mix(in srgb,${accent} 13%,${bg})`);
    // Electron paints native symbols over transparent glass using its own color
    // scheme. Back only the reserved area while the two themes disagree.
    const caption=assets.platform==='darwin'?'':`
      prism-codex {
        --prism-caption-width:max(0px,100vw - env(titlebar-area-x,0px) - env(titlebar-area-width,100vw));
        --prism-caption-height:env(titlebar-area-height,0px);
      }
      @media (prefers-color-scheme:${mode==='light'?'dark':'light'}) and (forced-colors:none) {
        prism-codex::after {content:'';position:fixed;top:env(titlebar-area-y,0px);right:0;
          width:var(--prism-caption-width);height:var(--prism-caption-height);background:${ink};
          pointer-events:none;z-index:10001}
      }`;
    theme.textContent=`${caption}
      html:root,html:root body{${Object.entries(props).map(([k,v])=>`${k}:${v}!important;`).join('')}background-color:${bg}!important;color:${ink}!important;}
      [data-prism-scene]{isolation:isolate}[data-prism-scene=relative]{position:relative}
      [data-prism-scene]:has(> prism-ambient[data-lit]) [data-app-action-timeline-scroll] > :has(> [data-thread-scroll-footer]) {
        &::before, &::after {background:transparent!important}
      }`;
  }
  const close=new EventTarget();
  function dispose() {
    if (signal.signal.aborted) return;
    clearTimeout(wake);clearTimeout(expiry);clearTimeout(resizeCheck);
    cancelMove();
    signal.abort();mutations.disconnect();nativeTheme.disconnect();homeStyles.disconnect();resize.disconnect();cancelAnimationFrame(raf);cancelAnimationFrame(caretFrame);
    close.dispatchEvent(new Event('pagehide'));
    restoreNavigation();
    for (const [name,value] of previousAttrs) {
      if (value==null) html.removeAttribute(name); else html.setAttribute(name,value);
    }
    seat(null);theme.remove();host.remove();
    messages.length=0;pending?.(null);pending=null;
    delete window.prismNext;delete window.prismReceive;delete window.prismDispose;
  }
  window.prismDispose=dispose;
  window.prismReceive=data=>{dispatch(data);};
  listen('pagehide',dispose);
  bridge.postMessage=msg=>{
    if (msg.startsWith('stats:')) {statsMode=msg.slice(6);queue();}
    if (msg==='ready') {
      listen('pointermove',ev=>{
        if (document.hidden || ev.target===host || !area?.contains(ev.target)) return leave();
        moveTarget=ev.target;moveX=ev.clientX;moveY=ev.clientY;mouseLike=ev.pointerType!=='touch';
        if (!moveFrame) moveFrame=requestAnimationFrame(flushMove);
      },{passive:true});
      listen('pointerout',ev=>{if (!ev.relatedTarget) leave();});
      listen('pointercancel',leave);
      // Capture activation before Codex swaps Stop for Send. Expire unconfirmed clicks.
      listen('click',ev=>{
        if (!running || !body?.contains(ev.target)) return;
        const b=ev.target.closest?.('button');
        if (b && !b.disabled && b.getAttribute('aria-disabled')!=='true' && isStopButton(b)) stopUntil=performance.now()+5000;
      },true);
      listen('pointerdown',ev=>{
        cancelMove();
        if (ev.composedPath().includes(host)) return;
        dispatch({type:'outside'});
        if (ev.button===0 && area?.contains(ev.target) && !body?.contains(ev.target) && !ev.target.closest?.(overlaySelector+','+interactiveSelector)) {
          tracking=true;
          dispatch({type:'pointer',x:ev.clientX,y:ev.clientY,burst:true});
        }
      },true);
      listen('scroll',ev=>{
        if (area?.contains(ev.target) && !body?.contains(ev.target) && !ev.target.closest?.(overlaySelector))
          dispatch({type:'interaction',kind:'scroll'});
      },{capture:true,passive:true});
      listen('compositionstart',ev=>{
        if (!editor?.contains(ev.target)) return;
        cancelInput();composing=true;
        dispatch({type:'interaction',kind:'compose'});
      },true);
      listen('compositionend',ev=>{
        if (!composing || !editor?.contains(ev.target)) return;
        cancelInput();
        if (ev.data) queueTyping();
      },true);
      listen('focusout',ev=>{if (editor?.contains(ev.target)) cancelInput();},true);
      listen('input',ev=>{
        if (composing || ev.isComposing || !editor?.contains(ev.target)) return;
        dispatch({type:'interaction',kind:'type'});
        queueTyping();
      },true);
      listen('resize',viewportResize);listen('popstate',queue);
      window.visualViewport?.addEventListener('resize',viewportResize,{signal:signal.signal});
      window.navigation?.addEventListener('currententrychange',queue,{signal:signal.signal});
      listen('focus',syncActivity);
      listen('blur',syncActivity);
      document.addEventListener('visibilitychange',syncActivity,{signal:signal.signal});
      syncActivity();
      if (!document.hidden) observeLayout();
    }
    if (!msg.startsWith('zones:') && !msg.startsWith('error:') && msg!=='drag' && msg!=='release') post(msg);
  };
  return {assets,root,background,app,bridge,palette,host,signal:signal.signal,
    watchMeter(value) {if (watchMeter!==value) {watchMeter=value;queue();}},
    composerRadius:()=>body && getComputedStyle(body).borderTopLeftRadius,
    syncSleep:value=>setRoot('data-ag-cs-win-blur',value),
    listen:(name,fn,opts)=>name==='pagehide'?close.addEventListener(name,fn):listen(name,fn,opts)};
}
