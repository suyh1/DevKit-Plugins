// Launch with the pinned Electron executable, never with a user profile.
const {app,dialog}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const [fixtures,asar,installer,runtime,zip,output]=process.argv.slice(2);
assert.ok([fixtures,asar,installer,runtime,zip,output].every(f=>path.isAbsolute(f)));
const hashes=()=>Object.fromEntries([asar,installer,runtime,zip].map(file=>[path.basename(file),
  createHash('sha256').update(require('original-fs').readFileSync(file)).digest('hex')]));
const before=hashes();
fs.mkdirSync(output);
const profile=path.join(output,'profile');
fs.mkdirSync(profile);
app.setPath('userData',profile);
app.setPath('sessionData',profile);
process.env.DEVKIT_PREVIEW_PROFILE=profile;
process.env.DEVKIT_DEV_ROOT=output;
const events=[];
const report=(code,error)=>{
  const after=hashes();
  fs.writeFileSync(path.join(output,'desktop.json'),JSON.stringify({before,events,after,error:error?.message},null,2));
  assert.deepEqual(after,before);
  if(error)console.error(error.message);
  app.exit(code);
};
setTimeout(()=>report(1,Error('Timed out')),180000);
app.once('browser-window-created',(_e,w)=>{
  w.show=()=>{};
  w.webContents.setBackgroundThrottling(false);
  w.webContents.once('did-finish-load',()=>check(w).then(()=>report(0),e=>report(1,e)));
});
async function check(w) {
  const js=expr=>w.webContents.executeJavaScript(expr,true);
  const wait=async (expr,label)=>{
    for(let i=0;i<180;i++){if(await js('Boolean('+expr+')'))return;await delay(80)}
    throw Error(label+' · '+await js('document.querySelector(".task-pane:not([hidden])")?.innerText.slice(0,250) || document.body.innerText.slice(0,120)'));
  };
  const request=(action,value)=>js('window.devkitPlugins.request('+JSON.stringify(action)+','+JSON.stringify(value??null)+')');
  const snapshot=()=>request('snapshot');
  const card=id=>'document.querySelector(\'.home-catalog .tool-card[data-motion-key="'+id+'"]\')';
  const pane='.task-pane:not([hidden]) ';
  const find=s=>'document.querySelector('+JSON.stringify(pane+s)+')';
  async function capture(name) {
    await js('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))');
    await delay(600);
    await w.webContents.capturePage();
    await delay(900);
    await w.webContents.capturePage();
    await delay(400);
    fs.writeFileSync(path.join(output,name+'.png'),(await w.webContents.capturePage()).resize({width:1150}).toPNG());
  }
  async function run(id,count,max) {
    await wait(card(id),'missing card '+id);
    await js(card(id)+'.querySelector(\'.card-star[title="新建独立任务"]\').click()');
    await wait(find('.run-button'),'missing action '+id);
    if(count) {
      await wait(find('.field-count input')+'?.value==="'+count+'"','missing count');
      assert.equal(await js(find('.field-count input')+'.max'),String(max));
    }
    const sample='[...document.querySelectorAll("'+pane+'.editor-footer button")].find(b=>b.textContent.trim()==="示例")';
    await wait(sample,'missing example');
    await js(sample+'.click()');
    await wait(find('.run-button:enabled'),'run disabled');
    await js(find('.run-button')+'.click()');
    await wait(find('.status-success'),'run failed '+id);
    if(count)await wait(find('.status-success')+'.closest(".task-pane").innerText.includes("'+count+' 条")','missing result count');
    if(count)await wait(find('.output-card')+'?.innerText.includes("'+count+' 项")','missing records');
    else await wait(find('.output-card')+'?.innerText.includes("hellohello")','missing repeated text');
    await capture(count?'mock-'+count:'new-tool');
    events.push({run:id,count,max,result:'success'});
    await js('document.querySelector(".sidebar .brand").click()');
    await wait('document.querySelector(".overview-workspace:not([hidden])")','home');
  }
  await wait('document.querySelector(".smart-open textarea")','empty host');
  assert.deepEqual((await snapshot()).revisions,{});
  events.push({start:'empty'});
  for(const phase of ['before','after']){
    const root=path.join(fixtures,phase);
    const {plugins}=JSON.parse(fs.readFileSync(path.join(root,'official-plugins.json')));
    for(const item of plugins){
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path.join(root,item.filename)]});
      const preview=await request('preview-import');
      assert.equal(await request('import',{...preview,confirmSchedule:true}),item.id);
      assert.equal((await snapshot()).revisions[item.id],item.sha256);
      events.push({install:item.id,version:item.version,sha256:item.sha256});
      console.log(item.id,item.version);
    }
    if(phase==='before')await run('mock-data',10,1000);
    else {
      await run('mock-data',7,37);
      const newId=plugins.find(p=>p.id.startsWith('probe-')).id;
      await run(newId);
      await request('disable',newId);
      await wait('!'+card(newId),'disabled card');
      await request('enable',newId);
      await wait(card(newId),'enabled card');
      await request('uninstall',newId);
      await wait('!'+card(newId),'uninstalled card');
      events.push({lifecycle:newId});
      for(const id of ['mock-data','project-archive']){
        await request('disable',id);
        assert.equal((await snapshot()).revisions[id],undefined);
        await request('enable',id);
        const current=(await request('list')).find(p=>p.id===id);
        assert.equal(current.rollbackVersion,'1.2.0');
        await request('rollback',current);
        assert.equal((await snapshot()).revisions[id],events.find(e=>e.install===id).sha256);
        events.push({lifecycle:id,rollback:current.rollbackVersion});
      }
      for(const id of Object.keys((await snapshot()).revisions))await request('uninstall',id);
      assert.deepEqual((await snapshot()).revisions,{});
      await wait('!'+card('mock-data'),'stale mock');
      events.push({end:'empty'});
    }
  }
}
require(path.join(asar,'main.cjs'));
