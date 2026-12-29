const fixtureItems = require('./fixture-items.cjs');
// Run with Electron against a frozen build and a new private output folder.
const {app,dialog}=require('electron');
const {readFileSync,mkdirSync,writeFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const {join,resolve}=require('node:path');
const assert=require('node:assert/strict');
const {setTimeout:delay}=require('node:timers/promises');
const [root,output]=process.argv.slice(2).map(x=>resolve(x));
const baseline=JSON.parse(readFileSync(join(root,'out1','desktop.json'))).before;
const artifacts=join(root,'source','artifacts');
const runtime=join(artifacts,'desktop-runtime','DevKit-win32-x64');
const asar=join(runtime,'resources','app.asar');
const {version}=JSON.parse(readFileSync(join(asar,'package.json'),'utf8'));
assert.match(version,/^\d+\.\d+\.\d+(?:-[\da-zA-Z.-]+)?$/);
const installer=`DevKit_${version}_x64-setup.exe`;
const service=`DevKit_ProjectCenter_${version}_node24.zip`;
const files={
  'app.asar':asar,
  'devkit.exe':join(runtime,'devkit.exe'),
  [installer]:join(artifacts,'windows-x64',installer),
  [service]:join(artifacts,'release-'+version,service),
};
assert.deepEqual(Object.keys(baseline).sort(),Object.keys(files).sort());
function hashes() {
  const result={};
  for(const [name,file] of Object.entries(files)) {
    result[name]=createHash('sha256').update(require('original-fs').readFileSync(file)).digest('hex');
  }
  assert.deepEqual(result,baseline);
  return result;
}
const report={before:hashes(),checks:[]};
mkdirSync(output);
const profile=join(output,'profile');
mkdirSync(profile);
app.setPath('userData',profile);
app.setPath('sessionData',profile);
process.env.DEVKIT_PREVIEW_PROFILE=profile;
process.env.DEVKIT_DEV_ROOT=output;
function finish(error) {
  report.after=hashes();
  if(error) {console.error(error.stack);report.error=error.message;}
  writeFileSync(join(output,'checks.json'),JSON.stringify(report,null,2));
  app.exit(error?1:0);
}
async function check(win) {
  const run=s=>win.webContents.executeJavaScript(s,true);
  const request=(action,payload)=>run('window.devkitPlugins.request('+JSON.stringify(action)+','+JSON.stringify(payload??null)+')');
  const panel='.task-pane:not([hidden]) ';
  const el=s=>'document.querySelector('+JSON.stringify(s)+')';
  const field=s=>el(panel+s);
  async function wait(s) {
    for(let i=0;i<120;i++){if(await run('Boolean('+s+')'))return;await delay(60)}
    throw Error(s+' / '+await run('document.body.innerText.slice(-420)'));
  }
  async function snap(name,selector){
    await run(field(selector)+'.scrollIntoView({block:"center"})');
    await delay(650);
    await win.webContents.capturePage();
    await delay(1000);
    await run(field(selector)+'.scrollIntoView({block:"center",behavior:"instant"})');
    await win.webContents.capturePage();
    await delay(900);
    writeFileSync(join(output,name+'.png'),(await win.webContents.capturePage()).resize({width:1100}).toPNG());
  }
  await wait(el('.smart-open textarea'));
  assert.deepEqual((await request('snapshot')).revisions,{});
  for(const phase of ['before','after']){
    const next=phase==='after';
    const base=join(root,'packages',phase);
    const plugins=fixtureItems(JSON.parse(readFileSync(join(base,'plugin-catalog-v3.json'))));
    for(const id of ['mock-data','image-tools']){
      const item=plugins.find(p=>p.id===id);
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[join(base,item.filename)]});
      const preview=await request('preview-import');
      assert.equal(await request('import',{...preview,confirmSchedule:true}),id);
      assert.equal((await request('snapshot')).revisions[id],item.sha256);
      const tool=id==='mock-data'?id:'image-compress';
      const button=el('.home-catalog .tool-card[data-motion-key="'+tool+'"] .card-star[title="新建独立任务"]');
      await wait(button);
      await run(button+'.click()');
      const info={phase,id,sha256:item.sha256};
      if(id==='mock-data'){
        const count=field('.field-count input');
        await wait(count);
        const documentPanel=await run('!!'+field('.mock-editors'));
        const detail=field(documentPanel?'.rp-help .action-popover':'.tool-help');
        if(documentPanel) {
          await run(field('.rp-help > button')+'.click()');
          await wait(detail+'?.checkVisibility()');
        } else {
          await wait(detail);
          await run(detail+'.querySelector("summary").click()');
          await wait(detail+'.open');
        }
        info.help=await run(detail+'.innerText');
        assert.ok(info.help.includes(item.desktop[0].description),info.help);
        assert.match(info.help,next?/默认 7 条/:/1–1,000/);
        info.constraints=await run('(()=>{const e='+count+';return [e.value,e.min,e.max]})()');
        assert.deepEqual(info.constraints,next?['7','1','37']:['10','1','1000']);
        await snap('mock-'+phase,documentPanel?'.rp-help .action-popover':'.tool-help');
      }else{
        const format=field('.file-options select');
        await wait(next ? format : field('.file-format'));
        info.formats=next?await run('[...'+format+'.options].map(o=>o.value)'):await run('Array.from('+field('.file-format')+'.querySelectorAll("button")).map(b=>b.value)');
        assert.deepEqual(info.formats,item.desktop[0].fields[0].entries.map(e=>e[0]));
        await run(field('.file-guide')+'.open=true');
        await delay(300);
        info.help=await run(field('.file-description')+'.textContent');
        assert.equal(info.help.includes('AVIF'),next,info.help);
        if(next){
          await run('(()=>{const el='+format+';el.value="avif";el.dispatchEvent(new Event("change",{bubbles:true}))})()');
          await run('(async()=>{const c=document.createElement("canvas");const blob=await new Promise(r=>c.toBlob(r));const d=new DataTransfer();d.items.add(new File([blob],"test.png",{type:"image/png"}));const el='+field('input[type=file]')+';el.files=d.files;el.dispatchEvent(new Event("change",{bubbles:true}))})()');
          await wait(field('.file-run-actions button:enabled'));
          await run(field('.file-run-actions button')+'.click()');
          await wait(field('.file-error'));
          info.rejected=await run(field('.file-error')+'.innerText');
          assert.match(info.rejected,/当前平台不支持导出 AVIF/);
          await snap('avif-unavailable','.file-error');
        }
      }
      console.log(phase,id,'OK');
      report.checks.push(info);
      await run(el('.sidebar .brand')+'.click()');
      await wait(el('.overview-workspace:not([hidden])'));
    }
  }
}
setTimeout(()=>finish(Error('Timeout')),90000);
app.once('browser-window-created',(_,win)=>{
  win.show=()=>{};
  win.webContents.setBackgroundThrottling(false);
  win.webContents.once('did-finish-load',()=>check(win).then(()=>finish(),finish));
});
require(join(asar,'main.cjs'));

