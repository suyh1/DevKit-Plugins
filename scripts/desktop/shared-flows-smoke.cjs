const { hostRequire, hostImport } = require('./harness.cjs');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createServer } = require('node:net');
const { writeFile } = require('node:fs/promises');
const path = require('node:path');
const { BrowserWindow } = require('electron');

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const createControls = {
  projects:'添加项目', knowledge:'新建文档', 'dev-docs':'新建文档', 'project-todos':'新建清单',
  http:'新建API项目', mock:'创建第一个接口', relay:'新建规则', nginx:'添加实例', jar:'添加服务', monitor:'添加监控',
  'lan-hosts':'添加主机', 'db-workbench':'新增连接', containers:'登记 Compose', 'cron-jobs':'新建定时任务',
  'env-vault':'新建配置集', runbooks:'新建手册模板', 'audit-release':'新建发布单', 'net-diag':'新建方案',
};

const workspaceChecks = {
  nginx: { region: 'Nginx 配置工作区', title: 'Nginx 配置', empty: '尚未添加 Nginx 实例' },
  'lan-hosts': { region: '远程主机与终端', title: '远程主机与终端' },
  'net-diag': { title: '网络配置' },
  relay: { title: '跨网路由与隧道' },
};

async function checkWorkspaceTree(win, id, width, title = workspaceChecks[id]?.title) {
  if (!title) return;
  const region = workspaceChecks[id]?.region;
  const inspector = win.webContents.debugger;
  // The viewport helper keeps its own session on window managers that cap the window size.
  const attached = inspector.isAttached();
  if (!attached) inspector.attach('1.3');
  try {
    await inspector.sendCommand('Accessibility.enable');
    const { nodes } = await inspector.sendCommand('Accessibility.getFullAXTree');
    const named = (role, name) => nodes.filter(node =>
      !node.ignored && node.role?.value === role && node.name?.value === name);
    if (region) assert.equal(named('region', region).length, 1, id + ' accessible region at ' + width);
    const headings = named('heading', title);
    assert.equal(headings.length, 1, id + ' unique title at ' + width);
    assert.equal(headings[0].properties.find(item => item.name === 'level')?.value?.value, 1, id + ' heading level');
    console.log('共享工作区', id, width, 'px', '一级标题', title);
  } finally {
    if (!attached) inspector.detach();
  }
}

// The API library is loaded even when the default quick request tab is active.
// Open its actual tab before checking the interrupted read and its retry action.
async function openApiProjects(win, scope) {
  const tabs = JSON.stringify(scope + ' .http-product-tabs [role="tab"]');
  const tab = `[...document.querySelectorAll(${tabs})].find(t => t.checkVisibility() && t.textContent.trim() === '接口项目')`;
  await wait(win, tab);
  await win.webContents.executeJavaScript(tab + '.click()', true);
  await wait(win, tab + '.getAttribute("aria-selected") === "true"');
  await wait(win, 'document.querySelector(' + JSON.stringify(scope + ' .api-workspace') + ')?.checkVisibility()');
}

async function until(predicate, timeout = 3500) {
  const end = Date.now() + timeout;
  do {
    if (await predicate()) return true;
    await sleep(40);
  } while (Date.now() < end);
  return false;
}

async function wait(win, condition) {
  for (let i = 0; i < 160; i++) {
    if (await win.webContents.executeJavaScript('Boolean(' + condition + ')')) return;
    await sleep(50);
  }
  throw Error('等待失败 ' + condition);
}

