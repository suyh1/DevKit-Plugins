const { hostRequire, hostImport } = require('./harness.cjs');
const { BrowserWindow, dialog } = require('electron');
const { execFileSync } = require('node:child_process');
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createServer } = require('node:net');

module.exports = async (window, output, installation) => {
  const root = path.join(installation, '项目 集合');
  const from = 'build.agent@old.example.com:team/',
    to = 'build.agent@new.example.com:team/';
  const git = (repo, ...args) =>
    execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', windowsHide: true }).trim();
  const repos = [];
  const newRemote = 'new-team/primary';
  for (let i = 0; i < 32; i++) {
    const name = 'app-' + String(i).padStart(2, '0') + (i === 31 ? '-long'.repeat(10) : '');
    const repo = path.join(root, name);
    await mkdir(repo, { recursive: true });
    git(repo, 'init', '-q');
    const remote = i % 2 ? '研发/main' : 'team.mirror';
    git(repo, 'remote', 'add', remote, from + 'subgroup/' + name + '.git');
    repos.push({
      remote,
      current: () => git(repo, 'remote'),
      url: (name) => git(repo, 'remote', 'get-url', name),
    });
  }
  const wc = window.webContents,
    picker = dialog.showOpenDialog;
  const run = (target, code) => target.executeJavaScript(code, true);
  async function wait(target, expr) {
    for (let i = 0; i < 600; i++) {
      if (await run(target, 'Boolean(' + expr + ')')) return;
      await new Promise((resolve) => setTimeout(resolve, 75));
    }
    throw Error(expr + '\n' + (await run(target, 'document.body.innerText.slice(-1400)')));
  }
  const button = (name) =>
    '[...document.querySelectorAll(".grb button")].find(b=>b.checkVisibility() && b.textContent.trim()===' +
    JSON.stringify(name) +
    ')';
  async function click(target, name) {
    const b = button(name);
    await wait(target, b + '?.matches(":enabled")');
    await run(target, b + '.click()');
  }
  async function fill(target, selector, value) {
    await wait(target, 'document.querySelector(' + JSON.stringify(selector) + ')?.matches(":enabled")');
    await run(
      target,
      '{const input=document.querySelector(' +
        JSON.stringify(selector) +
        '); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,' +
        JSON.stringify(value) +
        '); input.dispatchEvent(new Event("input",{bubbles:true}));}',
    );
  }
  async function layout(target, filename) {
    await run(target, 'new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
    const overflow = await run(
      target,
      '[document.documentElement,...document.querySelectorAll(".grb,.grb article,.grb .grb-line,.grb button")].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.className)',
    );
    assert.deepEqual(overflow, []);
    await writeFile(path.join(output, filename + '.png'), (await target.capturePage()).toPNG());
  }
  async function checkFooter(target) {
    await run(target, 'new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))');
    const bounds = await run(
      target,
      `(() => {
      const results = document.querySelector('.grb-results');
      const viewport = results.closest('.workspace, .portal-content').getBoundingClientRect();
      const rows = results.querySelector('.grb-rows');
      rows.scrollTop = rows.scrollHeight;
      const bar = results.querySelector('.grb-footer').getBoundingClientRect();
      return { top: bar.top, bottom: bar.bottom, visibleBottom: Math.min(innerHeight,viewport.bottom),
        listBottom: rows.getBoundingClientRect().bottom, page: results.querySelector('.grb-pages').textContent };
    })()`,
    );
    assert.ok(
      bounds.listBottom <= bounds.top + 1 && bounds.bottom <= bounds.visibleBottom + 1,
      '分页栏必须可见且不能覆盖列表 ' + JSON.stringify(bounds),
    );
  }
  async function preview(target, readOnly = false) {
    await wait(target, 'document.querySelector(".grb-mapping select:enabled")');
    await run(
      target,
      `(() => {
      const mode = document.querySelector('.grb-mapping select');
      mode.value = 'host';
      mode.dispatchEvent(new Event('change', { bubbles: true }));
    })()`,
    );
    if (readOnly) await click(target, '扫描项目');
    await wait(target, 'document.querySelector(".grb-pair input")?.value==="old.example.com"');
    await click(target,'调整扫描范围');
    await wait(target,'document.querySelector(".grb-names input")?.checkVisibility()');
    await fill(target, '.grb-names input[aria-label="新远端名称"]', newRemote);
    await layout(target, readOnly ? 'batch-auto-portal' : 'batch-auto-host');
    const field = '.grb-pair label:last-child input';
    await run(target, 'document.querySelector(' + JSON.stringify(field) + ').focus()');
    await fill(target, field, 'new.example.com');
    await run(target, 'new Promise(r=>requestAnimationFrame(()=>r(true)))');
    assert.ok(await run(target, 'document.activeElement.matches(' + JSON.stringify(field) + ')'));
    await click(target, '生成预览');
    await wait(target, 'document.querySelector(".grb-footer")?.textContent.includes("32 / 32")');
    assert.equal(
      await run(target, '!!document.querySelector(".grb-select, .grb article input[type=checkbox]")'),
      !readOnly,
    );
    assert.ok(
      await run(target, 'document.querySelector(".grb-remote").textContent.includes("→ new-team/primary")'),
    );
    await checkFooter(target);
    await run(target, 'document.querySelector(".grb-skip").focus()');
    await run(target, 'document.activeElement.click()');
    assert.ok(await run(target, 'document.activeElement.matches(".grb-footer button:enabled")'));
    await click(target, '下一页');
    await wait(target, 'document.querySelectorAll(".grb article").length===2');
    await checkFooter(target);
    await click(target, '上一页');
    await wait(target, 'document.querySelectorAll(".grb article").length===30');
    await checkFooter(target);
    await click(target, '下一页');
    await wait(target, 'document.querySelectorAll(".grb article").length===2');
  }
  const approve = async (name) => {
    await click(wc, name);
    await wait(wc, 'document.querySelector("dialog.confirm-dialog[open] .confirm-discard")');
    assert.equal(
      await run(wc, 'document.querySelectorAll("dialog.confirm-dialog[open] strong").length >= 3'),
      true,
    );
    assert.ok(
      await run(
        wc,
        'document.querySelector("dialog.confirm-dialog[open]").textContent.includes("new-team/primary")',
      ),
    );
    await run(wc, 'document.querySelector("dialog.confirm-dialog .confirm-discard").click()');
    await wait(wc, 'document.querySelector(".grb")?.textContent.includes("成功 2 · 失败 0")');
  };
  let browser;
  const throttled = wc.getBackgroundThrottling();
  wc.setBackgroundThrottling(false);
  try {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [root] });
    await hostRequire('./navigation-helpers.cjs')(window).openWorkspace('Git 远端仓库统一修改');
    await click(wc, '选择目录');
    await wait(wc, 'document.querySelector(".grb fieldset:enabled .grb-path")');
    assert.equal(await run(wc, 'document.querySelector(".grb-path").open'), false);
    assert.equal(await run(wc, 'getComputedStyle(document.querySelector(".grb select")).display'), 'flex');
    await layout(wc, 'batch-settings');
    assert.equal(await run(wc, 'document.querySelector(".grb-pair input").value'), from + 'subgroup/');
    await wait(wc, 'document.querySelectorAll(".grb article").length===30');
    await preview(wc);
    await layout(wc, 'batch-desktop');
    await click(wc, '批量选择');
    await click(wc, '清空选择');
    await click(wc, '批量选择');
    await click(wc, '全选本页');
    await approve('核对 2 个远端');
    const changed = repos.filter((repo) => repo.current() === newRemote);
    assert.equal(changed.length, 2);
    assert.ok(changed.every((repo) => repo.url(newRemote).startsWith(to)));
    await click(wc, '预览撤销');
    await approve('核对撤销 2 个远端');
    assert.ok(
      repos.every((repo) => repo.current() === repo.remote && repo.url(repo.remote).startsWith(from)),
    );
    const { emptySharingServices, sharingDeclarations } = await hostImport('../shared/sharing.mjs');
    const services = emptySharingServices(
      sharingDeclarations(await run(wc, 'window.devkitPlugins.request("snapshot").then(s=>s.registry)')),
    );
    assert.deepEqual(services['git-remote-batch'], { enabled: false, modify: false, undo: false });
    services['git-remote-batch'].enabled = true;
    await run(
      wc,
      'window.devkitOps.request("git-remote-batch","targets",{targets:[' + JSON.stringify(to) + ']})',
    );
    const socket = createServer();
    await new Promise((resolve) => socket.listen(0, '127.0.0.1', resolve));
    const port = socket.address().port;
    await new Promise((resolve) => socket.close(resolve));
    const options = { host: '127.0.0.1', port, password: 'smoke-temporary', services };
    const started = await run(wc, 'window.devkitProjects.request("start",' + JSON.stringify(options) + ')');
    assert.equal(started.error, undefined);
    browser = new BrowserWindow({
      show: false,
      width: 360,
      height: 640,
      webPreferences: { sandbox: true, offscreen: true, partition: 'batch-web', backgroundThrottling: false },
    });
    await browser.loadURL('http://127.0.0.1:' + port + '/#git-remote-batch');
    const web = browser.webContents;
    await fill(web, '.portal-login input[type=password]', options.password);
    await wait(web, 'document.querySelector(".portal-login button[type=submit]:enabled")');
    await run(web, 'document.querySelector(".portal-login button[type=submit]").click()');
    await preview(web, true);
    await click(web, '更多');
    await click(web, '允许的目标地址');
    await wait(web, 'document.querySelector(".grb-targets")?.textContent.includes("new.example.com")');
    assert.equal(await run(web, '!!document.querySelector(".grb-targets textarea, .grb-targets button")'),false);
    await click(web,'返回');
    assert.ok(!(await run(web, '!!(' + button('选择目录') + ' || ' + button('核对 32 个远端') + ')')));
    await layout(web, 'batch-portal');
    console.log(
      '已验证 SSH 用户名保留、原主机自动识别、32 个项目分页、仅本页同时改名改址、撤销、窄屏共享网页预览与权限。',
    );
  } finally {
    wc.setBackgroundThrottling(throttled);
    browser?.destroy();
    dialog.showOpenDialog = picker;
    await run(wc, 'window.devkitProjects.request("stop")');
  }
};
