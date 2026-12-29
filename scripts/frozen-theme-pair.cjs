const fixtureItems = require('./fixture-items.cjs');
// Invoked by frozen-desktop.cjs. Only the new desktop profile and probe folders are writable.
const assert=require('node:assert/strict');
const {dialog,nativeTheme}=require('electron');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const path=require('node:path');

module.exports=async function themePairReview({w,js,wait,request,snapshot,events,fixtures,capture,resumePair}) {
  const wc=w.webContents;
  const directory=path.join(fixtures,'theme-pair');
  const [a,b]=fixtureItems(require(path.join(directory,'plugin-catalog-v3.json')));
  const q=s=>'document.querySelector('+JSON.stringify(s)+')';
  const click=async s=>{await wait(q(s),s);await js(q(s)+'.click()')};
  const settings='.sidebar button[title="设置"]';
  const panel='.setting-theme-library [popover]';
  const active='document.documentElement.dataset.themeStyle';
  const mode='document.documentElement.dataset.theme';
  const prefs='JSON.parse(localStorage.getItem("devkit:preferences"))';
  const selected=()=>js(prefs+'.themePair');
  const owner=p=>[p.publisher,p.logicalId,'themes',p.contributes.themes[0].id].join('/');
  const open=async()=>{
    if(!await js(q(panel)+'?.matches(":popover-open")'))await click('.setting-theme-library summary');
    await wait(q(panel)+'?.matches(":popover-open")','theme picker');
  };
  const reload=async()=>{
    const loaded=once(wc,'did-finish-load');
    wc.reload();
    await loaded;
    await wait(q('.smart-open textarea'),'reload');
  };
  const check=async (theme,target)=>{
    await wait(active+'==='+JSON.stringify(theme?.id??'default')+' && '+mode+'==='+JSON.stringify(target),'active '+target);
    if(!theme)return;
    const ext=(await snapshot()).extensions.find(v=>v.provider===theme.id);
    for(const key of ['bg','chart','terminal-bg','terminal-text','syntax-key','error']){
      assert.equal(await js('getComputedStyle(document.documentElement).getPropertyValue("--'+key+'").trim()'),ext[target][key]);
    }
  };
  const trial=async(target,theme)=>{
    await open();
    await click('.theme-picker [aria-label="应用范围"] button[value="'+target+'"]');
    await click('input[name=theme-style][value="'+theme.id+'"]');
    await wait(q('.theme-picker .primary-button'),'trial started');
    await check(theme,target);
  };
  const assertSample=async(prefix,mode,expected)=>{
    const sample=prefix+' .theme-sample[data-sample="'+mode+'"]';
    for(const selector of ['input','table','code','.theme-sample-error'])await wait(q(sample+' '+selector),'sample '+selector);
    assert.equal(await js('getComputedStyle('+q(sample)+').getPropertyValue("--sample-bg").trim()'),expected.bg);
  };
  const size=async width=>{
    await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
    await wait('innerWidth==='+width,'viewport');
    await delay(300);
    assert.ok(await js('document.documentElement.scrollWidth<=innerWidth+1'),'viewport overflow '+width);
  };
  const pair={light:owner(a),dark:owner(b)};
  wc.debugger.attach();
  const source=nativeTheme.themeSource;
  try {
    if(resumePair){
      assert.deepEqual((await snapshot()).revisions,{[a.id]:a.sha256,[b.id]:b.sha256});
      assert.deepEqual(await selected(),pair);
      assert.deepEqual(await js('['+prefs+'.fontSize,'+prefs+'.density,'+prefs+'.theme]'),[17,'compact','system']);
      nativeTheme.themeSource='light';
      await check(a,'light');
      nativeTheme.themeSource='dark';
      await check(b,'dark');
      await click(settings);
      await capture('pair-restart');
      events.push({pair,restarted:true,pid:process.pid});
    }else{
      nativeTheme.themeSource='light';
      await js('localStorage.setItem("devkit:preferences",'+JSON.stringify(JSON.stringify({themeStyle:a.id,theme:'system',fontSize:17,density:'compact'}))+')');
      await reload();
      await check(null,'light');
      await click(settings);
      await wait(q('.theme-missing button'),'optional install hint');
      await capture('missing-theme');
      dialog.showOpenDialog=async()=>({canceled:false,filePaths:[directory]});
      await request('offline-choose');
      await js('window.dispatchEvent(new CustomEvent("devkit:open-plugins",{detail:{view:"offline"}}))');
      const card=p=>'[data-plugin-id="'+p.id+'"]';
      for(const p of [a,b]) for(const mode of ['light','dark'])await assertSample(card(p),mode,p.themePreviews[0][mode]);
      assert.deepEqual((await snapshot()).revisions,{});
      await size(1400);
      await capture('signed-appearance-shop');
      await size(390);
      await capture('signed-appearance-shop-mobile');
      await size(1400);
      events.push({beforeInstall:'offline library',samples:4,legacyFallback:true});
      for(const item of [a,b]) {
        dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path.join(directory,item.filename)]});
        const preview=await request('preview-import');
        assert.equal(await request('import',preview),item.id);
        assert.equal((await snapshot()).revisions[item.id],item.sha256);
        events.push({install:item.id,sha256:item.sha256});
      }
      await click(card(b)+' [data-plugin-action="try-theme"]');
      await wait(q(panel)+'?.matches(":popover-open")','store trial opens settings');
      await check(b,'light');
      await click('.theme-picker .secondary-button');
      await check(a,'light');
      events.push({directTrial:b.id,restored:a.id});
      await wait('!'+q('.theme-missing'),'legacy migration');
      await trial('dark',b);
      await assertSample('.theme-picker','light',a.themePreviews[0].light);
      await assertSample('.theme-picker','dark',b.themePreviews[0].dark);
      await capture('pair-trial');
      await click('.theme-picker .secondary-button');
      await check(a,'light');
      await trial('dark',b);
      await click('.theme-picker .primary-button');
      await wait(prefs+'.themePair.dark==='+JSON.stringify(owner(b)),'dark key');
      assert.deepEqual(await selected(),pair);
      await click('.theme-actions .text-button');
      await wait(prefs+'.themePair.dark==='+JSON.stringify(owner(a)),'undo');
      await trial('dark',b);
      await click('.theme-picker .primary-button');
      await wait(prefs+'.themePair.dark==='+JSON.stringify(owner(b)),'reapply');
      await size(390);
      await open();
      const footer=await js(`(()=>{
        const body=document.querySelector('.theme-picker-scroll'),bar=document.querySelector('.theme-picker .theme-actions');
        const end=body.querySelector('.theme-option:last-child');
        body.scrollTop=body.scrollHeight;
        const bottom=end.getBoundingClientRect().bottom,top=bar.getBoundingClientRect().top;
        const result={bottom,top,visible:bar.checkVisibility()&&bar.getBoundingClientRect().bottom<=innerHeight};
        body.scrollTop=0;
        return result;
      })()`);
      assert.ok(footer.visible&&footer.bottom<=footer.top+1,JSON.stringify(footer));
      events.push({width:390,footer});
      await capture('pair-picker-mobile');
      assert.ok(await js(q(panel)+'.scrollWidth<='+q(panel)+'.clientWidth+1'),'mobile picker overflow');
      await size(1400);
      nativeTheme.themeSource='dark';
      await check(b,'dark');
      await reload();
      await check(b,'dark');
      assert.deepEqual(await selected(),pair);
      assert.deepEqual(await js('['+prefs+'.fontSize,'+prefs+'.density,'+prefs+'.theme]'),[17,'compact','system']);
      await click(settings);
      await trial('light',b);
      await click('.setting-theme-library summary');
      await check(b,'dark');
      await trial('dark',a);
      const start=Date.now();
      await delay(30100);
      await wait('!'+q('.theme-picker .primary-button'),'timeout');
      await check(b,'dark');
      events.push({pair,undo:true,cancel:true,closed:true,timeoutMs:Date.now()-start,reload:true,system:true,widths:[1400,390]});
      if(process.argv.includes('--pause-theme-pair')){
        events.push({restartPending:true,pid:process.pid});
        return;
      }
    }
    await request('disable',b.id);
    await check(null,'dark');
    nativeTheme.themeSource='light';
    await check(a,'light');
    await request('enable',b.id);
    nativeTheme.themeSource='dark';
    await check(b,'dark');
    await request('uninstall',b.id);
    await check(null,'dark');
    await wait(q('.theme-missing'),'missing dark theme');
    nativeTheme.themeSource='light';
    await check(a,'light');
    assert.deepEqual(await selected(),pair);
    events.push({disabled:b.id,enabled:b.id,removed:b.id,unaffected:a.id});
    await request('uninstall',a.id);
    assert.deepEqual((await snapshot()).revisions,{});
  }finally{
    nativeTheme.themeSource=source;
    if(wc.debugger.isAttached())wc.debugger.detach();
  }
};
