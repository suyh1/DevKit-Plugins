const assert = require('node:assert/strict');

module.exports = async function searchSmoke(win, dialog, packages) {
  const web = expression => win.webContents.executeJavaScript(expression, true);
  const wait = async expression => {
    for (let attempt = 0; attempt < 300; attempt++) {
      if (await web("Boolean(" + expression + ")")) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('未达到预期搜索状态 ' + expression + ' ' + await web('document.querySelector(".official-plugin-page:not([hidden])")?.innerText.slice(0,240) || document.querySelector(".smart-open")?.innerText.slice(0,240)'));
  };
  const enter = async (selector, value) => {
    await web(`{
      const input = document.querySelector(${JSON.stringify(selector)});
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    }`);
  };
  const click = async selector => {
    await wait(`document.querySelector(${JSON.stringify(selector)})`);
    await web(`document.querySelector(${JSON.stringify(selector)}).click()`);
  };
  const home = '.home-tab';
  const intake = '.smart-open textarea';
  const result = '.smart-open .smart-suggestion';
  const withoutSemanticSearch = async () => {
    await wait('document.querySelector(".smart-open-status button")?.textContent === "启用识别 · 离线智能搜索"');
    assert.equal(await web('document.querySelector(".smart-suggestion")'),null);
    assert.equal(await web('document.querySelector(".smart-open-status button")?.textContent.includes("重试")'), false);
    assert.equal(await web('document.querySelector(".smart-open-results[aria-label=共享栏目]") !== null'), false);
  };
  const originalSize = win.getSize(), originalMinimum = win.getMinimumSize();
  try {
    win.setMinimumSize(360, 600);
    for (const width of [1360, 390]) {
      win.setContentSize(width, 844);
      const catalog = await web('window.devkitPlugins.request("list")');
      const key = p=>p.logicalId ? p.publisher+'/'+p.logicalId : p.id;
      const logicalCount = new Set(catalog.map(key)).size;
      const query = '想让手机收到电脑里的这份文件';
      await click('.top-search');
      await enter('.command-search input', query);
      await wait('document.querySelector(".command-empty")?.textContent.includes("暂时没有匹配结果")');
      assert.equal(await web('document.querySelector(".command-empty button") !== null'), false);
      await click('.command-search [aria-label="关闭搜索"]');
      await enter(intake, query);
      await withoutSemanticSearch();
      assert.ok(await web('document.querySelector(".manual-intake select")?.options.length > 1'));
      assert.equal(await web('document.querySelector(".manual-intake button").disabled'), true);
      await web('document.querySelector(".topbar button[aria-label=展开导航]")?.click()');
      await wait('!document.querySelector(".sidebar").inert');
      await click('.sidebar [title=官方插件]');
      const manager = '.official-plugin-page:not([hidden])';
      await wait(`document.querySelector('${manager} input[type=search]')`);
      await web(`[...document.querySelectorAll('${manager} button')].find(el=>el.textContent.trim()==='在线安装')?.click()`);
      const search = manager + ' input[type=search]';
      const count = n => wait(`document.querySelector('${manager} [data-plugin-id]')?.getAttribute('aria-setsize') === '${n}'`);
      const turn = async page => {
        await web(`(() => {
          const field = document.querySelector('${manager} select[aria-label="跳转到插件页"]');
          if (field && field.selectedIndex !== ${page}) {
            field.selectedIndex = ${page};
            field.dispatchEvent(new Event('change', { bubbles: true }));
          }
          return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))));
        })()`);
      };
      const collect = async n => {
        await count(n);
        await wait(`document.querySelector('${manager} .official-plugin-list')?.getAttribute('aria-busy') === 'false'`);
        await new Promise(resolve => setTimeout(resolve, 280));
        const pages = await web(`document.querySelector('${manager} select[aria-label="跳转到插件页"]')?.options.length || 1`);
        const items = [];
        for (let i = 0; i < pages; i++) {
          await turn(i);
          const rows = await web(`[...document.querySelectorAll('${manager} [data-plugin-id]')].map(el=>({
            id:el.dataset.pluginId, index:Number(el.getAttribute('aria-posinset')), category:el.dataset.pluginCategory,
          }))`);
          for (const row of rows) {
            assert.equal(row.index, items.length + 1);
            items.push({...row, page:i});
          }
        }
        assert.equal(items.length,n);
        assert.equal(new Set(items.map(row=>row.id)).size,n);
        return items;
      };
      assert.equal(await web('document.querySelector("dialog[open]") !== null'), false);
      const items = await collect(logicalCount);
      const provider = items.find(row => row.id === 'task-search');
      assert.ok(provider);
      await turn(provider.page);
      await wait(`document.querySelector('${manager} [data-plugin-id="task-search"] [data-plugin-action=install]')`);
      assert.ok(await web(`document.querySelector('${manager} .official-plugin-list').clientWidth > document.querySelector('${manager}').clientWidth * .85`));
      assert.deepEqual(new Set(items.map(row=>row.category)), new Set(catalog.map(p=>p.category)));
      await enter(search, 'arm64');
      const matching=catalog.filter(p=>[p.name,p.description,p.id,p.filename].join(' ').toLowerCase().includes('arm64'));
      const hits=new Set(matching.map(key)).size;
      assert.ok(hits>0);
      const shown=await collect(hits);
      assert.deepEqual(new Set(shown.map(row=>key(matching.find(p=>p.id===row.id)))),new Set(matching.map(key)));
      await enter(search, '');
      await count(logicalCount);
      assert.ok(await web(`document.querySelector('${manager} .official-plugin-list').scrollWidth <= document.querySelector('${manager} .official-plugin-list').clientWidth + 1`));
      // Exercise the same virtual desktop bridge with a nearly full catalog, without installing test IDs.
      const { pathToFileURL } = require('node:url');
      const { officialPlugins } = await import(pathToFileURL(require('node:path').join(process.env.DEVKIT_TEST_APP, 'server/official-plugins.mjs')).href);
      const snapshot = officialPlugins.snapshot;
      const template = snapshot().plugins.find(p => p.id === 'mermaid');
      try {
        officialPlugins.snapshot = () => ({ ...snapshot(), plugins: [...snapshot().plugins, ...Array.from({ length: 320 }, (_, i) => ({
          ...template, logicalId:'layout-'+i, id: 'layout-' + i, name: '版面测试工具' + i, filename: 'layout-' + i + '-1.0.0.devkit-plugin',
        }))] });
        win.webContents.send('devkit:plugins-changed');
        await count(logicalCount + 320);
        await enter(search, 'layout-');
        const layouts = await collect(320);
        for (const i of [0,319]) {
          const id = 'layout-' + i;
          await turn(layouts.find(item => item.id === id).page);
          const row = manager + ' [data-plugin-id="' + id + '"]';
          const trigger = row + ' .plugin-card-options > button';
          await click(trigger);
          await wait(`document.querySelector('${row} .action-popover:popover-open button') === document.activeElement`);
          assert.ok(await web(`(() => {
            const button = document.querySelector('${trigger}');
            button.click();
            button.focus(); button.scrollIntoView({block:'nearest', behavior:'instant'});
            const rect = button.getBoundingClientRect(), box = button.closest('.official-plugin-list').getBoundingClientRect();
            return document.activeElement === button && rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1 && rect.right <= box.right + 1;
          })()`));
        }
        await enter(manager + ' input[type=search]', '');
      } finally {
        officialPlugins.snapshot = snapshot;
        win.webContents.send('devkit:plugins-changed');
      }
      await count(logicalCount);
      const path = require('node:path');
      const pick = dialog.showOpenDialog;
      try {
        const filename = await web('window.devkitPlugins.request("list").then(items => items.find(p=>p.id==="task-search").filename)');
        dialog.showOpenDialog = async () => ({ canceled:false, filePaths:[path.join(packages,filename)] });
        await web('window.devkitPlugins.request("preview-import").then(item => window.devkitPlugins.request("import", { ...item, confirmSchedule: true }))');
      } finally { dialog.showOpenDialog = pick; }
      await click(manager + ' header button');
      await verifySuggestions(win,catalog,query);
    }
  } finally {
    await web('document.querySelector(".smart-open-actions .text-button")?.click()');
    win.setMinimumSize(...originalMinimum);
    win.setSize(...originalSize);
  }
  console.log('通过桌面和窄屏的总览、工具库与全局搜索，端口精确筛选、否定和拼写纠正。');
};

async function verifySuggestions(win,catalog,query,{offlineOnly=false}={}){
  const web = expression => win.webContents.executeJavaScript(expression, true);
  const wait = async expression => {
    for (let attempt = 0; attempt < 300; attempt++) {
      if (await web("Boolean(" + expression + ")")) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('未达到预期搜索状态 ' + expression + ' ' + await web('document.querySelector(".official-plugin-page:not([hidden])")?.innerText.slice(0,240) || document.querySelector(".smart-open")?.innerText.slice(0,240)'));
  };
  const enter = async (selector, value) => {
    await web(`{
      const input = document.querySelector(${JSON.stringify(selector)});
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    }`);
  };
  const click = async selector => {
    await wait(`document.querySelector(${JSON.stringify(selector)})`);
    await web(`document.querySelector(${JSON.stringify(selector)}).click()`);
  };
  const home = '.home-tab';
  const intake = '.smart-open textarea';
  const result = '.smart-open .smart-suggestion';
  const withoutSemanticSearch = async (empty=false) => {
    if (empty) {
      assert.ok(!(await web('window.devkitPlugins.request("list")')).some(p=>p.id==="task-search"));
      await wait('document.querySelector(".smart-open-status button")?.textContent === "启用识别"');
    } else {
      await wait('document.querySelector(".smart-open-status button")?.textContent === "启用识别 · 离线智能搜索"');
    }
    assert.equal(await web('document.querySelector(".smart-suggestion")'),null);
    assert.equal(await web('document.querySelector(".smart-open-status button")?.textContent.includes("重试")'), false);
    assert.equal(await web('document.querySelector(".smart-open-results[aria-label=共享栏目]") !== null'), false);
  };
  const filter = '.workspace:not([hidden]) .network-ports .ops-search input';
  const assertPort = async port => {
    await wait(`document.querySelector(${JSON.stringify(filter)})?.value === ${JSON.stringify(port)}`);
    const rows = await web('Array.from(document.querySelectorAll(".workspace:not([hidden]) .network-port-row > strong"), row => row.textContent)');
    assert.ok(rows.every(value => value === port));
    if (!rows.length) await wait(`document.querySelector('.workspace:not([hidden]) .network-ports .ops-empty')?.textContent.includes('${port}')`);
  };

  await wait(`document.querySelector('${result}')?.textContent.includes("快传")`);
  assert.equal(await web(`document.querySelector('${intake}').value`), query);
  await web('window.devkitPlugins.request("disable","task-search")');
  await withoutSemanticSearch();
  await enter(intake, 'JSON 格式化');
  await wait(`document.querySelector('${result} strong')?.textContent === 'JSON 格式化'`);
  const archive = catalog.find(p=>p.contributes?.workspaces?.includes('project-archive'));
  assert.ok(archive);
  for (const text of ['代码项目打包','仅打包项目']) {
    await enter(intake,text);
    await wait(`document.querySelector('${result}')?.textContent.includes('代码项目打包')`);
  }
  await web('window.devkitPlugins.request("disable",'+JSON.stringify(archive.id)+')');
  await withoutSemanticSearch();
  assert.equal(await web(`document.querySelector('${intake}').value`),'仅打包项目');
  await web('window.devkitPlugins.request("enable",'+JSON.stringify(archive.id)+')');
  await wait(`document.querySelector('${result}')?.textContent.includes('代码项目打包')`);
  await web('window.devkitPlugins.request("enable","task-search")');
  await wait('document.querySelector(".smart-open textarea").placeholder.includes("描述")');
  await enter(intake, '9020端口是谁在用');
  await wait(`document.querySelector('${result}')?.textContent.includes('9020')`);
  await web(`document.querySelector('${intake}').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }))`);
  assert.ok(await web(`document.activeElement.matches('${result}')`));
  await click(result);
  await assertPort('9020');
  await click(home);

  await click('.overview-library-entry');
  await enter('.library-search input', '谁占用了 9031 端口？报错码 48');
  await wait('document.querySelector(".library-shared-action")?.textContent.includes("9031")');
  await click('.library-shared-action');
  await assertPort('9031');
  await click(home);

  await click('.top-search');
  await enter('.command-search input', '哪个程序在监听 9017 端口');
  await wait('document.querySelector(".command-result.selected")?.textContent.includes("9017")');
  await web('document.querySelector(".command-search input").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}))');
  await assertPort('9017');
  await click(home);

  await enter(intake, 'JSNO');
  await wait(`document.querySelector('${result} strong')?.textContent === 'JSON 格式化'`);
  await enter(intake, '不要生成二维码，我想读图里的码');
  await wait(`document.querySelector('${result}')?.textContent.includes('识别截图里的二维码')`);
  await enter(intake, 'localhost:9020 连不上');
  await wait(`document.querySelector('${result}')?.textContent.includes('TCP')`);
  await click(result);
  await wait('document.querySelector("dialog[open] input[name=host]")?.value === "localhost"');
  assert.equal(await web('document.querySelector("dialog[open] input[name=port]").value'), '9020');
  await click('button[aria-label="关闭监控编辑"]');
  await wait('!document.querySelector("dialog[open] input[name=host]")');
  await click(home);
  await enter(intake, query);
  await wait(`document.querySelector('${result}')?.textContent.includes('局域网快传')`);
  await web('window.devkitPlugins.request("uninstall","task-search")');
  await withoutSemanticSearch(offlineOnly);
  assert.ok(await web('document.documentElement.scrollWidth <= window.innerWidth'));

}
module.exports.verifySuggestions=verifySuggestions;
