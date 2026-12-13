// Real guest renderer, in an ephemeral profile on the fixture's loopback server.
const {app,BrowserWindow}=require('electron');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {origin,cookie,mode,output,profile}=JSON.parse(process.env.DEVKIT_PORTAL_CASE);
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
  await win.loadURL(origin+'/#project-archive');
  const product='document.querySelector(".ar-product")';
  const remove='[...document.querySelectorAll(".ar-product button")].find(b=>b.innerText.includes("删除临时成品"))';
  await wait('document.querySelector(".ar-results button[aria-expanded]")','missing result action');
  await js('document.querySelector(".ar-results button[aria-expanded=false]")?.click()');
  await wait(product+'?.querySelector("a[download]")','missing product');
  assert.equal(await js('Boolean('+remove+')'),mode==='granted');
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
  app.exit(0);
}).catch(error=>{console.error(error.message);app.exit(1)});