async function localPort() {
  const socket = createServer();
  await new Promise((resolve, reject) => socket.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

module.exports = async function sharedFlows(desktop, output) {
  const phase = process.env.DEVKIT_SHARED_PHASE || 'all';
  assert.ok(['all', 'web', 'desktop'].includes(phase), 'Unknown shared workflow phase');
  const desktopOnly = !!process.env.DEVKIT_DESKTOP_RECOVERY_ONLY;
  const recordsOnly = !!process.env.DEVKIT_RECORDS_ONLY;
  const report = desktopOnly ? 'desktop-recovery' : recordsOnly ? 'shared-records'
    : phase === 'all' ? 'shared-flows' : 'shared-' + phase;
  const { emptySharingServices, sharingDeclarations } = await hostImport('../shared/sharing.mjs');
  const publishedGrants = sharingDeclarations(await desktop.webContents.executeJavaScript('window.devkitPlugins.request("snapshot").then(s => s.registry)'));
  const services = emptySharingServices(publishedGrants), viewer = emptySharingServices(publishedGrants);
  for (const [id, grant] of Object.entries(services)) {
    for (const flag of Object.keys(grant)) grant[flag] = true;
    viewer[id].enabled = true;
  }
  const visitors = [
    { name: 'reader', password: randomUUID(), services: viewer },
    { name: 'editor', password: randomUUID(), services },
  ];
  const restricted = [0,1].map(parity => {
    const grants = emptySharingServices(publishedGrants);
    Object.keys(grants).forEach((id,index) => { grants[id].enabled = index % 2 === parity; });
    return {name:'limited-' + parity, password:randomUUID(), services:grants};
  });
  const operator = {name:'operator', password:randomUUID(), services:structuredClone(viewer)};
  operator.services['db-workbench'].query = true;
  operator.services['cron-jobs'].control = true;
  operator.services.runbooks.run = true;
  const port = await localPort();
  const url = 'http://127.0.0.1:' + port;
  const host = (action, options) => desktop.webContents.executeJavaScript(
    'window.devkitProjects.request(' + JSON.stringify(action) + ',' + JSON.stringify(options || {}) + ')'
  );
  const start = await host('start', { host:'127.0.0.1', port, password:randomUUID(), allowDefault:false, services, visitors:[...visitors,operator,...restricted] });
  assert.equal(start.error, undefined);
  const results = [];
  const recoverDesktop = () => require('./shared-desktop-recovery.cjs')(desktop, Object.keys(services), results, wait, openApiProjects, checkWorkspaceTree);
  const checkRecords = () => require('./shared-records-smoke.cjs')(desktop, url, [...visitors,operator], results, wait);
  try {
    if (desktopOnly || recordsOnly || phase === 'desktop') {
      if (!recordsOnly || desktopOnly) await recoverDesktop();
      if (!desktopOnly) await checkRecords();
      return;
    }
    for (const visitor of visitors) {
      const win = new BrowserWindow({show:false, useContentSize:true, width:1340, height:844,
        webPreferences:{partition:'shared-audit-' + randomUUID(), offscreen:true, backgroundThrottling:false, sandbox:true}});
      const js = code => win.webContents.executeJavaScript(code, true);
      // Each case owns a fresh page. Discard the unsaved test form at the next navigation.
      win.webContents.on('will-prevent-unload', event => event.preventDefault());
      const web = win.webContents.session.webRequest;
      let block = '', interrupted = new Set(), completed = new Set();
      web.onBeforeRequest({urls:[url + '/api/*']}, (request, done) => {
        const route = new URL(request.url).pathname;
        const cancel = !!block && route.startsWith('/api/' + block + '/');
        if (cancel) interrupted.add(route);
        done({cancel});
      });
      web.onCompleted({urls:[url + '/api/*']}, request => {
        if (request.statusCode === 200) completed.add(new URL(request.url).pathname);
      });
      try {
        await win.loadURL(url);
        const session = await js(`fetch('/api/sharing/login', {method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify(${JSON.stringify({visitor:visitor.name,password:visitor.password})})}).then(r=>r.json())`);
        assert.deepEqual(session.services, visitor.services);
        for (const width of [1340,390]) {
          await hostRequire('./shared-viewport.cjs')(win,width);
          await win.loadURL(url + '?navigation=' + width);
          {
            const trigger = 'document.querySelector(\'[aria-label="打开共享导航"]\')';
            await wait(win,trigger + '?.checkVisibility()');
            await js(trigger + '.click()');
          }
          const nav = '.portal-drawer[open]';
          const icons = '[...document.querySelectorAll(' + JSON.stringify(nav + ' .portal-pinned-btn .shared-pinned-icon') + ')]';
          await wait(win,icons + '.some(icon=>icon.checkVisibility())');
          assert.equal(await js(`document.querySelector('${nav} .portal-pinned-list button:not(.portal-pinned-btn)')`), null);
          assert.ok(await js(icons + '.every(icon=>Math.abs(icon.clientWidth-icon.clientHeight)<=1)'), 'pinned icon width ' + width);
          await js('document.querySelector(\'.portal-drawer[open] [aria-label="关闭共享导航"]\').click()');
          for (const id of Object.keys(services)) {
            const scope = '.portal-content[data-page="' + id + '"] .portal-page:not([hidden])';
            const entry = url + '?case=' + visitor.name + '-' + width + '-' + id + '#' + (id === 'relay' ? 'relay/services' : id);
            block = id; interrupted = new Set(); completed = new Set();
            await win.loadURL(entry);
            assert.ok(await until(() => interrupted.size > 0, 8000), 'no real data request: ' + id);
            if (id === 'http') await openApiProjects(win, scope);
            const message = '与共享主机的连接已中断';
            const reported = await until(() => js('document.body.innerText.includes(' + JSON.stringify(message) + ')'), 1600);
            block = '';
            const retryButton = await js(`(() => {
              const pane = document.querySelector(${JSON.stringify(scope)});
              const button = [...(pane?.querySelectorAll('button') || [])].find(b => b.checkVisibility() && !b.disabled &&
                /刷新|重试|重新读取|重新加载/.test(b.textContent + ' ' + b.getAttribute('aria-label') + ' ' + b.title));
              if (button) { button.click(); return true; }
              return false;
            })()`);
            const recovered = () => [...interrupted].some(route => completed.has(route));
            let recovery = retryButton ? '刷新或重试' : '自动重连';
            if (!await until(recovered, 3200)) {
              recovery = '重新打开';
              await win.loadURL(entry);
              if (id === 'http') await openApiProjects(win, scope);
            }
            assert.ok(await until(recovered, 8000), 'data did not recover: ' + id + ' ' + [...interrupted].join(', '));
            const check = workspaceChecks[id];
            const heading = id === 'nginx' ? '.ng-instance-heading h1' : 'h1';
            await wait(win, 'document.querySelector(' + JSON.stringify(scope + ' ' + heading) + ')?.checkVisibility()');
            await wait(win, '![...document.querySelectorAll(' + JSON.stringify(scope + ' .loading-skeleton') + ')].some(e=>e.checkVisibility())');
            assert.equal(await js('[...document.querySelectorAll(' + JSON.stringify(scope + ' h1') + ')].filter(h=>h.checkVisibility()).length'),
              1, 'expected a single title: ' + visitor.name + '/' + id + '/' + width);
            const info = await js(`(() => {
              const pane = document.querySelector(${JSON.stringify(scope)});
              return {title:pane.querySelector(${JSON.stringify(heading)}).textContent.trim(), fits:document.documentElement.scrollWidth<=innerWidth+1,
                buttons:[...pane.querySelectorAll('button')].filter(b=>b.checkVisibility()&&!b.disabled)
                  .map(b=>b.innerText.trim()||b.getAttribute('aria-label')||b.title).filter(Boolean),
                empty:pane.innerText.split(String.fromCharCode(10)).filter(t=>/暂无|尚未|还没有|第一个/.test(t)).slice(0,8)};
            })()`);
            assert.ok(info.fits, visitor.name + '/' + id + '/' + width);
            assert.ok(info.title, 'missing title: ' + id);
            if (check?.region) {
              const empty = check.empty || (visitor.name === 'reader' ? '暂无可用连接' : '添加第一台主机');
              await wait(win, `[...document.querySelectorAll(${JSON.stringify(scope + ' section[aria-label="' + check.region + '"] h2')})]
                .some(h => h.checkVisibility() && h.textContent.trim() === ${JSON.stringify(empty)})`);
            }
            if (check) {
              assert.equal(info.title, check.title);
              await checkWorkspaceTree(win, id, width, info.title);
            }
            if (id === 'project-archive') {
              if (visitor.name === 'reader') {
                assert.equal(info.title, '代码项目打包');
                await checkWorkspaceTree(win, id, width, info.title);
                assert.ok(info.empty.includes('暂无可查看的执行结果'));
                assert.equal(await js('document.querySelector(' + JSON.stringify(scope + ' .ar-toolbar') + ')'), null);
              } else {
                assert.ok(info.buttons.includes('新建规则'));
              }
            }
            const control = createControls[id];
            if (control) {
              const find = `[...document.querySelectorAll(${JSON.stringify(scope + ' button')})].find(b => b.checkVisibility() && !b.disabled && [b.innerText.trim(), b.textContent.trim(), b.getAttribute('aria-label'),b.title].includes(${JSON.stringify(control)}))`;
              if (visitor.name === 'reader') assert.ok(!await js('Boolean(' + find + ')'), 'read-only action: ' + id);
              else {
                await wait(win,find);
                await js(find + '.click()');
                await wait(win, `document.querySelector('dialog[open]') || document.querySelector(${JSON.stringify(scope + ' input:not([readonly]), ' + scope + ' textarea:not([readonly])')})`);
              }
            }
            assert.ok(reported, visitor.name + '/' + id + ' did not explain the interrupted read');
            results.push({role:visitor.name, id, width, reported, recovery, routes:[...interrupted], ...info});
          }
          console.log('共享网页', visitor.name, width, 'px', Object.keys(services).length, '个栏目');
        }
      } finally { win.destroy(); }
    }
    for (const visitor of restricted) {
      const login = await fetch(url + '/api/sharing/login', {method:'POST',headers:{Origin:url,'Content-Type':'application/json'},
        body:JSON.stringify({visitor:visitor.name,password:visitor.password})});
      assert.equal(login.status,200);
      const cookie = login.headers.get('set-cookie').split(';')[0];
      for (const [id, grant] of Object.entries(visitor.services)) {
        if (grant.enabled) continue;
        const route = results.find(row => row.id === id).routes[0];
        const response = await fetch(url + route, {method:id === 'projects' ? 'GET' : 'POST',
          headers:{Origin:url,Cookie:cookie,'Content-Type':'application/json'},body:id === 'projects' ? undefined : '{}'});
        assert.ok([403,404].includes(response.status), 'disabled route ' + route + ': ' + response.status);
        results.push({role:'未共享',id,route,status:response.status});
      }
    }
    if (phase === 'all') {
      await recoverDesktop();
      await checkRecords();
    }
  } finally {
    await writeFile(path.join(output,report + '.json'),JSON.stringify(results,null,2));
    await host('stop');
  }
};
