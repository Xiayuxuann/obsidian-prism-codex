// Codex companion adapter modified 2026-12-31 by Xiayuxuann. GPL-3.0-only.
'use strict';
let selectingFile = false, currentMedia = '', mediaUrl, wallpaperAccent;
// Match the dominant saturated hue to one of the vial's native color families.
function sampleWallpaper(node) {
  const canvas=el('canvas');canvas.width=48;canvas.height=32;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(node,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  const weights={cobalt:0,iris:0,amber:0};
  for (let i=0;i<pixels.length;i+=4) {
    const r=pixels[i], g=pixels[i+1], b=pixels[i+2];
    const peak=Math.max(r,g,b), chroma=peak-Math.min(r,g,b);
    if (chroma<26 || peak<45 || pixels[i+3]<128) continue;
    const hue=((peak===r?(g-b)/chroma:peak===g?2+(b-r)/chroma:4+(r-g)/chroma)+6)%6;
    const family=hue<1.6 || hue>5.65 ? 'amber':hue<4.2 ? 'cobalt':'iris';
    weights[family]+=chroma;
  }
  const best=Object.keys(weights).sort((a,b)=>weights[b]-weights[a])[0];
  return weights[best]>1400 ? best:'mono';
}
function syncWallpaperTone() {
  const node=$('wall').firstChild;
  if (!node || !prefs.wallpaperTone || !prefs.wallpaper || prefs.hideWallpaper || wallpaperAccent) return;
  if (!(node.naturalWidth || node.videoWidth)) return;
  try {wallpaperAccent=sampleWallpaper(node);} catch {return;}
  apply('accent');
}
const companionNames=()=>[['c','clawd','Clawd'],['k','cat',text('小紫猫','Cat')],['d','dragon',text('白龙','Dragon')],['w','whale','Deepy']];
function lineup() {
  const roster=rig.parseMascotSpec(prefs.roster);
  const outfits=new Set(prefs.outfits.split(' '));
  const row=el('div','pet-options'); row.style.width='100%';
  for (const [k,name,title] of companionNames()) {
    const b=button(title,()=>{roster[k]=roster[k]?0:1;change('roster',rig.encodeMascotSpec(roster));});
    b.setAttribute('aria-pressed', String(!!roster[k]));
    const canvas=el('canvas'); canvas.width=60; canvas.height=54;
    rig.mascotArt.drawMainActor(canvas.getContext('2d'),name,'idle',1,2,6,3,{winter:prefs.winter && outfits.has(name)});
    b.prepend(canvas);row.append(b);
  }
  return row;
}
function wardrobe() {
  const row=el('div','outfit-options');
  const outfits=new Set(prefs.outfits.split(' '));
  const choices=[...companionNames(),['','minis',text('迷你','Minis')]];
  for (const [,name,title] of choices) {
    const label=el('label'),check=el('input');
    check.type='checkbox';check.checked=outfits.has(name);
    check.onchange=()=>{
      if (check.checked) outfits.add(name);else outfits.delete(name);
      change('outfits',choices.map(item=>item[1]).filter(kind=>outfits.has(kind)).join(' '));
      shadow.querySelector(`[data-outfit="${name}"]`)?.focus({preventScroll:true});
    };
    check.dataset.outfit=name;
    label.append(check,title);row.append(label);
  }
  return row;
}
function mascotSettings() {
  const roster=rig.parseMascotSpec(prefs.roster);
  const leads={auto:text('自动','Auto')};
  for (const [key,kind,title] of companionNames()) if (roster[key]) leads[kind]=title;
  const options = {auto:text('自动昼夜','Day & night')};
  const names=['台灯','灯笼','蜡烛','篝火','水晶','星星罐','仙人掌','沙漏','咖啡','书本','黑胶唱机'];
  rig.HABITAT_MODES.forEach((id,i)=>options[id]=text(names[i],id));
  section('mascot',text('像素伙伴','Pixel companions'),[
    check('enabled','显示桌宠','Show companions'),['roster','',lineup,'桌宠 阵容 小紫猫 白龙 Clawd Deepy'],
    commands('roster', [['双宠','Duo',()=>change('roster','crab')],['四宠','Quartet',()=>change('roster','quad')],['加入迷你伙伴','Add minis',()=>change('roster','quad-minis')]]),
    pick('taskLead','执笔伙伴','Task lead',leads),
    ['roster',text('迷你伙伴','Mini companions'),()=>{
      const b=button(text('迷你伙伴','Mini companions'),()=>change('roster',rig.encodeMascotSpec({...roster,minis:!roster.minis})),'prism-switch');
      b.textContent=''; b.setAttribute('role','switch'); b.setAttribute('aria-checked',String(!!roster.minis)); return b;
    }],
    check('winter','冬日装扮','Winter outfit'),
    ...prefs.winter ? [['outfits','',wardrobe,'冬日装扮 服饰 winter outfits'],check('typingSnow','打字落雪','Typing snow')]:[],
    pick('habitat','像素摆件','Habitat',options)
  ]);
  const interact=fn=>()=>stage?fn():toast(text('请先启用桌宠并选择伙伴','Enable a companion first'));
  section('mascot',text('互动与羁绊','Interaction & bond'),[
    commands('roster', [
      ['轻触','Poke',interact(()=>stage.poke())],['甜甜圈','Donut',interact(()=>stage.feed('cat','donut'))],
      ['咖啡','Coffee',interact(()=>stage.feed('dragon','coffee'))],['庆祝','Celebrate',interact(()=>stage.notify('aura-complete'))],
      ['羁绊图鉴','Bond Codex',()=>{window.__agPrismMascotBond.openCodex({win:window,getLang:()=>prefs.language,onClose:reportZones}); reportZones();}]
    ])
  ]);
}
function mediaStore(mode,file) {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('prism-local',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('wallpaper');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const tx=db.transaction('wallpaper',mode==='get'?'readonly':'readwrite');
      const store=tx.objectStore('wallpaper');
      const op=mode==='put'?store.put(file,'media'):store[mode]('media');
      tx.oncomplete=()=>{db.close();resolve(op.result);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}
let mediaRevision=0;
function releaseWallpaper() {
  ++mediaRevision;
  wallpaperAccent=null;
  const video=$('wall').querySelector('video');
  if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
  if (mediaUrl) URL.revokeObjectURL(mediaUrl);
  mediaUrl=null;
  $('wall').replaceChildren();
}
function syncWallpaper() {
  if ($('wall').hidden) { releaseWallpaper();return; }
  if (!mediaUrl) loadWallpaper().catch(fail);
}
async function loadWallpaper(file) {
  releaseWallpaper();
  const revision=mediaRevision;
  if (file===undefined) file=await mediaStore('get');
  if (revision!==mediaRevision) return;
  currentMedia=file?.name || '';
  if (!file) return;
  const video=file.type.startsWith('video/');
  const node=el(video?'video':'img');
  if (video) {node.loop=true;node.muted=true;node.playsInline=true;}
  node.addEventListener(video?'loadeddata':'load',()=>{
    if (revision!==mediaRevision) return;
    syncWallpaperTone();resizeFX();
  },{once:true});
  node.onerror=()=>{
    if (revision!==mediaRevision) return;
    releaseWallpaper();resizeFX();toast(text('无法解码该媒体','Unable to decode this media'));
  };
  node.src=mediaUrl=URL.createObjectURL(file);
  node.style.objectFit=prefs.fit;
  $('wall').append(node); syncVisibility(active);
}
function chooseFile() {
  const input=el('input');input.type='file';input.accept='image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4,video/webm';
  selectingFile=true;
  input.oncancel=()=>selectingFile=false;
  input.onchange=async()=>{
    selectingFile=false;
    const file=input.files[0]; if (!file) return;
    if (!input.accept.split(',').includes(file.type)) return toast(text('不支持的文件类型','Unsupported format'));
    try { await mediaStore('put',file);await loadWallpaper(file);change('wallpaper',true); }
    catch { toast(text('无法保存壁纸','Unable to save this wallpaper')); }
  };
  input.click();
}
function wallpaperSettings() {
  section('wallpaper',text('画廊与素材','Gallery & media'),[
    check('wallpaper','显示本地壁纸','Local wallpaper'),
    commands('wallpaper', [['选择图片或视频','Choose image or video',chooseFile],['移除','Remove',async()=>{await mediaStore('delete');await loadWallpaper(null);change('wallpaper',false);}]]),
    ['wallpaper','',()=>{const line=el('div','ctrl-desc',currentMedia||text('尚未选择素材','No media selected'));line.style.overflowWrap='anywhere';return line;}]
  ]);
  section('wallpaper',text('画面调节','Optics'),[
    check('wallpaperTone','从壁纸提取默认强调色','Match default accent to wallpaper'),
    range('opacity','壁纸不透明度','Opacity',0,50,'%'),range('blur','模糊半径','Blur',0,25,' px'),
    pick('fit','画面比例','Sizing',{cover:text('填充','Cover'),contain:text('适应','Contain'),fill:text('拉伸','Stretch')})
  ]);
}
