const fixtureItems = require('./fixture-items.cjs');
// frozen-desktop.cjs --layout-bundle, using its isolated Electron profile.
const assert = require('node:assert/strict');
const { once } = require('node:events');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { dialog } = require('electron');

module.exports = async function review({ w, js, wait, request, snapshot, fixtures, events, capture, checkpoint }) {
  const wc = w.webContents;
  const q = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
  const click = async selector => {
    await wait(q(selector), selector);
    await js(q(selector) + '.click()');
  };
  const key = async (key, code) => {
    for (const type of ['keyDown','keyUp']) await wc.debugger.sendCommand('Input.dispatchKeyEvent',
      {type,key,code:code === 32 ? 'Space' : key,windowsVirtualKeyCode:code,nativeVirtualKeyCode:code});
  };
  const viewport = async width => {
    await wc.debugger.sendCommand('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:false});
    await wait('innerWidth===' + width, 'viewport');
    await delay(450);
  };
  function item(directory, id) {
    return fixtureItems(require(path.join(fixtures, directory, 'plugin-catalog-v3.json'))).find(p => !id || p.id === id);
  }
  async function install(directory, id) {
    const pkg = item(directory, id);
    dialog.showOpenDialog = async () => ({canceled:false,filePaths:[path.join(fixtures,directory,pkg.filename)]});
    const preview = await request('preview-import');
    assert.equal(await request('import',{...preview,confirmSchedule:true}),pkg.id);
    assert.equal((await snapshot()).revisions[pkg.id],pkg.sha256);
    events.push({install:pkg.id,version:pkg.version,sha256:pkg.sha256});
  }
  const settings = '.sidebar button[title="设置"]';
  const state = () => js('localStorage.getItem("devkit:layout:1")');
  const editor = q('.task-pane:not([hidden]) textarea');
  const theme = 'document.documentElement.dataset.themeStyle';
  const nav = q('.app') + '.dataset.navigation';
  const trial = q('.layout-trial');
  const apply = '.layout-trial .run-button';
  const bundle = item('layout-bundle');
  const input = id => 'input[data-extension="' + bundle.id + '/' + id + '"]';
  const confirm = async (accept = true) => {
    await click('.confirm-dialog[open] ' + (accept ? '.confirm-discard' : '.confirm-cancel'));
    await wait('!' + q('.confirm-dialog[open]'), 'confirmation closed');
  };
  const propose = async (accept = true) => {
    await js(q('.layout-bundle > button') + '.focus()');
    await key(' ',32);
    await wait(q('.confirm-dialog[open]') + '?.textContent.includes("最近使用的工具")', 'read permission');
    const text = await js(q('.confirm-dialog[open]') + '.innerText');
    assert.ok(text.includes('顶部导航') && text.includes(item('before', 'ui-side-navigation').name) && !text.includes('左侧主框架'));
    await confirm(accept);
    if (accept) await wait(trial + ' && ' + nav + '==="top" && document.activeElement.matches(".layout-trial .secondary-button")', 'trial application and keyboard focus');
  };
  const fault = async () => {
    await js('window.testFault=document.createElement("style");window.testFault.textContent=".app[data-navigation=top] > .sidebar { display:none!important }";document.head.append(window.testFault)');
    await wait(q('.layout-recovery') + '?.textContent.includes("顶部导航")', 'local fallback');
    await js('window.testFault.remove();delete window.testFault');
  };
  const geometry = async label => {
    await delay(350);
    const result = await js(`(()=>{
      const bounds = s=>document.querySelector(s).getBoundingClientRect();
      const nav=bounds('.sidebar'), main=bounds('.app > main'), bar=bounds('.extension-status > button');
      const drawerClosed = document.querySelector('.sidebar').inert;
      const overlaps = !drawerClosed && nav.left < main.right && nav.right > main.left && nav.bottom > main.top && nav.top < main.bottom;
      return {width:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,overlaps,drawerClosed,
        navWidth:nav.width,navHeight:nav.height,menuWidth:bar.width,menuBottom:bar.bottom,
        settingsOverflow:document.querySelector('.layout-bundle').scrollWidth-document.querySelector('.layout-bundle').clientWidth,
        visible:document.querySelector('.extension-status > button').contains(document.elementFromPoint(bar.x+bar.width/2,bar.y+bar.height/2))};
    })()`);
    events.push({geometry:label,...result});
    assert.ok(result.overflow <= 1 && result.settingsOverflow <= 1 && result.visible && result.menuBottom <= 845, JSON.stringify(result));
    assert.ok(!result.overlaps);
    if (result.width > 760) assert.ok(!result.drawerClosed && result.navWidth > result.navHeight);
    else assert.equal(result.drawerClosed,true);
  };
  const openDraft = async () => {
    await click('.overview-library-entry');
    await wait('!' + q('.home-catalog') + '?.inert', 'library');
    await click('button[aria-label="新建离线二维码生成任务"]');
    await wait(editor,'editor');
    await js(editor + '.focus()');
    await wc.insertText(Array.from({length:220}, (_, i) => 'Draft ' + i).join('\n'));
    await delay(300);
    await js(editor + '.scrollTop=180');
  };
  const draft = async () => js(`({rows:${editor}.value.split("\\n").length,scroll:${editor}.scrollTop,focused:document.activeElement===${editor}})`);
  const baseline = ['theme-nord','theme-glass','ui-side-navigation','ui-right-frame','ui-tab-counter','ui-favorites-widget'];
  async function applyAndRecover() {
    for (const id of baseline) await install('before',id);
    await install('layout-bundle');
    await openDraft();
    const initial = await draft();
    assert.deepEqual(initial,{rows:220,scroll:180,focused:true});
    await click(settings);
    await click('.setting-theme-library summary');
    await click('input[name=theme-style][value=nord]');
    await click('.theme-picker .primary-button');
    await wait(theme + '==="nord"', 'theme selected');
    if (await js(q('.setting-theme-library') + '.open')) await click('.setting-theme-library summary');
    for (const id of ['ui-side-navigation','ui-right-frame','ui-tab-counter','ui-favorites-widget']) {
      const option = 'input[data-extension^="' + id + '/"]';
      await click(option);
      await confirm();
      await wait(q(option) + '.checked', id);
    }
    const before = await state();
    await assert.rejects(install('layout-invalid'), /layout|布局/i);
    assert.equal((await snapshot()).revisions[bundle.id],bundle.sha256);
    assert.equal(await state(),before);
    await click('.layout-bundle summary');
    await wait(q('.layout-proposals') + '?.textContent.includes("右侧")', 'prior frame');
    const toggle = id => click('input[data-proposal="' + id + '"]');
    await toggle('left');
    assert.equal(await js(q('input[data-proposal="recent"]') + '.checked'),false);
    await toggle('recent');
    await js(q('.layout-bundle') + '.scrollIntoView({block:"center"})');
    await capture('proposal');
    await propose(false);
    assert.equal(await state(),before);
    assert.equal(await js(nav),'compact');
    await propose();
    assert.equal(await state(),before);
    assert.equal(await js(q('.app') + '.dataset.frame'),'right');
    await key('Escape',27);
    await wait('!' + trial + ' && ' + nav + '==="compact"', 'Escape');
    await wait('document.activeElement.matches(".layout-bundle > button")', 'return to selection');
    assert.equal(await state(),before);
    await propose();
    await fault();
    await wait('!' + trial + ' && ' + nav + '==="compact"', 'broken preview cancelled');
    await click('.layout-recovery button');
    assert.equal(await state(),before);
    await propose();
    await js('window.writeLayout=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){if(k==="devkit:layout:1")throw Error("test");return window.writeLayout.call(this,k,v)};void 0');
    try {
      await click(apply);
      await wait(q('.extension-options [role=alert]') + '?.textContent.includes("无法保存")', 'failed save');
      assert.equal(await state(),before);
    } finally { await js('Storage.prototype.setItem=window.writeLayout;delete window.writeLayout'); }
    await propose();
    await click(apply);
    await click('.layout-undo button');
    assert.equal(await state(),before);
    events.push({invalidMountRejected:true,permissionDenied:true,escape:true,trialKeyboard:true,brokenPreview:true,saveFailure:true,undo:true});
    await propose();
    await click(apply);
    const selected = await state();
    assert.equal(JSON.parse(selected)['shell.layout'][0],JSON.parse(before)['shell.layout'][0]);
    assert.equal(JSON.parse(selected)['overview.widgets'].length,2);
    assert.equal(JSON.parse(selected)['shell.status'].length,2);
    await geometry('top');
    await js(q('.category-trigger') + '.focus()');
    await key('ArrowRight',39);
    await wait('document.activeElement===document.querySelectorAll(".category-trigger")[1]', 'horizontal keyboard');
    await click('.task-tab [role=tab]');
    await wait(editor,'draft');
    await js(editor + '.focus({preventScroll:true})');
    await delay(380);
    assert.deepEqual(await draft(),initial);
    await fault();
    await wait('!' + nav + ' && ' + theme + '==="nord"', 'base navigation only');
    assert.equal(await state(),selected);
    assert.deepEqual(await draft(),initial);
    assert.equal(await js('!!' + q('.app[data-frame=right][data-overview=columns][data-card=plain] .extension-status')),true);
    await delay(550);
    await capture('local-recovery');
    await click('.layout-recovery button');
    await wait(nav + '==="top" && !' + q('.layout-recovery'), 'retry');
    assert.deepEqual(await draft(),initial);
    await fault();
    await click('.layout-recovery button:last-of-type');
    const remaining = {...JSON.parse(selected),'shell.navigation':[]};
    assert.deepEqual(JSON.parse(await state()),remaining);
    assert.deepEqual(await draft(),initial);
    events.push({fault:'navigation',retry:true,onlyFaultDisabled:true,...await draft()});
    const loaded = once(wc,'did-finish-load');
    wc.reload();
    await confirm();
    await loaded;
    return remaining;
  }
  wc.debugger.attach('1.3');
  try {
    await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
    await viewport(1360);
    const remaining = checkpoint ? checkpoint.remaining : await applyAndRecover();
    const revisions = Object.fromEntries([...baseline.map(id => item('before',id)),bundle].map(p => [p.id,p.sha256]));
    if (checkpoint) assert.deepEqual(checkpoint.revisions,revisions);
    assert.deepEqual((await snapshot()).revisions,revisions);
    await wait(q('.app[data-frame=right][data-overview=columns][data-card=plain] .extension-status'), 'restored healthy layout');
    await wait('!' + nav + ' && ' + theme + '==="nord" && document.querySelectorAll("[data-layout-widget]").length===2', 'base navigation, theme and both widgets');
    assert.deepEqual(remaining['shell.navigation'],[]);
    assert.equal(remaining['shell.status'].length,2);
    assert.deepEqual(JSON.parse(await state()),remaining);
    assert.equal(await js(theme),'nord');
    assert.equal(await js('!!' + q('.appearance-recovery')),false);
    if (checkpoint) {
      await capture('layout-restart');
      events.push({restarted:true,pid:process.pid,previousPid:checkpoint.pid,remaining,revisions,theme:'nord',widgets:2});
    } else {
      events.push({rendererReload:true,onlyFaultDisabled:true,theme:'nord',widgets:2});
      if (process.argv.includes('--pause-layout-bundle')) {
        await capture('layout-before-restart');
        wc.session.flushStorageData();
        events.push({scenario:'layout-bundle',restartPending:true,pid:process.pid,remaining,revisions});
        return;
      }
    }
    await click(settings);
    await click(input('floating'));
    await confirm();
    await wait(nav + '==="floating"', 'floating');
    await click('.layout-bundle summary');
    await js(q('.layout-bundle') + '.scrollIntoView({block:"center"})');
    await viewport(820);
    await geometry('tablet');
    await viewport(1360);
    await geometry('floating');
    await capture('floating');
    await viewport(390);
    await geometry('drawer');
    await js(q('.extension-status > button') + '.focus()');
    await key(' ',32);
    await wait('document.activeElement.matches("[data-layout-status]")', 'status focus');
    await key('End',35);
    await wait('document.activeElement.textContent.includes("正在执行的任务")', 'last status');
    await key('Escape',27);
    await click('button[aria-label="展开导航"]');
    await wait(q('.sidebar[role=dialog]') + '?.contains(document.activeElement)', 'drawer focus');
    await capture('drawer');
    await key('Escape',27);
    await wait(q('.app.drawer-closed'), 'close drawer');
    await js('window.dispatchEvent(new KeyboardEvent("keydown",{key:"F12",ctrlKey:true,shiftKey:true,cancelable:true}))');
    await wait(q('.appearance-recovery') + ' && ' + theme + '==="default" && !' + nav, 'global fallback');
    await click('.appearance-recovery button');
    await wait(nav + '==="floating" && ' + theme + '==="nord"', 'global retry');
    events.push({restart:true,arrowNavigation:true,narrowMenu:true,emergencyShortcut:true,theme:'nord'});
    await viewport(1360);
    await click('.sidebar .brand');
    const count = 'document.querySelectorAll("[data-layout-widget]").length';
    await wait(count + '===2 && ' + q('.home-launch-content') + '?.offsetWidth', 'home widgets');
    await js('window.testFault=document.createElement("style");window.testFault.textContent=\'.recent-extension[data-layout-widget$="/ui/recent"] {display:none!important}\';document.head.append(window.testFault)');
    await wait(q('.layout-recovery') + '?.textContent.includes("最近访问的工具") && ' + count + '===1', 'local widget recovery');
    await js('window.testFault.remove();delete window.testFault');
    await click('.layout-recovery button');
    await wait(count + '===2', 'widget retry');
    assert.equal(await js(nav),'floating');
    const provider = 'ui-favorites-widget';
    await request('disable',provider);
    await wait(count + '===1', 'deactivation');
    await request('enable',provider);
    await wait(count + '===2', 'reactivation');
    await request('uninstall',provider);
    await wait(count + '===1 && !localStorage.getItem("devkit:layout:1").includes("ui-favorites-widget")', 'consent removed');
    await install('before',provider);
    await click(settings);
    await wait(q('input[data-extension^="ui-favorites-widget/"]'), 'reinstalled');
    assert.equal(await js(q('input[data-extension^="ui-favorites-widget/"]') + '.checked'),false);
    events.push({widgetFailure:true,widgetRetry:true,reactivation:true,reinstallRequiresConsent:true});
  } finally { wc.debugger.detach(); }
};
