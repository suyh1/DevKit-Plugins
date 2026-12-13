// Desktop message windows have a separate preload and read only validated theme snapshots.
const { app, BrowserWindow } = require('electron');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

module.exports = async function prompts({ js, snapshot, request, output, events }) {
  const themes = (await snapshot()).extensions.filter(e=>e.tokensVersion);
  assert.equal(themes.length,11);
  const server = createServer((_,res)=>{
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.end('<input><script>onbeforeunload=e=>{if(document.querySelector("input").value){e.preventDefault();e.returnValue=""}}</script>');
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port;
  async function until(fn,label) {
    for(let i=0;i<200;i++) {
      const result=await fn();
      if(result)return result;
      await delay(45);
    }
    throw Error('Timed out: '+label);
  }
  const hide=(_,window)=>{window.show=()=>{};window.webContents.setBackgroundThrottling(false)};
  app.on('browser-window-created',hide);
  let remote;
  try {
    await js('window.devkitDesktop.openLanHost('+JSON.stringify(url)+',"nginx")');
    const windows=()=>BrowserWindow.getAllWindows().filter(w=>!w.isDestroyed());
    remote=await until(()=>windows().find(w=>w.webContents.getURL().startsWith(url)),'remote');
    const page=code=>remote.webContents.executeJavaScript(code,true);
    await until(()=>page('!!document.querySelector("input")'),'editor');
    await page('document.querySelector("input").focus();document.querySelector("input").value="draft"');
    async function verify(theme,mode,fallback=false,pair) {
      const expected=fallback?'default':theme.id;
      const prefs=JSON.stringify(pair?{theme:mode,themePair:pair}:{theme:mode,themeStyle:theme.id});
      await js('localStorage.setItem("devkit:preferences",'+JSON.stringify(prefs)+')');
      remote.webContents.reload();
      const popup=await until(()=>windows().find(w=>w.getParentWindow()===remote&&w.webContents.getURL().endsWith('/desktop-message.html')),'message');
      const run=code=>popup.webContents.executeJavaScript(code,true);
      await until(()=>run('!!document.querySelector(".confirm-dialog[open] footer")'),'dialog');
      const info=await run(`(()=>{
        const root=document.documentElement, dialog=document.querySelector('.confirm-dialog[open]');
        const buttons=Array.from(dialog.querySelectorAll('footer button'));
        return {style:root.dataset.themeStyle,mode:root.dataset.theme,
          system:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light',
          bg:getComputedStyle(root).getPropertyValue('--bg').trim(),
          isolated:typeof window.devkitDesktop==='undefined'&&typeof window.devkitPlugins==='undefined',
          actions:buttons.length===2&&buttons.every(b=>{const r=b.getBoundingClientRect();
            return r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&r.top>=0
              &&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})};
      })()`);
      assert.equal(info.style,expected);
      assert.equal(info.mode,mode==='system'?info.system:mode);
      if(expected!=='default')assert.equal(info.bg,theme[info.mode].bg);
      assert.ok(info.isolated&&info.actions,JSON.stringify(info));
      if(mode!=='system'){
        await delay(140);
        await fs.writeFile(path.join(output,(pair?'pair-':'')+expected+'-'+mode+'.png'),(await popup.webContents.capturePage()).toPNG());
      }
      await run('Array.from(document.querySelectorAll("footer button")).find(e=>e.textContent.trim()==="继续编辑").click()').catch(e=>{if(!popup.isDestroyed())throw e});
      await until(()=>popup.isDestroyed(),'continue editing');
      assert.equal(await page('document.querySelector("input").value'),'draft');
      events.push({prompt:theme.id,requested:mode,fallback,pair,...info,draft:true});
      console.log(theme.id,mode,info.style,info.bg);
    }
    for(const theme of [{id:'default'},...themes])for(const mode of ['light','dark','system'])await verify(theme,mode);
    const pair={light:themes[0].key,dark:themes[1].key};
    await verify(themes[0],'light',false,pair);
    await verify(themes[1],'dark',false,pair);
    await request('disable',themes[0].provider);
    await verify(themes[0],'light',true,pair);
    await verify(themes[1],'dark',false,pair);
    await verify(themes[0],'system',true);
  } finally {
    app.off('browser-window-created',hide);
    if(remote&&!remote.isDestroyed())remote.destroy();
    server.close();
  }
};
