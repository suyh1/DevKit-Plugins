const fixtureItems = require('./fixture-items.cjs');
// Run using scripts/run-isolated-electron.mjs with the pre-signed full candidate, independent dist and frozen ASAR.
const {app,dialog}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const [packages,dist,asar,output]=process.argv.slice(2);
const digest=()=>createHash('sha256').update(require('original-fs').readFileSync(asar)).digest('hex');
app.disableHardwareAcceleration();
const report={before:digest(),cases:[]};
const profile=path.join(output,'profile');
fs.mkdirSync(output);
fs.mkdirSync(profile);
app.setPath('userData',profile);
app.setPath('sessionData',profile);
process.env.DEVKIT_PREVIEW_PROFILE=profile;
process.env.DEVKIT_DEV_ROOT=output;
function finish(error){
  report.after=digest();
  if(error){report.error=error.message;console.error(error.stack);}
  fs.writeFileSync(path.join(output,'checks.json'),JSON.stringify(report,null,2));
  assert.equal(report.after,report.before);
  app.exit(error?1:0);
}
setTimeout(()=>finish(Error('Timeout')),160000);
app.once('browser-window-created',(_e,w)=>{
  w.show=()=>{};
  w.webContents.setBackgroundThrottling(false);
  w.webContents.once('did-finish-load',()=>review(w).then(()=>finish(),finish));
});
async function review(w){
  const wc=w.webContents;
  wc.debugger.attach();
  await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
  const js=s=>wc.executeJavaScript(s,true);
  const q=s=>'document.querySelector('+JSON.stringify(s)+')';
  const wait=async expr=>{
    for(let i=0;i<150;i++){if(await js('Boolean('+expr+')'))return;await delay(80);}
    throw Error('Missing '+expr+' '+await js('document.body.innerText.slice(-230)'));
  };
  const req=(key,value)=>js('window.devkitPlugins.request('+JSON.stringify(key)+','+JSON.stringify(value??null)+')');
  const capture=async name=>{
    await delay(600);
    await wc.capturePage();
    await delay(900);
    await wc.capturePage();
    await delay(650);
    const image=await wc.capturePage();
    fs.writeFileSync(path.join(output,name+'.png'),image.resize({width:await js('innerWidth')}).toPNG());
  };
  const size=async width=>{
    await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width,height:855,deviceScaleFactor:1,mobile:false});
    await wait('innerWidth==='+width);
    await delay(550);
    assert.ok(await js('document.documentElement.scrollWidth<=innerWidth+1'));
  };
  const reach=async expr=>{
    await js('('+expr+').focus();('+expr+').scrollIntoView({block:"center",behavior:"instant"});void 0');
    await delay(380);
    const result=await js('(()=>{const e='+expr+',r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {focus:e===document.activeElement,hit:!!hit&&e.contains(hit),left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:innerWidth,enabled:!e.disabled}})()');
    assert.ok(result.focus&&result.hit&&result.enabled&&result.left>=0&&result.right<=result.width+1&&result.top>=0&&result.bottom<=856,JSON.stringify(result));
    return result;
  };
  const space=async()=>{for(const type of ['keyDown','keyUp']) await wc.debugger.sendCommand('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});};
  await wait(q('.smart-open textarea'));
  assert.deepEqual((await req('snapshot')).revisions,{});
  const source=path.join(packages,'candidate.json');
  const folder=path.resolve(output,'团队独立插件归档与验证 文件夹 '.repeat(5)+'本地离线副本');
  fs.mkdirSync(folder);
  fs.copyFileSync(source,path.join(folder,'plugin-catalog-v3.json'));
  const items=fixtureItems(JSON.parse(fs.readFileSync(source)));
  for(const p of items)fs.copyFileSync(path.join(dist,p.filename),path.join(folder,p.filename));
  assert.ok(folder.length>120);
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[folder]});
  await req('offline-choose');
  await js('window.dispatchEvent(new CustomEvent("devkit:open-plugins",{detail:{view:"offline"}}))');
  const picks='[...document.querySelectorAll(".offline-pick")]';
  const selection=q('[data-offline="batch"]');
  const code=q('.offline-source code');
  await wait(picks+'.length>=50');
  await js(q('.offline-source summary')+'.click()');
  assert.equal(await js(code+'.textContent'),folder);
  for(const width of [1360,820,390]){
    await size(width);
    const info=await js('(()=>{const e='+code+',buttons=document.querySelectorAll(".offline-pick");return {path:e.textContent.length,pathOverflow:e.scrollWidth-e.clientWidth,choices:buttons.length,columns:new Set([...buttons].map(b=>Math.round(b.getBoundingClientRect().left))).size}})()');
    assert.ok(info.pathOverflow<=1,JSON.stringify(info));
    if(width>1000)assert.ok(info.columns>1);
    const first=await reach(picks+'[0]');
    await space();
    await wait(selection+'?.textContent.includes("1")');
    const last=await reach(picks+'.at(-1)');
    await space();
    await wait(selection+'?.textContent.includes("2")');
    const batch=await reach(selection);
    await capture('list-'+width);
    for(const item of ['.at(-1)','[0]']){await reach(picks+item);await space();}
    await wait(selection+'.disabled');
    report.cases.push({width,...info,first,last,batch});
  }
  assert.deepEqual((await req('snapshot')).revisions,{});
  await js(q('.official-plugin-page:not([hidden]) [aria-label="返回上一页"]')+'.click()');
  await wait(q('.overview-workspace:not([hidden])'));
  const mock=items.find(p=>p.id==='mock-data');
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path.join(folder,mock.filename)]});
  assert.equal(await req('import',await req('preview-import')),mock.id);
  await size(1360);
  await js(q('.overview-library-entry')+'.click()');
  const task=q('.home-catalog .tool-card[data-motion-key="mock-data"] .card-star[title="新建独立任务"]');
  await wait(task);
  await js(task+'.click()');
  const panel='.task-pane:not([hidden]) ';
  const count=q(panel+'.field-count input');
  const button=q(panel+'.run-button');
  const sample='[...document.querySelectorAll("'+panel+'.editor-footer button")].find(b=>b.textContent.trim()==="示例")';
  await wait(sample);
  await js(sample+'.click()');
  assert.equal(await js(count+'.max'),'1000');
  for(const width of [1360,390]){
    await size(width);
    for(const n of [1,1000]){
      await js('Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call('+count+',"'+n+'");'+count+'.dispatchEvent(new Event("input",{bubbles:true}));void 0');
      await wait(count+'.value==="'+n+'" && !'+button+'.disabled');
      const action=await reach(button);
      await space();
      await wait(q(panel+'.status-success')+' && '+q(panel+'.output-card')+'?.innerText.includes("'+n+' 项")');
      assert.ok(await js('document.documentElement.scrollWidth<=innerWidth+1'));
      await capture('mock-'+n+'-'+width);
      const value=await js(count+'.value');
      const displayed=await js(q(panel+'.output-card')+'.innerText.match(/数组\\s*·\\s*(\\d+) 项/)?.[1]');
      assert.equal(value,String(n));
      assert.equal(displayed,String(n));
      if(width===390){
        await js(q(panel+'.output-card')+'.scrollIntoView({block:"center",behavior:"instant"})');
        await capture('result-'+n+'-'+width);
      }
      report.cases.push({width,records:n,displayed,action});
    }
  }
}
require(path.join(asar,'main.cjs'));
