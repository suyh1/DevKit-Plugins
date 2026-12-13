// Real guest renderer, in an ephemeral profile on the fixture's loopback server.
const {app,BrowserWindow}=require('electron');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {origin,cookie,mode,output,profile,panel}=JSON.parse(process.env.DEVKIT_PORTAL_CASE);
delete process.env.DEVKIT_PORTAL_CASE;
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
app.setPath('userData',profile);
app.setPath('sessionData',profile);
app.disableHardwareAcceleration();
app.enableSandbox();
app.whenReady().then(async()=>{
  const win=new BrowserWindow({show:false,width:1360,height:870,webPreferences:{backgroundThrottling:false,contextIsolation:true,nodeIntegration:false}});
  const wc=win.webContents;
  const js=code=>wc.executeJavaScript(code,true);
  const wait=async(expr,msg)=>{
    for(let i=0;i<200;i++){if(await js('Boolean('+expr+')'))return;await delay(75)}
    throw Error(msg+' '+await js('document.body.innerText.slice(-360)'));
  };
  const eq=cookie.indexOf('=');
  await wc.session.cookies.set({url:origin,name:cookie.slice(0,eq),value:cookie.slice(eq+1),path:'/',httpOnly:true});
  if(mode==='hidden'){
    await win.loadURL(origin+'/#'+panel);
    await wait('document.querySelector("button[data-search-capsule]") && document.querySelector(".portal-current")','accessible fallback');
    assert.ok(!await js('document.querySelector("[data-test-repeat]") || document.body.innerText.includes("复写工作区")'));
    await js('document.querySelector("button[data-search-capsule]").click()');
    await wait('document.activeElement.matches(".command-dialog input")','search focus');
    for (const width of [1360,390]) {
      win.setContentSize(width,860);
      for(const term of ['复写工作区','#'+panel]){
        await js('(()=>{const el=document.querySelector(".command-dialog input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,'+JSON.stringify(term)+');el.dispatchEvent(new Event("input",{bubbles:true}))})()');
        await delay(550);
        assert.equal(await js('document.querySelector(".command-dialog input").value'),term);
        assert.equal(await js('document.querySelectorAll(".command-results [role=option]").length'),0);
      }
      fs.writeFileSync(path.join(output,'hidden-'+width+'.png'),(await wc.capturePage()).toPNG());
    }
    app.exit(0);
    return;
  }
  await win.loadURL(origin+'/#project-archive');
  const product='document.querySelector(".ar-product")';
  const remove='[...document.querySelectorAll(".ar-product button")].find(b=>b.innerText.includes("删除临时成品"))';
  await wait('document.querySelector(".ar-results button[aria-expanded]")','missing result action');
  await js('document.querySelector(".ar-results button[aria-expanded=false]")?.click()');
  await wait(product+'?.querySelector("a[download]")','missing product');
  assert.equal(await js('Boolean('+remove+')'),mode!=='denied');
  wc.debugger.attach();
  for(const width of [1360,390]){
    win.setContentSize(width,860);
    await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width,height:860,deviceScaleFactor:1,mobile:false});
    await wait('innerWidth==='+width,'size');
    await js(product+'.scrollIntoView({block:"center"})');
    await delay(550);
    const bounds=await js('(()=>{const el='+product+';return {page:document.documentElement.scrollWidth-innerWidth,overflow:el.scrollWidth-el.clientWidth,visible:[...el.querySelectorAll("a,button")].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.width>0&&r.bottom<=innerHeight+1&&r.top>=0})}})()');
    assert.ok(bounds.page<=1&&bounds.overflow<=1&&bounds.visible,JSON.stringify({width,...bounds}));
    if(width===390){
      assert.ok(await js('(()=>{const picker=document.querySelector(".ar-section-picker");return picker.checkVisibility()&&picker.getBoundingClientRect().top>=document.querySelector(".ar-actions").getBoundingClientRect().bottom-1})()'),'toolbar covers section switch');
      if(mode==='granted')assert.ok(await js(product+'.querySelector("button").getBoundingClientRect().top>='+product+'.querySelector("strong").getBoundingClientRect().bottom'),'product name crowded by actions');
    }
    await wc.capturePage();
    await delay(150);
    fs.writeFileSync(path.join(output,mode+'-'+width+'.png'),(await wc.capturePage()).toPNG());
  }
  if(mode==='granted'){
    await js(remove+'.click()');
    await wait('document.querySelector(".confirm-dialog[open] .confirm-cancel")','missing confirmation');
    await js('document.querySelector(".confirm-dialog[open] .confirm-cancel").click()');
    await wait('!document.querySelector(".confirm-dialog[open]")','cancel failed');
    assert.ok(await js('Boolean('+product+')'));
  }
  const frame=async name=>{
    for(const width of [391,390]){
      await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width,height:860,deviceScaleFactor:1,mobile:false});
      await wait('innerWidth==='+width,'frame width');
      await delay(550);
      await wc.capturePage();
    }
    await delay(240);
    fs.writeFileSync(path.join(output,name+'.png'),(await wc.capturePage()).toPNG());
  };
  if(mode==='confirm'){
    await js(remove+'.click()');
    const confirm='[...document.querySelectorAll(".confirm-dialog[open] button")].find(b=>b.textContent.trim()==="删除")';
    await wait(confirm,'missing delete confirmation');
    await frame('confirm-dialog');
    await js(confirm+'.click()');
    await wait('!document.querySelector(".confirm-dialog[open]")&&!'+product,'product still exists');
  }
  if(panel && mode!=='confirm'){
    await win.loadURL(origin+'/#'+panel);
    const root='document.querySelector("[data-test-repeat]")';
    await wait(root+'?.checkVisibility({opacityProperty:true})','missing visible probe workspace');
    await js(root+'.scrollIntoView({block:"center"})');
    assert.ok(await js(root+'.textContent.includes("输入文字，点击复写可将原文连续输出两次。")'));
    const button=root+'.querySelector("button")';
    assert.equal(await js('Boolean('+button+')'),mode==='granted');
    if(mode==='granted'){
      await js(button+'.click()');
      await wait(root+'.querySelector("output").textContent==="hellohello"','probe output');
    }
    assert.ok(await js(root+'.scrollWidth<='+root+'.clientWidth+1'));
    await wait('document.body.innerText.includes("复写工作区") && '+root+'.getBoundingClientRect().top>=0','probe not in viewport');
    await frame('probe-'+mode);
    assert.ok(!fs.readFileSync(path.join(output,'probe-'+mode+'.png')).equals(fs.readFileSync(path.join(output,mode+'-390.png'))),'stale capture');
  }
  app.exit(0);
}).catch(error=>{console.error(error.message);app.exit(1)});
