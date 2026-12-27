const { testPackage } = require('./harness.cjs');
const assert = require('node:assert/strict');

// Render the real signed plugin against a fresh loopback host. No scheduled
// commands are created. Exercise a legacy host on the first login, then
// the inline registry on reauthentication, plus one transient HTTP 503.
module.exports = async function portalPluginSmoke({ window, fixture, js, wait, login, button, fill }) {
  await fixture.plugins.importFile(await testPackage('cron-jobs'));
  const viewer = 'plugin-reader', password = 'portal-viewer-fixture';
  const options = {
    ...fixture.options,
    services: {
      projects: { enabled: false }, nginx: { enabled: false }, http: { enabled: false },
      'cron-jobs': { enabled: true, edit: true },
    },
    visitors: [{ name: viewer, password, services: {
      projects: { enabled: false }, nginx: { enabled: false }, http: { enabled: false },
      'cron-jobs': { enabled: true, edit: false },
    } }],
  };
  await fixture.host.start(options);
  await window.loadURL(fixture.url + '?audit=plugin-poll#cron-jobs');
  await wait('!!document.querySelector(".portal-login button[type=submit]:enabled")');
  await js(`(() => {
    const original = window.fetch;
    const probe = window.pluginPoll = { calls: 0, failures: 0, expired: 0, failNext: false, logins: 0, inline: 0 };
    window.fetch = async (...args) => {
      if (args[0] === '/api/sharing/login') {
        if (++probe.logins === 1) {
          // Older hosts ignore this opt-in and require the standalone GET.
          const headers = new Headers(args[1].headers);
          headers.delete('X-DevKit-Plugin-Snapshot');
          return original(args[0], {...args[1],headers});
        }
        const response = await original(...args);
        if ((await response.clone().json()).pluginSnapshot) probe.inline++;
        return response;
      }
      if (args[0] !== '/api/official-plugins') return original(...args);
      const n = ++probe.calls;
      if (probe.failNext) {
        probe.failNext = false;
        probe.failures++;
        return new Response(null, { status: 503 });
      }
      const response = await original(...args);
      if (n === 1) await new Promise(resolve => setTimeout(resolve, 3500));
      if (response.status === 401) probe.expired++;
      return response;
    };
  })()`);
  await login();
  const panel = '#panel-cron-jobs:not([hidden])', input = panel + ' dialog[open] input[name=name]';
  await wait('document.body.innerText.includes("正在读取可访问的共享栏目")');
  assert.equal(await js('location.hash'), '#cron-jobs');
  assert.equal(await js('document.body.innerText.includes("当前访客无可访问栏目")'), false);
  await wait(`!!document.querySelector("${panel} .ops-header-actions")`);
  assert.equal(await js('window.pluginPoll.calls'), 1, 'a slow request was replaced before completing');
  await button('新建定时任务', panel + ' button');
  await fill(input, 'draft-42');
  assert.equal(await js(`window.dispatchEvent(new CustomEvent('devkit-plugin-before-remove', {
    cancelable:true, detail:{ id:'cron-jobs' }
  }))`), false, 'a legacy editor must veto an unconfirmed replacement');
  await js('window.pluginPoll.failNext = true');
  await wait('window.pluginPoll.failures === 1 && !!document.querySelector(".portal-notice[role=alert]")');
  const draft = `document.querySelector("${input}")?.value === "draft-42" && location.hash === "#cron-jobs"`;
  assert.equal(await js(draft), true);
  await wait('!document.querySelector(".portal-notice[role=alert]")');
  assert.equal(await js(draft), true);
  const expire = async n => {
    await fixture.host.start(options);
    await wait(`window.pluginPoll.expired === ${n} && !!document.querySelector("dialog[open] [aria-label=关闭重新登录提示]")`);
    assert.equal(await js('document.querySelector(".workspace-portal").inert && !document.querySelector(".workspace-portal").getClientRects().length'), true);
  };
  await expire(1);
  await fill('dialog[open] input[type=password]', options.password);
  await button('登录', 'dialog[open] button');
  await wait(draft);
  await wait(`document.activeElement === document.querySelector("${input}")`);
  await expire(2);
  await button('访客账号', 'dialog[open] .portal-login-form button');
  await fill('dialog[open] input[autocomplete=username]', viewer);
  await fill('dialog[open] input[type=password]', password);
  await button('登录', 'dialog[open] button');
  await wait(`!document.querySelector(".workspace-portal").inert && !!document.querySelector("${panel} .ops-header-actions")`);
  assert.equal(await js('[...document.querySelectorAll("input")].some(field => field.value === "draft-42")'), false);
  assert.equal(await js(`document.querySelector("${panel}").innerText.includes("新建定时任务")`), false);
  assert.equal(await js('window.pluginPoll.inline'), 2, 'reauthentication must include the current guest projection');
  const pin = '.portal-drawer .portal-nav-pin';
  await button('', '.portal-menu-button');
  await button('',pin);
  await wait(`document.querySelector("${pin}")?.getAttribute("aria-pressed") === "true"`);
  const saved = await js("JSON.parse(localStorage.getItem('devkit:portal-pinned'))");
  assert.ok(saved.some(key => key.endsWith('/workspaces/cron-jobs')), 'persist the stable entry key');
  await window.loadURL(fixture.url + '?audit=plugin-pin#cron-jobs');
  await wait(`document.querySelector("${pin}")?.getAttribute("aria-pressed") === "true"`);
  await js("localStorage.removeItem('devkit:portal-pinned')");
  await fixture.plugins.change('cron-jobs', 'disable');
  await wait('!document.querySelector("#panel-cron-jobs") && document.body.innerText.includes("当前访客无可访问栏目")');
  await fixture.host.start(fixture.options);
  console.log('Portal plugin poll passed: slow deep link, transient 503, 401, focus, visitor isolation, disable.');
};
