// Mac renderer bundle, 2026-12-22 by Xiayuxuann. GPL-3.0-only.
'use strict';
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const root=join(__dirname,'..');
const read=file=>readFileSync(join(root,file),'utf8');
const dock=['tokens','layout','components','swiss'].map(k=>`upstream/vendor/prism-dock/dock-${k}.css`).concat('ui/dock.css');
const upstream=['vendor/prism-dock/dock-host-trigger','src/runtime/mascot-bond-core','src/runtime/mascot-bond-i18n',
  'src/runtime/mascot-codex-ui','src/runtime/mascot-hop-transition','src/runtime/mascot-winter-decor',
  'src/runtime/holiday-snow-enhancer','dual-mascot-rig','ripple-core','conv-aura'].map(k=>`upstream/${k}.js`);
const vial='upstream/vial-core.js',effort='upstream/vendor/effort-slider/upstream-client.js';
const ui=['surface','codex','studio','modules','dock'].map(k=>`ui/${k}.js`);
const assets=['ui/embedded.js','ui/index.html','ui/surface.css','ui/studio.css','assets/logo.svg',...dock,...upstream,vial,effort,...ui];

function bundle(initial={}) {
  const data={platform:'darwin',initial,leaseMs:12000,html:read('ui/index.html'),
    surface:read('ui/surface.css')+'\n'+read('ui/studio.css'),dock:dock.map(read).join('\n'),
    logo:'data:image/svg+xml;base64,'+readFileSync(join(root,'assets/logo.svg')).toString('base64')};
  return [`(async()=>{'use strict';`,
    `if(!document.body && document.readyState==='loading') await new Promise(resolve=>document.addEventListener('DOMContentLoaded',resolve,{once:true}));`,
    read('ui/embedded.js'),`const prismMode=await mountPrism(${JSON.stringify(data)});if(!prismMode)return false;try{`,
    upstream.map(read).join('\n;\n'),
    ';prismMode.loadVial=()=>{',read(vial),';return window.__agVialCore;};',
    'prismMode.loadEffort=()=>{',read(effort),';return window.AntigravityCodexEffortSlider;};',
    '{const addEventListener=prismMode.listen;',ui.map(read).join('\n;\n'),
    '}return true;}catch(error){window.prismDispose();throw error;}})()'].join('\n');
}
module.exports={bundle,assets};
