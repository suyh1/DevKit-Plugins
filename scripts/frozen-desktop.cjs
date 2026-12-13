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
  async function runImage(upgraded) {
    const id='image-compress';
    await wait(card(id),'missing image tool');
    await js(card(id)+'.querySelector(\'.card-star[title="新建独立任务"]\').click()');
    await wait(find('.file-run-actions button'),'file action');
    const field=find('.file-options select');
    const format=async ext=>{
      await js(`(()=>{const s=${field};s.value='${ext}';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      await wait(field+'.value==="'+ext+'"','format '+ext);
    };
    const help=await js(find('.file-description')+'.textContent');
    assert.equal(help.includes('PNG'),upgraded);
    if(upgraded)await format('png');
    else assert.equal(await js(find('.file-format')+'.innerText.includes("JPEG")'),true);
    await js(`(async()=>{
      const canvas=document.createElement("canvas");
      canvas.width=320;canvas.height=180;
      const ctx=canvas.getContext("2d");ctx.fillStyle="#345e7c";ctx.fillRect(0,0,320,180);
      ctx.fillStyle="#c5efd1";ctx.fillRect(36,36,72,108);ctx.fillStyle="white";ctx.font="24px sans-serif";ctx.fillText("DevKit",140,100);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve));
      const dt=new DataTransfer();dt.items.add(new File([blob],"样本.png",{type:"image/png"}));
      const input=${find('input[type=file]')};input.files=dt.files;input.dispatchEvent(new Event("change",{bubbles:true}));
    })()`);
    const execute=async()=>{
      await wait(find('.file-run-actions button:enabled'),'image action disabled');
      await js(find('.file-run-actions button')+'.click()');
      await wait(find('.analysis-overlay img[alt=对照图]')+'?.naturalWidth===320 || '+find('.file-error'),'missing image');
    };
    const save=async (name,magic,offset=0)=>{
      let suggested;
      const filePath=path.join(output,name);
      dialog.showSaveDialog=async (_w,options)=>{suggested=options.defaultPath;return {filePath,canceled:false}};
      await js('[...document.querySelectorAll("'+pane+'.analysis-actions button")].find(b=>b.textContent.includes("下载结果")).click()');
      for(let i=0;i<100 && !fs.existsSync(filePath);i++)await delay(60);
      assert.equal(suggested,name);
      const data=fs.readFileSync(filePath);
      assert.equal(data.subarray(offset,offset+magic.length/2).toString('hex'),magic);
      events.push({run:id,suggested,magic,bytes:data.length,help});
    };
    await execute();
    if(upgraded){
      await save('lossless.png','89504e470d0a1a0a');
      await js(find('.file-guide')+'.open=true');
      await capture('image-png');
      await format('avif');await execute();
      const error=await js(find('.file-error')+'?.textContent');
      if(error){
        assert.match(error,/当前平台不支持导出 AVIF/);
        events.push({run:id,unsupported:error});
      }else await save('quality-80.avif','6674797061766966',4);
    }else{
      await save('quality-80.webp','57454250',8);
      await capture('image-webp');
    }
    await js('document.querySelector(".sidebar .brand").click()');
    await wait('document.querySelector(".overview-workspace:not([hidden])")','return home');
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
    if(plugins.some(p=>p.id==='image-tools'))await runImage(phase==='after');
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
      for(const id of ['mock-data','project-archive','image-tools'].filter(id=>plugins.some(p=>p.id===id))){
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
