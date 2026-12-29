const fixtureItems = require('./fixture-items.cjs');
// Two same-name themes and one browser-only palette, all absent from the initial host.
const assert=require('node:assert/strict');
const {dialog}=require('electron');
const path=require('node:path');

module.exports=async function check({w,js,wait,request,snapshot,events,fixtures,capture}) {
  const dir=path.join(fixtures,'theme-access');
  const [a,b,guest]=fixtureItems(require(path.join(dir,'plugin-catalog-v3.json')));
  const key=p=>[p.publisher,p.logicalId,'themes',p.contributes.themes[0].id].join('/');
  const q=s=>'document.querySelector('+JSON.stringify(s)+')';
  const click=async s=>{await wait(q(s),s);await js(q(s)+'.click()')};
  for(const pkg of [a,b,guest]){
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path.join(dir,pkg.filename)]});
    const preview=await request('preview-import');
    assert.equal(await request('import',preview),pkg.id);
    assert.equal((await snapshot()).revisions[pkg.id],pkg.sha256);
  }
  const {extensions}=await snapshot();
  for(const pkg of [a,b]){
    const item=extensions.find(e=>e.provider===pkg.id);
    assert.equal(item.key,key(pkg));
    assert.equal(item.id,item.key);
    assert.equal(item.localId,'lake');
  }
  const active='document.documentElement.dataset.themeStyle';
  const mode='document.documentElement.dataset.theme';
  const access='.web-theme-access';
  const options=access+' select';
  await click('.sidebar button[title="设置"]');
  await click(access+' summary');
  await wait(q(options)+'?.options.length===3','browser access');
  const labels=await js('Array.from('+q(options)+'.options,el=>el.textContent)');
  assert.equal(new Set(labels).size,3);
  await js('{const s='+q(options)+';s.value='+JSON.stringify(guest.id+'/browser')+';s.dispatchEvent(new Event("change",{bubbles:true}));true}');
  await wait('!'+q(access+' [data-visibility=transfer]'),'unsupported endpoint');
  const permission=access+' [data-visibility=portal]';
  await click(permission);
  await click('.confirm-dialog[open] .confirm-discard');
  await wait(q(permission)+'.matches(":checked:enabled")','portal visibility');
  assert.deepEqual((await snapshot()).extensions.find(e=>e.provider===guest.id).sharedWith,['portal']);
  await click(permission);
  await wait('!'+q(permission)+'.checked','revocation');
  await click(access+' summary');
  await click('.setting-theme-library summary');
  const picker='.setting-theme-library [popover]';
  await wait(q(picker)+'?.matches(":popover-open")','picker');
  assert.equal(await js('document.querySelectorAll("input[name=theme-style]").length'),3);
  assert.ok(!await js('!!'+q('input[name=theme-style][value="browser"]')));
  const choose=async(target,pkg)=>{
    await click('.theme-picker [aria-label="应用范围"] button[value="'+target+'"]');
    await click('input[name=theme-style][value="'+key(pkg)+'"]');
    await wait(active+'==='+JSON.stringify(key(pkg))+' && '+mode+'==='+JSON.stringify(target),'scoped preview');
    assert.equal(await js('getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()'),pkg.themePreviews[0][target].bg);
    await click('.theme-picker .primary-button');
  };
  await choose('light',a);
  await choose('dark',b);
  const saved='JSON.parse(localStorage.getItem("devkit:preferences")).themePair';
  await wait(saved+'?.dark==='+JSON.stringify(key(b)),'paired save');
  assert.deepEqual(await js(saved),{light:key(a),dark:key(b)});
  w.webContents.debugger.attach();
  try {
    await w.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width:390,height:850,deviceScaleFactor:1,mobile:false});
    await wait('innerWidth===390','narrow screen');
    await capture('namesake-palettes');
    assert.ok(await js(q(picker)+'.scrollWidth<='+q(picker)+'.clientWidth+1'),'picker overflow');
  }finally{w.webContents.debugger.detach()}
  await click('.settings-page [aria-label="明暗模式"] button[value="dark"]');
  await wait(active+'==='+JSON.stringify(key(b)),'second active');
  await request('disable',b.id);
  await wait(active+'==="default"','withdrawn theme');
  await click('.settings-page [aria-label="明暗模式"] button[value="light"]');
  const first=(await snapshot()).extensions.find(e=>e.key===key(a));
  assert.equal(first.provider,a.id);
  await wait(active+'==='+JSON.stringify(first.id),'first still active');
  assert.equal(await js('getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()'),a.themePreviews[0].light.bg);
  assert.deepEqual(await js(saved),{light:key(a),dark:key(b)});
  await click('.theme-missing button');
  await wait(q('[data-plugin-id="'+b.id+'"] [data-plugin-action="enable"]'),'disabled link to local settings');
  events.push({labels,independentNamesakes:await js(saved),browserOnly:guest.id,portalOnly:true,revoked:true,reEnableLink:true});
  for(const pkg of [b,a,guest])await request('uninstall',pkg.id);
  assert.deepEqual((await snapshot()).revisions,{});
};
