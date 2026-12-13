// Frozen app, real monitor and xterm, disposable local loopback peers only.
const {app,dialog,ipcMain}=require('electron');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {once}=require('node:events');
const {generateKeyPairSync,randomUUID,createHash}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const [fixtures,asar,installer,runtime,zip,output,host]=process.argv.slice(2);
const hashes=()=>Object.fromEntries([asar,installer,runtime,zip].map(file=>[path.basename(file),createHash('sha256').update(require('original-fs').readFileSync(file)).digest('hex')]));
app.disableHardwareAcceleration();
const before=hashes(), events=[];
// Observe the real handler. Never bypass origin checks or retain payloads.
const terminal={reads:0,closed:0,pending:0,rejected:0,connections:0};
const register=ipcMain.handle.bind(ipcMain);
ipcMain.handle=(channel,handler)=>channel!=='devkit:lan-hosts'?register(channel,handler):register(channel,async(event,...args)=>{
  terminal.pending++;
  if(args[0]==='terminal-read')terminal.reads++;
  try{
    const result=await handler(event,...args);
    if(args[0]==='terminal-close'&&!result?.error)terminal.closed++;
    return result;
  }catch(error){terminal.rejected++;throw error;}
  finally{terminal.pending--;}
});
fs.mkdirSync(output);
const profile=path.join(output,'profile');
fs.mkdirSync(profile);
app.setPath('userData',profile);app.setPath('sessionData',profile);
process.env.DEVKIT_PREVIEW_PROFILE=profile;process.env.DEVKIT_DEV_ROOT=output;
function finish(error){
  const after=hashes();
  fs.writeFileSync(path.join(output,'matrix.json'),JSON.stringify({before,events,terminal,after,error:error?.message},null,2));
  if(error)console.error(error.stack);
  assert.deepEqual(after,before);
  app.exit(error?1:0);
}
setTimeout(()=>finish(Error('timeout')),150000);
app.once('browser-window-created',(_e,w)=>{
  w.show=()=>{};
  w.webContents.setBackgroundThrottling(false);
  w.webContents.once('did-finish-load',()=>run(w).then(()=>finish(),finish));
});
async function run(w){
  const wc=w.webContents,js=expr=>wc.executeJavaScript(expr,true);
  wc.debugger.attach('1.3');
  const screen=async()=>require('electron').nativeImage.createFromBuffer(Buffer.from((await wc.debugger.sendCommand('Page.captureScreenshot',{format:'png',fromSurface:true})).data,'base64'));
  const {openWorkspace}=require(path.join(host,'electron/navigation-helpers.cjs'))(w);
  const wait=async expr=>{
    for(let n=0;n<150;n++){if(await js('Boolean('+expr+')'))return; await delay(50)}
    throw Error(expr+' '+await js('document.body.innerText.slice(-320)'));
  };
  const ipc=(api,key,value)=>js('window.'+api+'('+JSON.stringify(key)+','+JSON.stringify(value??{})+')');
  const req=(key,value)=>ipc('devkitPlugins.request',key,value);
  await wait('document.querySelector(".smart-open textarea")');
  const root=path.join(fixtures,'before');
  for(const p of JSON.parse(fs.readFileSync(path.join(root,'official-plugins.json'))).plugins.filter(p=>p.kind==='theme')){
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[path.join(root,p.filename)]});
    assert.equal(await req('import',await req('preview-import')),p.id);
  }
  const themes=(await req('snapshot')).extensions.filter(t=>t.tokensVersion);
  assert.equal(themes.length,11);
  const active=[{id:'default'},...themes];
  const rgb=hex=>'rgb('+hex.slice(1).match(/../g).map(s=>parseInt(s,16)).join(', ')+')';
  async function matrix(view){
    for(const theme of active)for(const mode of ['light','dark','system']){
      const actual=mode==='system'?await js('matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light"'):mode;
      await js('Object.assign(document.documentElement.dataset,'+JSON.stringify({theme:actual,themeStyle:theme.id})+');void 0');
      await delay(120);
      const values=await js(`(()=>{
        const el=document.querySelector('${view==='terminal'?'.xterm-rows':'.monitor-chart polyline'}');
        const root=el.closest("svg")||el;root.scrollIntoView({block:"center",behavior:"instant"});const r=root.getBoundingClientRect(),s=getComputedStyle(el);
        return {width:r.width,height:r.height,top:r.top,left:r.left,visible:root.checkVisibility()&&r.width>0&&r.height>0&&r.right>0&&r.left<innerWidth&&r.top<innerHeight&&r.bottom>0,
          fg:s.color,bg:getComputedStyle(document.querySelector('.xterm-scrollable-element')||el).backgroundColor,
          stroke:s.stroke,points:el.points?.length,live:el.textContent.includes('theme session ready')};
      })()`);
      events.push({view,theme:theme.id,mode,actual,...values});
      assert.ok(values.visible,JSON.stringify(values));
      const t=theme[actual];
      if(view==='terminal'){
        assert.ok(values.live);
        if(t){assert.equal(values.fg,rgb(t['terminal-text']));assert.equal(values.bg,rgb(t['terminal-bg']));
          if(theme.id==='nord'&&mode==='dark'){
          await delay(570);
          const image=await screen();
          const scale=image.getSize().width/(await js('innerWidth'));
          const bitmap=image.crop({x:Math.round(scale*(values.left+values.width/2)),y:Math.round(scale*(values.top+values.height/2)),width:2,height:2}).toBitmap();
          values.center='#'+Buffer.from([bitmap[2],bitmap[1],bitmap[0]]).toString('hex');
          fs.writeFileSync(path.join(output,'terminal.png'),image.resize({width:1100}).toPNG());
          assert.equal(values.center,t['terminal-bg']);}}
      }else{
        assert.ok(values.points>=2);
        if(t)assert.equal(values.stroke,rgb(t.accent));
      }
      if(view==='chart'&&theme.id==='nord'&&mode==='dark'){await delay(570);fs.writeFileSync(path.join(output,view+'.png'),(await screen()).resize({width:1100}).toPNG());}
      console.log(view,theme.id,mode);
    }
  }
  const target=require('node:http').createServer((_,res)=>res.end('ok'));
  target.listen(0,'127.0.0.1');await once(target,'listening');
  const monitor=async(key,value)=>{const r=await ipc('devkitMonitor.request',key,value);assert.ok(!r.error,r.error);return r.data};
  const info=await monitor('upsert',{revision:(await monitor('get')).revision,monitor:{name:'Theme probe',type:'http',url:'http://127.0.0.1:'+target.address().port,enabled:true,interval:10,timeout:1,failures:2,status:200}});
  const id=info.monitors[0].id;
  for(let i=0;i<3;i++){await delay(100);await monitor('check',{id});}
  await openWorkspace('监控中心');
  await wait('document.querySelector(".monitor-chart polyline")');
  await matrix('chart');
  const {Server}=require(path.join(host,'node_modules/ssh2'));
  const password=randomUUID(),{privateKey}=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs1',format:'pem'}});
  const ssh=new Server({hostKeys:[privateKey]},client=>{
    terminal.connections++;
    client.once('close',()=>terminal.connections--);
    client.on('error',()=>{});
    client.on('authentication',a=>a.method==='password'&&a.username==='theme'&&a.password===password?a.accept():a.reject(['password']));
    client.on('session',accept=>{
      const s=accept();
      s.on('pty',accept=>accept());
      s.on('window-change',accept=>accept?.());
      s.on('shell',accept=>accept().write('theme session ready\r\n'));
    });
  }).listen(0,'127.0.0.1');
  await once(ssh,'listening');
  const result=await ipc('devkitDesktop.lanHosts','save',{name:'Theme SSH',mode:'ssh',address:'127.0.0.1',port:ssh.address().port,user:'theme',platform:'linux',auth:'password',password});
  assert.ok(!result.error,result.error);
  await openWorkspace('远程主机与终端');
  await wait('document.querySelector(".lan-connection-select")');
  await js('document.querySelector(".lan-connection-select").dispatchEvent(new MouseEvent("dblclick",{bubbles:true}))');
  await wait('document.querySelector(".confirm-dialog[open] .confirm-discard")');
  await js('document.querySelector(".confirm-dialog[open] .confirm-discard").click()');
  await wait('document.querySelector(".xterm-rows")?.textContent.includes("theme session ready")');
  await matrix('terminal');
  assert.ok(terminal.reads>0&&terminal.connections>0);
  await js('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="断开连接").click()');
  await wait('!document.querySelector(".xterm-rows")');
  for(let n=0;n<150&&(terminal.pending||terminal.connections||!terminal.closed);n++)await delay(50);
  const reads=terminal.reads;
  await delay(250); // More than three idle polling intervals.
  assert.deepEqual(terminal,{reads,closed:1,pending:0,rejected:0,connections:0});
  await Promise.all([new Promise(done=>ssh.close(done)),new Promise(done=>target.close(done))]);
  console.log('terminal disconnected',terminal);
}
require(path.join(asar,'main.cjs'));

