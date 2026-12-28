const {hostRequire} = require('./harness.cjs');
const assert = require('node:assert/strict');
module.exports = async ({win, url, web, wait, capture, delay}) => {
  await win.loadURL(url);
  assert.equal(await web('document.characterSet'), 'UTF-8');
  await wait("document.querySelector('[data-search-capsule]')");
  await hostRequire('./task-chain-smoke.cjs')(win, capture);
  win.setContentSize(1340,844);
  await web(`window.q=s=>document.querySelector(s); window.qa=s=>[...document.querySelectorAll(s)];
    window.btn=t=>qa('button').find(e=>e.textContent.trim()===t && e.checkVisibility());
    window.setText=(e,v)=>{ Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));};
    window.key=(e,k,extra={})=>e.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...extra})); void 0`);
  await web(`window.layoutResources=window.devkitOps={request:async (section)=>section==='dev-docs'?new Promise(resolve=>window.rejectSource=()=>resolve({error:'测试来源不可读'})) : ({data:Array.from({length:100},(_,i)=>({id:'doc-'+i,detail:'',label:['样本100',i<71?'样本71':'',i<70?'样本70':'',i===0?'唯一记录':''].join(' ')+' '+i,folder:'',project:''}))})};void 0`);
  await web("q('[data-search-capsule]').click()");
  for (const [query,count] of [['没有该记录',0],['唯一记录',1],['样本70',70],['样本71',71],['样本100',100]]) {
    await web("setText(q('.command-search input'),"+JSON.stringify(query)+")");
    await wait("q('.command-scopes button:last-child').textContent.includes('("+count+")')");
    for (const scope of [1,2,0]) {
      await web("qa('.command-scopes button')["+scope+"].click()");
      await wait("qa('.command-result').length==="+(scope===1?0:Math.min(count,70)));
    }
    if (count) {
      await web("key(q('.command-search input'),'Enter',{isComposing:true})");
      assert.ok(await web("q('.command-dialog').open"));
      for(let i=1;i<count;i++) await web("key(q('.command-search input'),'ArrowDown')");
      await wait("q('.command-result[aria-selected=true]')?.id==='command-"+(count-1)+"'");
      assert.equal(await web("qa('.command-result').length"),count);
    }
  }
  assert.ok(await web("q('.command-section-label').innerText.includes('正在读取资源')"));
  await web("rejectSource()");
  await wait("q('.command-section-label').innerText.includes('部分来源读取失败')");
  assert.equal(await web("q('.command-result[aria-selected=true]').id"), 'command-99');
  await capture('search-100');
  await web("q('.command-search button').click()");
  await web(`window.keyCount=2; window.longValue=false;
    window.devkitOps={request:async(_,action,p)=>{if(action==='get')return {data:{connections:[{id:'fixture',name:'本地样例',engine:'redis',host:'localhost',port:6379,db:0,readOnly:true}],savedQueries:[]}};
    if(action==='schema')return {data:{keys:Array.from({length:keyCount},(_,i)=>({key:'sample:'+i,type:'string',ttl:60}))}};
    if(action==='redis-get')return {data:{key:p.key,type:'string',ttl:60,value:longValue?{items:Array.from({length:40},(_,i)=>i)}:'示例值 '+p.key}};
    throw Error(action);}};location.hash='#db-workbench'`);
  for(const width of [1340,390]) {
    win.setContentSize(width,800);
    await wait("q('.ops-list-item')");
    await web("q('.ops-list-item').click()");
    await wait("q('.db-location')");
    assert.equal(await web("q('.db-location').textContent"), 'localhost:6379 / 0');
    for(const count of [2,150]) {
      await wait("btn('扫描 Key')");
      await web("keyCount="+count+";btn('扫描 Key').click()");
      await wait("qa('.redis-value-toggle').length==="+count);
      for(const i of [0,count-1]) for(const long of [false,true]) {
        await web("window.trigger=qa('.redis-value-toggle')["+i+"]; longValue="+long+";trigger.scrollIntoView({block:'center'});trigger.focus();trigger.click()");
        if(long){
          await wait("q('dialog[open] [aria-label=关闭值详情]')===document.activeElement");
          assert.ok((await web("q('dialog[open]').innerText")).includes('sample:'+i));
          await web("q('dialog[open]').dispatchEvent(new Event('cancel',{cancelable:true}))");
        } else {
          await wait("q('.redis-inline-value')?.textContent==='示例值 sample:"+i+"'");
          await wait("(()=>{const e=q('.redis-inline-value'),r=e?.getBoundingClientRect();return r && e.contains(document.elementFromPoint(r.left+2,r.top+r.height/2))})()");
          if(count===150 && i===0) await capture('redis-'+width);
          await web("trigger.click()");
        }
        // Focus must still be on the key after the next paint, including a
        // pending directory transition or a modal unmount.
        await web('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
        const focus = await web(`(() => {
          const el = document.activeElement;
          return { same: trigger === el, attached: trigger.isConnected,
            active: el?.className, label: el?.getAttribute('aria-label') };
        })()`);
        assert.ok(focus.same, JSON.stringify({width,count,i,long,...focus}));
      }
    }
  }
  await web(`const previousRead=window.devkitOps.request;window.devkitOps.request=async(m,a,p)=>{
    if(a==='redis-get' && p.key==='sample:0') return new Promise(resolve=>window.finishOldRead=()=>resolve({data:{key:p.key,type:'string',ttl:60,value:'迟到的值'}}));
    if(a==='redis-get') return {error:'测试读取失败'};
    return previousRead(m,a,p);};
    qa('.redis-value-toggle')[0].click();qa('.redis-value-toggle')[149].click()`);
  await wait("q('.ops-table [role=alert]')?.textContent==='测试读取失败'");
  await web("finishOldRead()");
  assert.ok(await web("!q('.redis-inline-value') && q('.ops-table [role=alert]').closest('tr').previousElementSibling.innerText.includes('sample:149')"));
  await web(`window.boardCount=2;window.createdBoard=null;window.boards=()=>createdBoard ? [createdBoard] : Array.from({length:boardCount},(_,i)=>({id:'b'+i,name:(i===79?'订单结算与财务复核'.repeat(8):'')+'画板样本 '+i,revision:i===79?2:1,created:1700000000000,count:0,width:1280,height:800,marks:[]}));
    window.devkitCollab={request:async(m,a,v)=>{
      if(a==='list' && v?.view==='updates') return {data:{updates:boards().filter(b=>b.revision>1).map(b=>({id:b.id,revision:b.revision,updatedAt:1700000001000}))}};
      if(a==='create') { createdBoard={...v,id:'keyboard-board',revision:1,count:0,marks:[]}; boardCount=1; return {data:createdBoard}; }
      return {data:a==='list'?{version:String(boardCount),items:boards()}:boards().find(b=>b.id===v?.id)};
    }};location.hash='#whiteboard'`);
  await wait("qa('[data-board-id]').length === 2 && !q('.board-library-bar')");
  async function checkBoardSearch() {
    const gap = await web(`(() => {
      const input=q('.board-index input[aria-label="查找白板"]');
      const icon=input.parentElement.querySelector('svg');
      if (!input.checkVisibility() || !icon.checkVisibility()) return null;
      const style=getComputedStyle(input);
      const start=input.getBoundingClientRect().left+parseFloat(style.borderLeftWidth)+parseFloat(style.paddingLeft);
      return start-icon.getBoundingClientRect().right;
    })()`);
    assert.ok(gap >= 8, '画板搜索文本与图标间距不足 8 px，实测 ' + gap);
  }
  await checkBoardSearch();
  await web("q('[data-board-id=b0]').click()");
  await wait("q('.board-name h2')?.textContent==='画板样本 0'");
  for(const n of [2,80]) {
    await web("boardCount="+n);
    for(const width of [1340,390]) {
      win.setContentSize(width,800);
      await wait("q('.board-library-bar button')?.textContent.includes('"+n+"')");
      for(const i of [0,n-1]){
        await web("q('.board-library-bar button').click()");
        await wait("qa('[data-board-id]').length==="+n);
        await web("{const b=q('[data-board-id=b"+i+"]');b.scrollIntoView({block:'nearest'});b.focus();b.click()}");
        await wait("q('.board-name h2')?.textContent===boards()["+i+"].name && document.activeElement===q('.board-name h2')");
        await web("q('.board-library-bar button').click()");
        await wait("document.activeElement.dataset.boardId==='b"+i+"'");
        await wait(`(() => {
          const row=document.activeElement, bounds=row.getBoundingClientRect(), box=row.parentElement.getBoundingClientRect();
          return row.scrollWidth<=row.clientWidth+1 && [...row.querySelectorAll('strong,small')].length===2 &&
            [...row.children].every(child=>{
              const r=child.getBoundingClientRect();
              return r.height>0 && r.bottom<=Math.min(box.bottom,bounds.bottom)+1 && r.top>=Math.max(box.top,bounds.top)-1;
            });
        })()`);
        if(n===80 && i===79) {
          await wait("document.activeElement.querySelector('time')?.textContent.startsWith('更新于')");
          assert.ok(await web(`(() => {
            const row=document.activeElement, title=row.querySelector('strong'), end=title.lastElementChild;
            return title.textContent===boards()[79].name && title.title===title.textContent &&
              end?.textContent.endsWith('79') && end.scrollWidth<=end.clientWidth+1 &&
              end.getBoundingClientRect().right<=row.getBoundingClientRect().right;
          })()`));
          await capture('board-library-'+width);
          await checkBoardSearch();
        }
        await web("document.activeElement.click()");
        await wait("document.activeElement===q('.board-name h2')");
      }
    }
  }
  await web("boardCount=79");
  await wait("!q('.board-name h2') && document.activeElement.dataset.boardId==='b78'");
  await web("document.activeElement.click()");
  await wait("document.activeElement===q('.board-name h2') && q('.board-name h2').textContent==='画板样本 78'");
  await web("q('.board-library-bar button').click()");
  await wait("document.activeElement.dataset.boardId==='b78'");
  await web("setText(q('.board-index input'),'样本 78');q('[data-board-id=b78]').click()");
  await wait("document.activeElement===q('.board-name h2')");
  await web("q('.board-library-bar button').click()");
  await wait("q('.board-index input')?.value==='样本 78' && document.activeElement.dataset.boardId==='b78'");
  await web("document.activeElement.click()");
  console.log('通过搜索 0/1/70/71/100 项、组合键、Redis 2/150 键与画板 2/80 项首末焦点检查。');
  await web("boardCount=0");
  await wait("q('.board-drop-start') && !q('.board-library-bar')");
  for(const width of [1340,390]) {
    win.setContentSize(width,844);
    await delay(150);
    await capture('whiteboard-empty-'+width);
  }
  win.setContentSize(320,460);
  const press = async keyCode => {
    win.webContents.sendInputEvent({type:'keyDown',keyCode});
    win.webContents.sendInputEvent({type:'keyUp',keyCode});
    await delay(80);
  };
  await web("q('.board-drop-start').focus()");
  await press('Tab');
  await wait("document.activeElement.matches('input[aria-label=新画板名称]')");
  await win.webContents.insertText('键盘建板');
  await press('Tab');
  await wait("document.activeElement.matches('.board-blank-options summary')");
  await press('Space'); await press('Tab'); await press('Tab');
  await wait("document.activeElement.matches('.board-blank-options button')");
  await press('Space');
  await wait("q('.board-name h2')?.textContent==='键盘建板' && document.activeElement===q('.board-name h2')");
  await web("location.hash=''");
  const nav = hostRequire('./navigation-helpers.cjs')(win);
  win.setContentSize(1340,844);
  const catalog = await nav.catalog();
  for(const id of ['http-raw','snowflake','sql','css-flex','qr-code','color-contrast','encoding-repair']){
    const tool=catalog.find(t=>t.id===id);
    assert.ok(tool,id);
    win.setContentSize(1340,844);win.webContents.setZoomFactor(1);
    await nav.openTool(tool.name);
    for(const [width,zoom] of [[1340,1],[1000,1],[800,1],[390,1],[1340,2]]) {
      win.setContentSize(width,844);win.webContents.setZoomFactor(zoom);
      // Wait for the resize observer and the resulting React commit. Some
      // tools use the top bar as their only visible title.
      await wait("Math.abs(window.innerWidth-"+Math.round(width/zoom)+")<=1");
      await web("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))");
      if (id==='http-raw' && width/zoom<760) {
        await wait("q('.task-pane:not([hidden]) .message-pair')?.dataset.split==='false'");
      }
      const metrics=await web(`(()=>{
        const pane=q('.task-pane:not([hidden])'), h=pane.querySelector('h1');
        const title=h.classList.contains('sr-only') ? q('.breadcrumb strong') : h;
        const range=document.createRange();
        range.selectNodeContents(title);
        const tops=new Set([...range.getClientRects()].filter(r=>r.width>0).map(r=>Math.round(r.top)));
        return {overflow:pane.scrollWidth-pane.clientWidth, lines:tops.size, title:title.textContent};
      })()`);
      assert.equal(metrics.title,tool.name);
      assert.ok(metrics.lines>0,id+' 缺少可见标题');
      assert.ok(metrics.overflow<=1, id+' 横向溢出 '+width+' '+zoom+' '+metrics.overflow);
      if(width===390 && ['http-raw','snowflake'].includes(id)) {
        await capture(id+'-390');
        console.log(id, '390px 标题行数',metrics.lines);
        assert.ok(metrics.lines<=2, id+' 标题行数 '+metrics.lines);
      }
    }
  }
  console.log('通过 390/800/1000/1340 和 200% 缩放检查。',process.platform,process.arch);
  win.webContents.setZoomFactor(1);
  win.setContentSize(390,844);
  await web("(async()=>{window.fixture=(await import('/electron/layout-fixture.jsx')).mountFixture({provider:'whiteboard',component:'ScreenshotBoard',page:'knowledge'})})()");
  for(const count of [0,1,12]) {
    await web("fixture.overview("+count+")");
    const group="document.querySelector('body>main .home-bento-primary')";
    await wait(group+"?.innerText.includes('常用工具')");
    await wait("qa('body>main .resume-tasks button').length==="+Math.min(count,3));
    const status="q('body>main .extension-status > button')";
    await web(status+".click()");
    await wait("q('body>main [data-layout-status=test-count] small')?.textContent==="+JSON.stringify(count?'已打开标签 '+count:'尚未打开标签'));
    await web(status+".click()");
    if(count===12) {
      const labels = await web("qa('body>main .resume-tasks button').map(b=>b.innerText)");
      assert.ok(labels[0].includes('12') && labels[0].includes('已取消'));
      assert.ok(labels[1].includes('需重新运行') && labels[2].includes('失败'));
      assert.ok(await web("q('body>main .running-status').innerText.includes('运行中 · 2')"));
    } else assert.equal(await web("q('body>main .running-status')"), null);
    await capture('overview-'+count);
  }
  const cdp=win.webContents.debugger;
  cdp.attach('1.3');
  await cdp.sendCommand('DOM.enable');
  await cdp.sendCommand('CSS.enable');
  const {root} = await cdp.sendCommand('DOM.getDocument');
  const {nodeId} = await cdp.sendCommand('DOM.querySelector',{nodeId:root.nodeId,selector:'body>main .intake-heading h2'});
  const {fonts} = await cdp.sendCommand('CSS.getPlatformFontsForNode',{nodeId});
  assert.ok(fonts.some(f=>f.glyphCount>0),'中文标题应有实际字体');
  console.log('中文标题的实际字体',fonts.map(f=>f.familyName+' '+f.glyphCount).join(', '));
  await cdp.sendCommand('Emulation.setTouchEmulationEnabled',{enabled:true});
  await cdp.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'},{name:'prefers-reduced-motion',value:'reduce'}]});
  assert.ok(await web("document.querySelector('body>main .resume-tasks').innerText.includes('需重新运行')"));
  await web("window.devkitOps=window.layoutResources;fixture.search()");
  const search="document.querySelector('body>main dialog[open]')";
  await wait(search);
  await web("setText("+search+".querySelector('input'),'样本100')");
  await wait(search+".querySelector('.command-section-label').innerText.includes('70 / 100')");
  await web(search+".querySelector('.command-more').click()");
  await wait(search+".querySelectorAll('[role=option]').length===100");
  const hit=await web(search+".querySelector('.command-result').getBoundingClientRect().height");
  assert.ok(hit>=44, '粗指针结果行高度 '+hit);
  await web("createdBoard=null;boardCount=0;fixture.board(false)");
  await wait("document.querySelector('body>main .board-waiting')");
  assert.equal(await web("document.querySelectorAll('body>main .board-create').length"),0);
  await web("fixture.board(true)");
  await wait("document.querySelector('body>main .board-drop-start')");
  assert.equal(await web("document.querySelectorAll('body>main .board-index').length"),0);
  await cdp.sendCommand('Emulation.setEmulatedMedia',{features:[]});
  await capture('board-empty-390');
  for(const width of [320,390]){
    win.setContentSize(width,460);
    await delay(100);
    const summary="document.querySelector('body>main .board-blank-options summary')";
    await web(summary+".focus()");
    win.webContents.sendInputEvent({type:'keyDown',keyCode:'Space'});
    win.webContents.sendInputEvent({type:'keyUp',keyCode:'Space'});
    await wait("document.querySelector('body>main .board-blank-options').open");
    await web(summary+".click()");
  }
  await web("fixture.remove()");
  cdp.detach();
  console.log('通过总览 0/1/12、只读与可写空库、共享搜索、粗指针及短视口键盘操作检查。');
};
