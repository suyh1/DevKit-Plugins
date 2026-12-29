const fixtureItems = require('./fixture-items.cjs');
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
const profile=path.join(output,'profile');
const resumePair=process.argv.includes('--resume-theme-pair');
const resumeLayout=process.argv.includes('--resume-layout-bundle');
const resume=resumeLayout || resumePair;
let checkpoint;
assert.ok(!(resumeLayout && resumePair));
if(resume){
  const prior=JSON.parse(fs.readFileSync(path.join(output,'desktop.json')));
  checkpoint=prior.events.at(-1);
  assert.ok(checkpoint?.restartPending && !prior.error);
  assert.equal(checkpoint.scenario==='layout-bundle',resumeLayout);
  assert.notEqual(checkpoint.pid,process.pid);
  assert.deepEqual(prior.before,before);
  assert.deepEqual(prior.after,before);
  assert.ok(!fs.existsSync(path.join(output,'desktop-restart.json')));
}else{
  fs.mkdirSync(output);
  fs.mkdirSync(profile);
}
app.setPath('userData',profile);
app.setPath('sessionData',profile);
process.env.DEVKIT_PREVIEW_PROFILE=profile;
process.env.DEVKIT_DEV_ROOT=output;
const events=[];
const report=(code,error)=>{
  const after=hashes();
  fs.writeFileSync(path.join(output,resume?'desktop-restart.json':'desktop.json'),JSON.stringify({before,events,after,error:error?.message},null,2));
  assert.deepEqual(after,before);
  if(error)console.error(error.message);
  app.exit(code);
};
setTimeout(()=>report(1,Error('Timed out')),fs.existsSync(path.join(fixtures,'original'))?720000:180000);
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
  async function appearance(keep=false) {
    const {extensions}=await snapshot();
    assert.equal(extensions.filter(e=>e.tokensVersion).length,11);
    assert.equal(extensions.filter(e=>e.layout).length,8);
    const query=selector=>'document.querySelector('+JSON.stringify(selector)+')';
    const click = selector => js(query(selector)+'.click()');
    const settings = '.sidebar button[title="设置"]';
    await click(settings);
    await wait(query('.extension-options')+'?.checkVisibility()', '设置未打开');
    const themes=extensions.filter(e=>e.tokensVersion);
    const layouts=extensions.filter(e=>e.layout);
    if (themes.length) {
      await click('.setting-theme-library summary');
      await wait(query('.setting-theme-library [popover]')+'?.matches(":popover-open")','风格选择器未打开');
      for(const ext of themes) {
        const option='input[name=theme-style][value="'+ext.id+'"]';
        const saved='JSON.parse(localStorage.getItem("devkit:preferences")).themeStyle';
        const applied='document.documentElement.dataset.themeStyle';
        const before=await js(saved);
        await wait(query(option),'缺少已安装的主题');
        await click(option);
        await wait(applied+'==='+JSON.stringify(ext.id),'试用未生效');
        assert.equal(await js(saved),before);
        await click('.theme-picker .secondary-button');
        await wait(applied+'==='+JSON.stringify(before),'取消试用未恢复');
        await click(option);
        await wait(query('.theme-picker .primary-button'),'未提供应用操作');
        await click('.theme-picker .primary-button');
        await wait(saved+'==='+JSON.stringify(ext.id),'主题未保存');
        for (const mode of ['dark','light','system']) {
          await click('.settings-page [aria-label="明暗模式"] button[value="'+mode+'"]');
          await wait('JSON.parse(localStorage.getItem("devkit:preferences")).theme==='+JSON.stringify(mode),'明暗未更新');
          const actual=mode==='system'?await js('matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light"'):mode;
          await wait('document.documentElement.dataset.theme==='+JSON.stringify(actual),'明暗模式未正确渲染');
          const tokens=ext[actual];
          assert.equal(await js('getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()'),tokens.bg);
          const panel=await js('getComputedStyle(document.querySelector(".settings-section")).borderRadius');
          if(tokens['panel-radius'])assert.equal(panel,tokens['panel-radius']);
          if(tokens.finish==='translucent') assert.match(await js('getComputedStyle(document.querySelector(".settings-section")).backdropFilter'),/blur\(24px\)/);
          if(tokens.finish==='blend') assert.match(await js('getComputedStyle(document.querySelector(".home-launch .smart-open")).backgroundImage'),/linear-gradient/);
          if(tokens.finish==='double') assert.equal(await js('getComputedStyle(document.querySelector(".home-launch .smart-open")).borderTopStyle'),'double');
          if(keep){
            const fields=['chart','terminal-bg','terminal-text','focus','disabled','syntax-key','error','selection'];
            const values=await js('Object.fromEntries('+JSON.stringify(fields)+'.map(k=>[k,getComputedStyle(document.documentElement).getPropertyValue("--"+k).trim()]))');
            const base=await js('(()=>{const el=document.documentElement, previous=el.dataset.themeStyle;try{el.dataset.themeStyle="default";return getComputedStyle(el).getPropertyValue("--syntax-key").trim()}finally{el.dataset.themeStyle=previous}})()');
            assert.ok(base);
            for(const key of fields)assert.equal(values[key],key==='syntax-key'&&!Object.hasOwn(tokens,key)?base:tokens[key],key+' / '+ext.id);
            events.push({colors:ext.id,mode,values});
          }
          events.push({theme:ext.provider,mode,actual,bg:tokens.bg,panel});
        }
        console.log(ext.provider+' · 已验证主题试用、取消、应用及三种明暗模式');
      }
      if(await js(query('.setting-theme-library')+'.open'))await click('.setting-theme-library summary');
    }
    for(const ext of layouts) {
      const selector='.extension-options input[data-extension="'+ext.provider+'/'+ext.id+'"]';
      await wait(query(selector),'缺少布局选项');
      await click(selector);
      await wait(query('.confirm-dialog[open] .confirm-cancel'),'缺少授权确认');
      await click('.confirm-cancel');
      assert.equal(await js(query(selector)+'.checked'),false);
      if(keep&&ext.read){
        const labels=await js('[...document.querySelectorAll(".recent-extension")].map(el=>el.getAttribute("aria-label"))');
        assert.ok(!labels.includes(ext.name));
        assert.ok(!await js('(localStorage.getItem("devkit:layout:1")||"").includes('+JSON.stringify(ext.provider+'/'+ext.id)+')'));
        events.push({denied:ext.provider,notMounted:true,notSaved:true});
      }
      await click(selector);
      await wait(query('.confirm-dialog[open] .confirm-discard'),'缺少再次授权入口');
      await click('.confirm-discard');
      await wait(query(selector)+'.checked','授权后未启用');
      if(ext.mode==='replace'){
        const attr={'shell.navigation':'navigation','shell.layout':'frame','overview.layout':'overview','tool.card':'card'}[ext.slot];
        assert.ok(attr);
        await wait(query('.app')+'.dataset.'+attr+'==='+JSON.stringify(ext.layout.variant),'未切换 '+ext.slot);
      }
    }
    await click('.sidebar .brand');
    await wait(query('.app[data-navigation][data-overview][data-frame][data-card] .recent-extension')+'?.checkVisibility()', '组合未生效');
    assert.equal(await js('document.querySelectorAll(".recent-extension").length'),2);
    assert.ok(await js(query('.extension-status')+'?.checkVisibility()'));
    const state=await js('({theme:document.documentElement.dataset.themeStyle,layout:document.querySelector(".app").dataset.navigation,overflow:document.documentElement.scrollWidth-innerWidth})');
    assert.equal(state.theme,themes.at(-1).id);
    assert.ok(state.overflow<=1);
    events.push({combined:layouts.map(e=>e.provider),...state});
    await capture("combined");
    if(keep)return;
    await click(settings);
    await click('.extension-options > button');
    await wait('document.documentElement.dataset.themeStyle==="default" && !document.querySelector(".recent-extension,.app[data-navigation],.app[data-card],.app[data-frame],.app[data-overview],.extension-status")','恢复失败');
    await click('.sidebar .brand');
    events.push({restored:'default'});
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
    if(upgraded){
      await format('png');
      await wait('!'+find('.file-options input[type=range]'),'lossless format still shows quality');
      await format('jpeg');
      await wait(find('.file-options input[type=range]'),'lossy format missing quality');
      await format('png');
    }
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
      await wait(find(':is(.analysis-overlay,.im-frame) img[alt=对照图]')+'?.naturalWidth===320 || '+find('.file-error'),'missing image');
    };
    const save=async (name,magic,offset=0)=>{
      let suggested;
      const filePath=path.join(output,name);
      dialog.showSaveDialog=async (_w,options)=>{suggested=options.defaultPath;return {filePath,canceled:false}};
      await js('[...document.querySelectorAll("'+pane+':is(.analysis-actions button,.im-save)")].find(b=>["下载结果","下载所选版本"].includes(b.textContent.trim())).click()');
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
    const panel=count && await js('!!'+find('.mock-editors'));
    const sample=panel
      ? '[...document.querySelectorAll("'+pane+'.rp-commands button")].find(b=>b.textContent.trim()==="填入示例")'
      : '[...document.querySelectorAll("'+pane+'.editor-footer button")].find(b=>b.textContent.trim()==="示例")';
    await wait(sample,'missing example');
    await js(sample+'.click()');
    await wait(find('.run-button:enabled'),'run disabled');
    await js(find('.run-button')+'.click()');
    await wait(find('.status-success'),'run failed '+id);
    if(count)await wait(find('.status-success')+'.closest(".task-pane").innerText.includes("'+count+' 条")','missing result count');
    if(panel) {
      await wait(find('.mock-picker input[type=range]')+'?.max==="'+count+'"','record range');
      await wait(find('.mock-views')+'?.innerText.includes("导出 '+count+' 条")','full export');
    } else if(count)await wait(find('.output-card')+'?.innerText.includes("'+count+' 项")','missing records');
    else await wait(find('.output-card')+'?.innerText.includes("hellohello")','missing repeated text');
    await capture(count?'mock-'+count:'new-tool');
    events.push({run:id,count,max,result:'success'});
    await js('document.querySelector(".sidebar .brand").click()');
    await wait('document.querySelector(".overview-workspace:not([hidden])")','home');
  }
  await wait('document.querySelector(".smart-open textarea")','empty host');
  if(resumePair)return require('./frozen-theme-pair.cjs')({w,js,wait,request,snapshot,events,fixtures,capture,resumePair});
  if(resumeLayout)return require('./frozen-layout-bundle.cjs')({w,js,wait,request,snapshot,events,fixtures,capture,checkpoint});
  assert.deepEqual((await snapshot()).revisions,{});
  events.push({start:'empty'});
  if(process.argv.includes('--namesakes'))return require('./frozen-entries.cjs')({js,wait,request,snapshot,events,fixtures,card,find,capture});
  if(process.argv.includes('--theme-access'))return require('./frozen-theme-access.cjs')({w,js,wait,request,snapshot,events,fixtures,capture});
  if(process.argv.includes('--theme-pair'))return require('./frozen-theme-pair.cjs')({w,js,wait,request,snapshot,events,fixtures,capture});
  if(process.argv.includes('--layout-bundle') || process.argv.includes('--pause-layout-bundle'))return require('./frozen-layout-bundle.cjs')({w,js,wait,request,snapshot,events,fixtures,capture});
  if(process.argv.includes('--search'))return require('./frozen-search.cjs')({w,js,wait,request,snapshot,events,fixtures});
  const prompts=process.argv.includes('--prompts');
  const originals=new Map();
  for(const phase of ['before','after']){
    const root=path.join(fixtures,phase);
    const plugins=fixtureItems(JSON.parse(fs.readFileSync(path.join(root,'plugin-catalog-v3.json'))));
    for(const item of plugins){
      if(prompts&&item.kind!=='theme')continue;
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path.join(root,item.filename)]});
      const preview=await request('preview-import');
      assert.equal(await request('import',{...preview,confirmSchedule:true}),item.id);
      assert.equal((await snapshot()).revisions[item.id],item.sha256);
      if(phase==='before'){
        assert.ok(!originals.has(item.id),'Duplicate original '+item.id);
        originals.set(item.id,item);
      }
      events.push({install:item.id,version:item.version,sha256:item.sha256});
      console.log(item.id,item.version);
    }
    if(process.argv.includes('--theme-updates')){
      const directory=path.join(fixtures,'theme-update');
      const updates=fixtureItems(JSON.parse(fs.readFileSync(path.join(directory,'plugin-catalog-v3.json'))));
      const themes=(await snapshot()).extensions.filter(e=>e.tokensVersion);
      assert.equal(themes.length,11);
      assert.equal(updates.length,themes.length);
      const q=selector=>'document.querySelector('+JSON.stringify(selector)+')';
      const click=selector=>js(q(selector)+'.click()');
      const radius='getComputedStyle(document.querySelector(".settings-section")).borderRadius';
      await click('.sidebar button[title="设置"]');
      await wait(q('.extension-options')+'?.checkVisibility()', 'settings');
      await click('.settings-page [aria-label="明暗模式"] button[value="light"]');
      await wait('document.documentElement.dataset.theme==="light"','light');
      for(const ext of themes){
        const update=updates.find(item=>item.id===ext.provider);
        const option='input[name=theme-style][value="'+ext.id+'"]';
        const applied='document.documentElement.dataset.themeStyle===';
        if(!await js(q('.setting-theme-library [popover]')+'?.matches(":popover-open")'))
          await click('.setting-theme-library summary');
        await wait(q(option),'original '+ext.id);
        await click(option);
        await wait(q('.theme-picker .primary-button'),'apply '+ext.id);
        await click('.theme-picker .primary-button');
        await wait(applied+JSON.stringify(ext.id),'active '+ext.id);
        const original=await js(radius);
        assert.notEqual(original,'17px');
        dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path.join(directory,update.filename)]});
        const preview=await request('preview-import');
        assert.equal(await request('import',{...preview,confirmSchedule:true}),ext.provider);
        assert.equal((await snapshot()).revisions[ext.provider],update.sha256);
        await wait(applied+JSON.stringify(ext.id)+' && '+radius+'==="17px"','upgrade '+ext.id);
        if(ext===themes[0])await capture('theme-updated');
        const current=(await request('list')).find(p=>p.id===ext.provider);
        await request('rollback',current);
        await wait(applied+JSON.stringify(ext.id)+' && '+radius+'==='+JSON.stringify(original),'rollback '+ext.id);
        await request('uninstall',ext.provider);
        await wait(applied+'"default" && !'+q(option),'remove '+ext.id);
        assert.ok(!(await snapshot()).revisions[ext.provider]);
        events.push({theme:ext.id,original,updated:'17px',sha256:update.sha256,rollback:true,removed:true});
        console.log('Theme upgrade '+ext.id);
      }
      return;
    }
    if(process.argv.includes('--recovery'))return require('./frozen-recovery.cjs')({w,js,wait,snapshot,events,capture});
    if(process.argv.includes('--layout-review'))return require('./frozen-layout-review.cjs')({w,js,wait,snapshot,request,events,capture,appearance});
    if(prompts){
      await require('./frozen-prompts.cjs')({js,snapshot,request,output,events});
      return;
    }
    if(plugins.some(p=>p.id==='image-tools'))await runImage(phase==='after');
    if(phase==='before'){await run('mock-data',10,1000);await appearance();}
    else {
      await run('mock-data',7,37);
      const newId=plugins.find(p=>p.id.startsWith('probe-')).id;
      const installed=await snapshot();
      const probeTool=installed.desktop.find(item=>item.id===newId && item.group==='tools');
      assert.ok(probeTool.commands.includes('复写样本'));
      assert.equal(probeTool.action,'复写输入');
      assert.equal(installed.registry.sharing[newId+'-panel'].guide.summary,'将原文连续输出两次。');
      events.push({probe:newId,action:probeTool.action,command:probeTool.commands[0],guide:installed.registry.sharing[newId+'-panel'].guide.summary});
      await run(newId);
      if(fs.existsSync(path.join(fixtures,'split'))) {
        const catalog=await require('./frozen-catalog.cjs')({w,js,wait,card,request,snapshot,fixtures,output,id:newId});
        events.push({catalog});
      }
      await request('disable',newId);
      await wait('!'+card(newId),'disabled card');
      assert.ok(!(await snapshot()).registry.sharing?.[newId+'-panel']);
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
        const original=originals.get(id);
        assert.ok(original,'Missing original '+id);
        assert.match(original.version,/^[1-9]\d*\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
        assert.notEqual(current.installedVersion,original.version);
        assert.equal(current.rollbackVersion,original.version);
        await request('rollback',current);
        const restored=await snapshot();
        assert.equal(restored.revisions[id],original.sha256);
        assert.equal(restored.plugins.find(p=>p.id===id)?.installedVersion,original.version);
        events.push({lifecycle:id,rollback:current.rollbackVersion});
      }
      for(const id of Object.keys((await snapshot()).revisions))await request('uninstall',id);
      assert.deepEqual((await snapshot()).revisions,{});
      await wait('!'+card('mock-data'),'stale mock');
      events.push({end:'empty'});
    }
  }
  if (fs.existsSync(path.join(fixtures,'original'))) {
    await require('./frozen-lifecycle.cjs')(fixtures, {
      snapshot,
      change: request,
      async install(file,id) {
        dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});
        const preview=await request('preview-import');
        assert.equal(await request('import',{...preview,confirmSchedule:true}),id);
      },
    }, result=>{events.push({matrix:result});console.log('Lifecycle',result.id);});
    events.push({end:'empty'});
  }
}
require(path.join(asar,'main.cjs'));
