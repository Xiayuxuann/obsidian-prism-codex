// Codex port tests modified 2026-12-17 by Xiayuxuann. GPL-3.0-only.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync,existsSync}=require('node:fs');
const {createHash}=require('node:crypto');
const rig=require('../upstream/dual-mascot-rig.js');
const bond=require('../upstream/src/runtime/mascot-bond-core.js');
const {ICONS}=require('../upstream/vendor/prism-dock/dock-host-trigger.js');

test('installer, runtime, manifest and Dock identify the same release',()=>{
  const {version}=require('../package.json');
  for (const file of ['windows/Setup.cs','windows/Prism.cs']) {
    assert.ok(readFileSync(file,'utf8').includes(`AssemblyVersion("${version}.0")`),file);
  }
  assert.ok(readFileSync('windows/prism.manifest','utf8').includes(`version="${version}.0"`));
  assert.ok(readFileSync('ui/dock.js','utf8').includes(`Obsidian Prism for Codex ${version}`));
});

test('GPL, credits, original mark and third-party notices are intact',()=>{
  for(const [file,hash] of Object.entries({
    LICENSE:'ebdc0e5b7005f8b7597d69cdbf3d11a57d7c8b8fce39236e62e8b90882f4875c',
    NOTICE:'58587f7cc64c7c4c43fa9b7815df5948239f7d190b7f69de5c747315a6f0c807',
    'THIRD_PARTY_NOTICES.md':'21485d4bf02e2361092406946f57bc9a30a6d1ba5c6631efda644b37529d4bb6',
    'assets/logo.svg':'660f972037d73d6048392e91827b36eb91c71e923c4a0a15b59e588251961cbe'
  })) assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),hash);
  assert.equal(require('../package.json').license,'GPL-3.0-only');
  assert.match(readFileSync('ui/dock.js','utf8'),/github.com\/RMvdesi\/obsidian-prism/);
});
test('local runtime assets and all six tools are present',()=>{
  const html=readFileSync('ui/index.html','utf8');
  for(const [,path] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.ok(existsSync('ui/'+path),path);
  for(const k of ['prism','appearance','wallpaper','workspace','mascot','ai','system']) assert.ok(ICONS[k]);
  assert.match(html,/default-src 'none'/);
});
test('four companions, minis, habitats and bond catalog are available',()=>{
  assert.equal(rig.HABITAT_MODES.length,11);
  assert.equal(bond.CODEX_CATALOG.length,18);
  for(let i=0;i<32;i++) {
    const roster={c:i&1,k:(i>>1)&1,d:(i>>2)&1,w:(i>>3)&1,minis:!!(i&16)};
    assert.deepEqual(rig.parseMascotSpec(rig.encodeMascotSpec(roster)),roster);
  }
});
