const fixtureItems = require('./fixture-items.cjs');
// Additional C07 coverage. Only use the generated package pair and an empty profile.
const { app,dialog }=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const { createHash }=require('node:crypto');
const { setTimeout:delay }=require('node:timers/promises');
const assert=require('node:assert/strict');
const [packages,asar,out]=process.argv.slice(2);
const hash=()=>createHash('sha256').update(require('original-fs').readFileSync(asar)).digest('hex');
const check={before:hash(),phases:[]};
fs.mkdirSync(out);
const profile=path.join(out,'profile');
fs.mkdirSync(profile);
app.setPath('userData',profile);
app.setPath('sessionData',profile);
process.env.DEVKIT_PREVIEW_PROFILE=profile;
process.env.DEVKIT_DEV_ROOT=out;
function finish(error){
  check.after=hash();
  if(error)console.error(error);
  fs.writeFileSync(path.join(out,'draft.json'),JSON.stringify({...check,error:error?.message},null,2));
  app.exit(error||check.after!==check.before?1:0);
}
setTimeout(()=>finish(Error('Timed out')),100000);
app.once('browser-window-created',(_,w)=>{
  w.show=()=>{};
  w.webContents.setBackgroundThrottling(false);
  w.webContents.once('did-finish-load',()=>run(w.webContents).then(()=>finish(),finish));
});
async function run(wc){
  const js=code=>wc.executeJavaScript(code,true);
  const wait=async code=>{
    for(let i=0;i<120;i++){if(await js('Boolean('+code+')'))return;await delay(65);}
    throw Error(code+' '+await js('document.body.innerText.slice(0,360)'));
  };
  const invoke=(op,value)=>js('window.devkitPlugins.request('+JSON.stringify(op)+','+JSON.stringify(value??null)+')');
  const snapshot=()=>invoke('snapshot');
  const load=async (dir,select=e=>e.id.startsWith('probe-'))=>{
    const source=path.join(packages,dir);
    const item=fixtureItems(JSON.parse(fs.readFileSync(path.join(source,'plugin-catalog-v3.json')))).find(select);
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path.join(source,item.filename)]});
    const preview=await invoke('preview-import');
    assert.equal(await invoke('import',{...preview,confirmSchedule:true}),item.id);
    assert.equal((await snapshot()).revisions[item.id],item.sha256);
    return item;
  };
  await wait('document.querySelector(".smart-open textarea")');
  assert.deepEqual((await snapshot()).revisions,{});
  const original=await load('after'), id=original.id;
  const card='document.querySelector(\'.home-catalog .tool-card[data-motion-key="'+id+'"]\')';
  await wait(card);
  await js(card+'.querySelector(\'.card-star[title="新建独立任务"]\').click()');
  const field='document.querySelector(".task-pane:not([hidden]) .cm-content")';
  const sample='留存草稿-d38-42';
  await wait(field);
  await js(field+'.focus()');
  await wc.insertText(sample);
  await wait(field+'.textContent==='+JSON.stringify(sample));
  const first=await snapshot();
  const verify=async (phase,item)=>{
    await delay(550);
    await wait(field+'?.textContent==='+JSON.stringify(sample));
    const state=await snapshot();
    assert.deepEqual(state.registry.sharing,first.registry.sharing);
    assert.deepEqual(state.registry.tools,first.registry.tools);
    assert.equal(state.revisions[id],item.sha256);
    check.phases.push({phase,id,category:item.category,sha256:item.sha256,draft:await js(field+'.textContent'),grantsUnchanged:true});
  };
  await verify('new',original);
  const split=await load('split');
  await verify('split',split);
  await invoke('rollback',(await snapshot()).plugins.find(e=>e.id===id));
  await verify('rollback',original);
  const run='document.querySelector(".task-pane:not([hidden]) .run-button:enabled")';
  await wait(run);
  await js(run+'.click()');
  await wait('document.querySelector(".task-pane:not([hidden]) .output-card")?.innerText.includes('+JSON.stringify(sample.repeat(2))+')');
  check.executedAfterRollback=true;
  const styled=e=>e.id==='geography';
  const links='[...document.querySelectorAll("link[data-revision]")].filter(l=>l.href.includes("/assets/geography/ui.css"))';
  const verifyStyle=async (step,item)=>{
    await wait(item ? links+'.length===1 && '+links+'[0].sheet && '+links+'[0].dataset.revision==='+JSON.stringify(item.sha256) :
      links+'.length===0 && ![...document.styleSheets].some(s=>s.href?.includes("/assets/geography/ui.css"))');
    (check.styles??=[]).push({step,revision:item?.sha256??null});
  };
  const originalStyle=await load('original',styled);
  await verifyStyle('install',originalStyle);
  const patch=await load('patch',styled);
  await verifyStyle('upgrade',patch);
  await invoke('disable',originalStyle.id);
  await verifyStyle('disable');
  await invoke('enable',originalStyle.id);
  await verifyStyle('enable',patch);
  await invoke('rollback',(await snapshot()).plugins.find(styled));
  await verifyStyle('rollback',originalStyle);
  await invoke('uninstall',originalStyle.id);
  await verifyStyle('uninstall');
}
require(path.join(asar,'main.cjs'));
