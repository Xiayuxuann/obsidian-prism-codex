// User-local Mac setup, 2026-12-22 by Xiayuxuann. GPL-3.0-only.
'use strict';
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const {join,dirname,relative,sep}=require('node:path');
const {homedir}=require('node:os');
const {assets}=require('./bundle.cjs');
const {version}=require('../package.json');
const root=join(__dirname,'..');
const files=['LICENSE','NOTICE','THIRD_PARTY_NOTICES.md','PORT.md','package.json',...assets,
  ...['bundle','launch','pipe','account','usage','install'].map(n=>`macos/${n}.cjs`),'tools/install-plugin.cjs','macos/README.md'];
const marker='.prism-mac-owner', owner='io.github.xiayuxuann.obsidian-prism-codex';
function paths(home) {
  const folder=join(home,'.gemini/config/plugins/obsidian-prism');
  return {folder,runtime:join(folder,'Prism.macOS'),app:join(home,'Applications/ChatGPT(Prism).app'),
    legacy:join(home,'Applications/Codex (Prism).app')};
}
const stat=p=>fs.lstatSync(p,{throwIfNoEntry:false});
function check(home,path,optional=false) {
  const parts=relative(home,path).split(sep);
  if (!parts[0] || parts.includes('..')) throw Error('Unexpected install path');
  let parent=home;
  for (const name of parts) {
    parent=join(parent,name);
    const info=stat(parent);
    if (!info) return false;
    if (!info.isDirectory() || info.isSymbolicLink()) {
      if (optional) return false;
      throw Error('Unexpected file or link: '+parent);
    }
  }
  const tag=join(path,marker);
  if (!stat(tag)?.isFile() || fs.readFileSync(tag,'utf8')!==owner) {
    if (optional) return false;
    throw Error('Unmanaged path: '+path);
  }
  return true;
}
function status(home) {
  const {folder,runtime,app}=paths(home);
  const installed=check(home,app) && check(home,runtime) && fs.existsSync(join(app,'Contents/MacOS/Prism')) &&
    files.every(file=>fs.existsSync(join(runtime,file)));
  return {installed,folder,app,configuredMode:'embedded'};
}
function copy(target) {
  for (const file of files) {
    const src=join(root,file), dest=join(target,file);
    if (!stat(src)?.isFile()) throw Error('Missing source file: '+file);
    fs.mkdirSync(dirname(dest),{recursive:true});
    fs.copyFileSync(src,dest);
  }
}
function launcher(dir,runtime,icon) {
  const contents=join(dir,'Contents');
  fs.mkdirSync(join(contents,'MacOS'),{recursive:true});
  fs.mkdirSync(join(contents,'Resources'));
  if (icon) fs.copyFileSync(icon,join(contents,'Resources/Prism.icns'));
  fs.writeFileSync(join(contents,'Info.plist'),`<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${owner}</string>
<key>CFBundleName</key><string>ChatGPT(Prism)</string>
<key>CFBundleVersion</key><string>${version}</string>
<key>CFBundleShortVersionString</key><string>${version}</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleExecutable</key><string>Prism</string>
${icon?'<key>CFBundleIconFile</key><string>Prism.icns</string>':''}
<key>LSUIElement</key><true/>
</dict></plist>\n`);
  const quote=value=>"'"+value.replaceAll("'","'\\''")+"'";
  fs.writeFileSync(join(contents,'MacOS/Prism'),`#!/bin/sh
# Mac preview, Xiayuxuann, 2026-12-22. GPL-3.0-only.
for node in ${quote(process.execPath)} /opt/homebrew/bin/node /usr/local/bin/node; do
  if [ -x "$node" ]; then exec "$node" ${quote(join(runtime,'macos/launch.cjs'))}; fi
done
exec /usr/bin/osascript -e 'display alert "ChatGPT(Prism)" message "Node.js 22+ required. Reinstall Prism after updating Node.js."'
`,{mode:0o755});
}
// Stage beside each destination so each rename stays on one filesystem.
function install(home,icon) {
  const {runtime,app,legacy}=paths(home);
  const items=[runtime,app].map(dest=>({dest,exists:check(home,dest)}));
  if (check(home,legacy,true)) items.push({dest:legacy,exists:true,retire:true});
  let committed=false;
  try {
    for (const item of items) {
      const parent=dirname(item.dest);
      fs.mkdirSync(parent,{recursive:true,mode:0o700});
      item.temp=fs.mkdtempSync(join(parent,'.prism-'));
      if (item.retire) continue;
      item.next=join(item.temp,'new');
      fs.mkdirSync(item.next);
      if (item.dest===app) launcher(item.next,runtime,icon); else copy(item.next);
      fs.writeFileSync(join(item.next,marker),owner);
    }
    for (const item of items) {
      if (item.exists) {
        const old=join(item.temp,'old');
        fs.renameSync(item.dest,old);
        item.old=old;
      }
      if (item.retire) continue;
      fs.renameSync(item.next,item.dest);
      item.installed=true;
    }
    committed=true;
  } catch (error) {
    for (const item of items.reverse()) {
      if (item.installed) fs.renameSync(item.dest,item.next);
      if (item.old) {fs.renameSync(item.old,item.dest);item.old=null;}
    }
    throw error;
  } finally {
    // Leave the backup on disk if a rollback itself failed.
    for (const item of items) if (item.temp && (!item.old || committed)) fs.rmSync(item.temp,{recursive:true});
  }
  return app;
}
function uninstall(home) {
  const {app,runtime,legacy}=paths(home);
  const owned=[app,runtime].filter(dir=>check(home,dir));
  if (check(home,legacy,true)) owned.push(legacy);
  for (const dir of owned) fs.rmSync(dir,{recursive:true});
}
function build() {
  fs.mkdirSync(join(root,'dist'),{recursive:true});
  const stage=fs.mkdtempSync(join(root,'dist/mac-'));
  const out=join(root,'dist/obsidian-prism-codex-macos-preview.tar.gz');
  try {
    copy(join(stage,'obsidian-prism-codex'));
    execFileSync(process.platform==='win32'?'tar.exe':'/usr/bin/tar',['-czf',out,'-C',stage,'obsidian-prism-codex'],
      {env:{...process.env,COPYFILE_DISABLE:'1'}});
    return out;
  } finally {fs.rmSync(stage,{recursive:true});}
}
function cli(args) {
  const home=homedir();
  if (args.length!==1) throw Error('Mac preview supports --build, --install, --uninstall or --status only.');
  switch (args[0]) {
    case '--build': console.log(build());break;
    case '--status': console.log(JSON.stringify(status(home),null,2));break;
    case '--uninstall': uninstall(home);console.log('Prism removed.');break;
    case '--install': {
      const host=require('./launch.cjs').discover();
      if (!host) throw Error('No verified Codex desktop app in /Applications or ~/Applications.');
      console.log('Fully quit Codex, then open '+install(home,host.icon));break;
    }
    default: throw Error('Unknown setup command');
  }
}
module.exports={install,uninstall,paths,status,build,cli};
