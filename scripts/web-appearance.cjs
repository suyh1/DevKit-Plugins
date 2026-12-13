const {app,BrowserWindow}=require('electron');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {once}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const {origin,cookie,transfer,profile,output,themes,live}=JSON.parse(process.env.DEVKIT_WEB_CASE);
delete process.env.DEVKIT_WEB_CASE;
app.setPath('userData',profile);
app.setPath('sessionData',profile);
app.disableHardwareAcceleration();
app.enableSandbox();
app.whenReady().then(async()=>{
  let cases=0;
  const checks=[];
  for(const [target,url,menu] of [['portal',origin,'.portal-appearance'],['transfer',transfer,'.transfer-appearance']]){
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+$/);
    const win=new BrowserWindow({show:false,useContentSize:true,width:1360,height:880,webPreferences:{
      partition:'theme-'+target,backgroundThrottling:false,nodeIntegration:false,contextIsolation:true,sandbox:true}});
    const wc=win.webContents;
    const js=code=>wc.executeJavaScript(code,true);
    const q=selector=>'document.querySelector('+JSON.stringify(selector)+')';
    const wait=async(expr,label)=>{
      for(let i=0;i<200;i++){if(await js('Boolean('+expr+')'))return;await delay(55)}
      throw Error(target+' '+label+' '+await js('document.body.innerText.slice(0,230)'));
    };
    if(target==='portal'){
      const i=cookie.indexOf('=');
      await wc.session.cookies.set({url,name:cookie.slice(0,i),value:cookie.slice(i+1),path:'/',httpOnly:true});
    }
    await win.loadURL(url+'/');
    await wait(q(menu),'missing appearance');
    const select=q(menu+' select');
    await wait(select+'?.options.length===12','incomplete themes');
    assert.equal(await js('document.documentElement.dataset.themeStyle'),'default');
    const click=async selector=>{await wait(q(selector),selector);await js(q(selector)+'.click()')};
    const choose=async id=>{
      await js('{const el='+select+';el.value='+JSON.stringify(id)+';el.dispatchEvent(new Event("change",{bubbles:true}));true}');
      await wait('document.documentElement.dataset.themeStyle==='+JSON.stringify(id),'theme '+id);
    };
    wc.debugger.attach();
    for(const width of [1360,390]){
      win.setContentSize(width,880);
      await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width,height:880,deviceScaleFactor:1,mobile:false});
      await wait('innerWidth==='+width,'viewport');
      if(!await js(q(menu)+'.open'))await click(menu+' summary');
      for(const {id,bg} of [{id:'default'},...themes]){
        const old=await js('document.documentElement.dataset.themeStyle');
        await choose(id);
        await click('.web-theme-actions button:first-of-type');
        await wait('document.documentElement.dataset.themeStyle==='+JSON.stringify(old),'cancel '+id);
        await choose(id);
        await click('.web-theme-actions button:last-child');
        assert.equal(await js('localStorage.getItem("devkit:'+target+'-theme-style")'),id);
        for(const mode of ['light','dark','system']){
          await click('.web-theme button[value="'+mode+'"]');
          const resolved=mode==='system'?await js('matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"'):mode;
          await wait('document.documentElement.dataset.theme==="'+resolved+'"','mode '+mode);
          if(bg)assert.equal(await js('getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()'),bg[resolved==='dark'?1:0]);
          const bounds=await js('(()=>{const panel='+q('.web-theme')+',box=panel.getBoundingClientRect();return [box.left,box.right-innerWidth,panel.scrollWidth-panel.clientWidth,document.documentElement.scrollWidth-innerWidth]})()');
          assert.ok(bounds[0]>=-1 && bounds.slice(1).every(v=>v<=1),target+' '+width+' '+id+' '+bounds);
          cases++;
          if(id===themes.at(-1).id && mode!=='system'){
            await wait(`(()=>{const btn=document.querySelector('.web-theme button[aria-pressed=true]');
              const pill=btn.parentElement.querySelector('.motion-pill')?.getBoundingClientRect();
              if(!pill||!pill.width)return true;
              const rect=btn.getBoundingClientRect();
              return Math.abs(pill.left-rect.left)<1 && Math.abs(pill.width-rect.width)<1})()`,'selected control alignment');
            await delay(350);
            fs.writeFileSync(path.join(output,target+'-'+width+'-'+mode+'.png'),(await wc.capturePage()).resize({width}).toPNG());
          }
        }
      }
    }
    const range=q(menu+' select[aria-label$="应用范围"]');
    const [a,b]=target==='portal'?themes.slice(0,2):themes.slice(2,4);
    const applyTo=async (target,theme)=>{
      await js('{const el='+range+';el.value='+JSON.stringify(target)+';el.dispatchEvent(new Event("change",{bubbles:true}));true}');
      await choose(theme.id);
      await click('.web-theme-actions button:last-child');
    };
    await applyTo('light',a);
    await applyTo('dark',b);
    const reload=once(wc,'did-finish-load');
    wc.reload();
    await reload;
    await wait(select+'?.querySelectorAll("option:enabled").length===12','reloaded pair');
    if(!await js(q(menu)+'.open'))await click(menu+' summary');
    const checkPair=async dark=>{
      for(const [mode,id] of [['light',a.id],['dark',dark]]){
        await click('.web-theme button[value="'+mode+'"]');
        await wait('document.documentElement.dataset.themeStyle==='+JSON.stringify(id),'saved pair '+mode+' '+id);
      }
    };
    await checkPair(b.id);
    await delay(650);
    if(!await js(q(menu)+'.open'))await click(menu+' summary');
    await wait(q('.web-theme')+'?.checkVisibility()','appearance panel');
    await delay(350);
    fs.writeFileSync(path.join(output,target+'-pair.png'),(await wc.capturePage()).resize({width:390}).toPNG());
    checks.push(async phase=>{
      win.webContents.sendInputEvent({type:'mouseMove',x:5,y:5});
      await js('window.dispatchEvent(new Event("focus"))');
      const options=()=>js('Array.from('+select+'.options,e=>e.value).filter(Boolean)');
      if(phase==='partial'){
        await wait(select+'?.querySelectorAll("option:enabled").length===11','one withdrawal '+target);
        assert.deepEqual((await options()).sort(),['default',...themes.map(e=>e.id).filter(id=>id!==b.id)].sort());
        await checkPair('default');
        return;
      }
      if(phase==='original'||phase==='upgraded'){
        await wait(select+'?.querySelectorAll("option:enabled").length===12','shared themes '+phase);
        assert.deepEqual((await options()).sort(),['default',...themes.map(e=>e.id)].sort());
        if(!await js(q(menu)+'.open'))await click(menu+' summary');
        await click('.web-theme button[value="light"]');
        for(const {id} of themes){
          await choose(id);
          await click('.web-theme-actions button:last-child');
          const radius=await js('getComputedStyle(document.documentElement).getPropertyValue("--panel-radius").trim()');
          if(phase==='upgraded')assert.equal(radius,'17px',target+' '+id);
          else assert.notEqual(radius,'17px',target+' '+id);
        }
        return;
      }
      await wait(select+'?.querySelectorAll("option:enabled").length===1 && document.documentElement.dataset.themeStyle==="default"','revocation');
      assert.deepEqual(await options(),['default']);
    });
  }
  const response=once(process,'message');
  process.send({cases,themes:themes.length,surfaces:['portal','transfer'],widths:[1360,390]});
  assert.equal((await response)[0],'partial');
  await Promise.all(checks.map(check=>check('partial')));
  const revoked=once(process,'message');
  process.send('partial');
  assert.equal((await revoked)[0],'revoked');
  await Promise.all(checks.map(check=>check()));
  if(live){
    let previous='revoked';
    for(const phase of ['original','reauthorize','upgraded','removed','done']){
      const message=once(process,'message');
      process.send(previous);
      assert.equal((await message)[0],phase);
      if(phase!=='done')await Promise.all(checks.map(check=>check(phase)));
      previous=phase;
    }
  }
  app.exit(0);
}).catch(error=>{console.error(error.stack);app.exit(1)});
