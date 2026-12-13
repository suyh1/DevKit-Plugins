const assert=require('node:assert/strict');
const path=require('node:path');
const {dialog}=require('electron');
const {verifySuggestions}=require('../plugins/task-search/search-smoke.cjs');

module.exports=async ({w,js,wait,request,snapshot,events,fixtures})=>{
  const dir=path.join(fixtures,'original');
  const catalog=require(path.join(dir,'official-plugins.json')).plugins;
  async function install(id){
    const item=catalog.find(p=>p.id===id);
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path.join(dir,item.filename)]});
    const preview=await request('preview-import');
    assert.equal(await request('import',{...preview,confirmSchedule:true}),id);
    assert.equal((await snapshot()).revisions[id],item.sha256);
    events.push({install:id,sha256:item.sha256});
  }
  await install('project-archive');
  w.setMinimumSize(320,480);
  w.webContents.debugger.attach('1.3');
  try{
    for(const width of [1360,390]){
      await w.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false});
      await wait('innerWidth==='+width,'viewport');
      const query='想让手机收到电脑里的这份文件';
      await js(`{const el=document.querySelector('.smart-open textarea');
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(query)});
        el.dispatchEvent(new InputEvent('input',{bubbles:true}));void 0}`);
      await wait('document.querySelector(".smart-open-status button")?.textContent === "离线智能搜索"','offline before install');
      await install('task-search');
      await verifySuggestions(w,catalog,query);
      assert.ok(!(await snapshot()).revisions['task-search']);
      events.push({width,ports:[9020,9031,9017],hostname:'localhost',name:true,alias:true,disabledTarget:true,uninstalledProvider:true});
      console.log('Search passed',width);
    }
  } finally { w.webContents.debugger.detach(); }
  await request('uninstall','project-archive');
  assert.deepEqual((await snapshot()).revisions,{});
};
