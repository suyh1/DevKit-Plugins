// Exercise the real renderer with missing animation frames and interrupted boot markers.
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
module.exports=async ({w,js,wait,snapshot,events,capture})=>{
  const theme=(await snapshot()).extensions.find(e=>e.tokensVersion);
  const q=s=>'document.querySelector('+JSON.stringify(s)+')';
  const key='devkit:appearance:boot';
  const status=q('.appearance-recovery');
  const editor=q('.task-pane:not([hidden]) textarea');
  const click=s=>js(q(s)+'.click()');
  const active='document.documentElement.dataset.themeStyle';
  const prefs='JSON.parse(localStorage.getItem("devkit:preferences"))';
  async function reload(){
    const loaded=once(w.webContents,'did-finish-load');
    w.webContents.reload();
    await loaded;
    await wait(q('.smart-open textarea'),'workbench');
  }
  await js('localStorage.setItem("devkit:preferences",JSON.stringify({...'+prefs+',themeStyle:'+JSON.stringify(theme.id)+'}))');
  await reload();
  await wait(active+'==='+JSON.stringify(theme.id),'installed theme');
  await wait('!localStorage.getItem('+JSON.stringify(key)+')','first paint');
  await click('.overview-library-entry');
  await wait('!document.querySelector(".home-catalog")?.inert','library');
  await click('button[aria-label="新建离线二维码生成任务"]');
  await wait(editor,'editor');
  await js(editor+'.focus()');
  await w.webContents.insertText('draft retained during recovery');
  const draft=async()=>assert.equal(await js(editor+'.value'),'draft retained during recovery');
  await draft();
  const hotkey='window.dispatchEvent(new KeyboardEvent("keydown",{key:"F12",ctrlKey:true,shiftKey:true,cancelable:true}))';
  await js(hotkey);
  await wait(status+' && '+active+'==="default"','emergency fallback');
  await draft();
  await js('window.savedRAF=window.requestAnimationFrame;window.requestAnimationFrame=()=>0;void 0');
  const start=Date.now();
  try{
    await click('.appearance-recovery button');
    await wait(active+'==='+JSON.stringify(theme.id),'retry theme');
    await wait(status+' && '+active+'==="default"','render timeout');
    assert.ok(Date.now()-start>=4900);
    events.push({blockedFramesMs:Date.now()-start,theme:theme.id});
  }finally{await js('window.requestAnimationFrame=window.savedRAF;delete window.savedRAF;void 0')}
  await draft();
  await capture('recovery');
  await click('.appearance-recovery button');
  await wait(active+'==='+JSON.stringify(theme.id)+' && !'+status,'retry after paint');
  await draft();
  events.push({draft:true,retry:true});
  // A pair of non-clean exits is represented by its persisted startup journal.
  await js('localStorage.setItem('+JSON.stringify(key)+','+JSON.stringify(JSON.stringify({attempts:2,names:[theme.id]}))+')');
  // Clean reload normally clears the marker. Recreate it at document start once.
  const dbg=w.webContents.debugger;
  dbg.attach('1.3');
  try{
    const source='localStorage.setItem('+JSON.stringify(key)+','+JSON.stringify(JSON.stringify({attempts:2,names:[theme.id]}))+')';
    const {identifier}=await dbg.sendCommand('Page.addScriptToEvaluateOnNewDocument',{source});
    await reload();
    await dbg.sendCommand('Page.removeScriptToEvaluateOnNewDocument',{identifier});
    await wait(status+'?.textContent.includes('+JSON.stringify(theme.id)+') && '+active+'==="default"','interrupted boot fallback');
  }finally{dbg.detach()}
  await click('.appearance-recovery button:last-child');
  await wait('!'+status+' && '+prefs+'.themeStyle==="default"','permanent disable');
  await reload();
  await delay(300);
  assert.equal(await js(active),'default');
  assert.equal(await js('!!'+status),false);
  events.push({simulatedInterruptedStarts:2,disabled:true,baseAfterReload:true});
  console.log('Appearance recovery passed');
};
