const fixtureItems = require('./fixture-items.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

module.exports = async function offlinePluginsSmoke(win, output, allowDownloads, {app,dialog},catalogFile,folderRoot) {
  const web = source => win.webContents.executeJavaScript(source, true);
  const page = '.official-plugin-page:not([hidden])';
  const row = id => `[data-plugin-id="${id}"]`;
  const action = (id, verb) => `${row(id)} [data-plugin-action="${verb}"]`;
  const source = value => `.official-plugin-toolbar [value="${value}"]`;
  const all = selector => `[...document.querySelectorAll(${JSON.stringify(selector)})].filter(el => el.checkVisibility())`;
  const first = selector => all(selector) + '[0]';
  const field = selector => first(page + ' ' + selector);
  const cards = all(page + ' [data-plugin-id]');
  const count = n => n ? field('[data-plugin-id]') + '?.getAttribute("aria-setsize") === "' + n + '"' : cards + '.length === 0';
  const wait = async expression => {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (await web('Boolean(' + expression + ')')) return;
      await delay(60);
    }
    const status = await web(first(page) + '?.innerText.slice(0, 800)') + ' ' +
      await web(first(page+' '+row('code-format'))+'?.innerText') + ' ' +
      await web('document.body.innerText.slice(-500)');
    throw new Error('离线安装未达到预期状态 ' + expression + ' ' + status);
  };
  async function click(selector) {
    await wait(first(selector) + '?.matches(":not(:disabled)")');
    await web(first(selector) + '.click()');
  }
  const press = selector => click(page + ' ' + selector);
  const switchTo = async view => {
    await press(source(view));
    await wait(field(source(view)) + '?.getAttribute("aria-pressed") === "true"');
  };
  const input = async (selector, text) => {
    await wait(first(selector));
    await web(`{
      const input = ${first(selector)};
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set.call(input, ${JSON.stringify(text)});
      input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input', { bubbles:true }));
    }`);
  };
  const jump = page + ' select[aria-label=跳转到插件页]';
  async function turn(index) {
    const position = first(jump);
    if (!await web('!!' + position)) return;
    await input(jump, String(index));
    await wait(position + '?.selectedIndex === ' + index);
    await web('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
  }
  async function locate(id) {
    if (await web('!!' + field(row(id)))) return;
    const pages = await web(first(jump) + '?.options.length || 1');
    for (let index = 0; index < pages; index++) {
      await turn(index);
      if (await web('!!' + field(row(id)))) return;
    }
    await wait(field(row(id)));
  }
  async function categoriesInOrder() {
    // Source controls and the pager resize the grid. Measure once both have settled.
    await wait(field('.official-plugin-list') + '?.getAttribute("aria-busy") === "false"');
    await delay(360);
    const pages = await web(first(jump) + '?.options.length || 1');
    const ids = [], groups = new Set();
    for (let index = 0; index < pages; index++) {
      await turn(index);
      for (const item of await web(cards + '.map(card=>[card.dataset.pluginId,card.dataset.pluginCategory,Number(card.getAttribute("aria-posinset"))])')) {
        ids.push(item[0]);
        groups.add(item[1]);
        assert.equal(item[2], ids.length);
      }
    }
    assert.equal(new Set(ids).size, groupCount);
    assert.equal(ids.length,groupCount);
    await turn(0);
    return [...groups];
  }
  async function verifyOrder() {
    const select = page + ' select[aria-label=插件排序]';
    async function labels(order) {
      await input(select, order);
      await wait(first(select) + '?.value === ' + JSON.stringify(order));
      const pages = await web(first(jump) + '?.options.length || 1');
      const names = [];
      for (let index = 0; index < pages; index++) {
        await turn(index);
        names.push(...await web(cards + '.map(card => card.querySelector("h3").textContent)'));
      }
      await turn(0);
      assert.equal(names.length, packages.length);
      return names;
    }
    const initial = await labels('catalog');
    const locale = await web('localStorage.getItem("devkit:catalog-language")') === 'en' ? 'en' : 'zh-CN';
    const sorted = [...initial].sort(new Intl.Collator(locale, { numeric: true }).compare);
    assert.deepEqual(await labels('name'), sorted);
    assert.deepEqual(await labels('name-desc'), sorted.reverse());
    assert.deepEqual(await labels('catalog'), initial);
  }
  async function setCategory(value) {
    const trigger = '.plugin-filter-options > button';
    await press(trigger);
    const selector = page + ' select[aria-label=插件分类]';
    await input(selector,value);
    await wait(first(selector) + '?.value === ' + JSON.stringify(value));
    assert.ok(await web(first(selector) + '.options.length > 1 && [...' + first(selector) + '.options].slice(1).every(option => option.dataset.count && option.getAttribute("aria-label")?.endsWith("（" + option.dataset.count + "）"))'));
    await press(trigger);
    await wait('!' + first(selector));
  }
  async function inspect(id,text) {
    await locate(id);
    await press(row(id) + ' .official-plugin-actions .text-button');
    await click('.confirm-dialog[open] .plugin-package-info summary');
    await wait(first('.confirm-dialog[open] .plugin-package-info details[open]') + '?.innerText.includes(' + JSON.stringify(text) + ')');
    await click('.confirm-dialog[open] footer .run-button');
    await wait('!document.querySelector(".confirm-dialog[open]")');
  }
  async function remove(id) {
    await locate(id);
    await press(row(id) + ' .plugin-card-options > button');
    await press(action(id,'uninstall'));
  }
  async function uninstall(id) {
    await remove(id);
    await click('.confirm-dialog[open] .confirm-discard');
    await wait('!document.querySelector(".confirm-dialog[open]") && ' + field(action(id, 'install')));
  }
  const assertFit = async width => {
    assert.ok(await web(`[${first(page)}, ${field('.official-plugin-list')}, document.documentElement]
      .every(el => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth + 1)`), '离线插件列表超宽 ' + width);
  };

  async function shareLibrary(width, folder, categories) {
    const socket = require('node:net').createServer();
    await new Promise((resolve, reject) => socket.on('error', reject).listen(0, '127.0.0.1', resolve));
    const { port } = socket.address();
    await new Promise(resolve => socket.close(resolve));
    const address = 'http://127.0.0.1:' + port;
    await press('[data-share=open]');
    await wait(field('[data-share=host]') + '?.matches(":enabled")');
    await input(page + ' [data-share=host]', '127.0.0.1');
    await input(page + ' [data-share=port]', '65536');
    await press('[data-share=start]');
    await wait(field('[data-share=port]') + '?.getAttribute("aria-invalid") === "true"');
    assert.equal((await web('window.devkitPlugins.request("share-status")')).running, false);
    await input(page + ' [data-share=port]', String(port));
    await wait(field('[data-share=host]') + '?.value === "127.0.0.1"');
    await assertFit(width);
    await press('[data-share=start]');
    await wait(field('[data-share=address]') + '?.textContent === ' + JSON.stringify(address));
    assert.ok(await web(field('[data-offline=clear]') + '?.disabled'));
    assert.equal((await web('window.devkitPlugins.request("share-status")')).count, signed.length);
    await press('[data-share=refresh]');
    await wait(field('[data-share=refresh]') + '?.matches(":enabled")');
    await switchTo('lan');
    await wait(field('[data-lan=address]') + ' && ' + count(0));
    await input(page + ' [data-lan=address]', 'http://example.invalid:80');
    await press('[data-lan=connect]');
    await wait(field('[data-lan=retry]'));
    await input(page + ' [data-lan=address]', '127.0.0.1:' + port);
    await press('[data-lan=connect]');
    await wait(field('[data-lan=connected]') + '?.textContent === ' + JSON.stringify(address) + ' && ' + count(groupCount));
    assert.ok(!await web(first(page) + '.textContent.includes("任意文件名.devkit-plugin")'));
    await delay(280);
    await assertFit(width);
    await fs.writeFile(path.join(output, 'lan-library-' + width + '.png'), (await win.webContents.capturePage()).resize({ width }).toPNG());
    assert.deepEqual(await categoriesInOrder(), [...categories]);
    for (const index of [0, groupCount - 1]) {
      if (index) await turn(await web(first(jump) + '.options.length - 1'));
      assert.ok(await web(`(() => {
        const card = ${cards}.at(${index ? -1 : 0});
        const b = card.querySelector('button[data-plugin-action]');
        b.focus(); b.scrollIntoView({ block:'nearest', behavior:'instant' });
        const r = b.getBoundingClientRect();
        return document.activeElement === b && r.top >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1;
      })()`), '局域网库的首末项操作不可见 ' + width + ' ' + index);
    }
    await locate('code-format');
    await press(action('code-format', 'install'));
    await wait(field(action('code-format', 'disable')));
    await setCategory(packages[0].category);
    await locate('excel');
    await press(row('excel') + ' input[type=checkbox]');
    await locate(packages[1].id);
    await press(row(packages[1].id) + ' input[type=checkbox]');
    await press('[data-lan=batch]');
    for (const p of packages) {
      if (p.id !== 'code-format') {
        await locate(p.id);
        await wait(field(action(p.id, 'disable')));
      }
    }
    await setCategory('');
    await press('[data-lan=disconnect]');
    await wait(field('[data-lan=address]') + ' && ' + count(0));
    await press('[data-lan=connect]');
    await wait(count(groupCount));
    await press('[data-share=stop]');
    await wait('!' + field('[data-share=address]'));
    await press('[data-lan=refresh]');
    await wait(field('[data-lan=retry]') + ' && ' + count(0));
    await press('[data-lan=retry]');
    await wait(field('[data-lan=retry]') + ' && ' + count(0));
    assert.equal((await web('window.devkitPlugins.request("share-status")')).running, false);
    assert.equal(await web('window.devkitPlugins.request("offline-folder")'), folder);
    await switchTo('offline');
    await wait(count(groupCount));
    for (const p of packages) {
      await locate(p.id);
      await wait(field(action(p.id, 'disable')));
      await uninstall(p.id);
    }
  }

  const signed = fixtureItems(JSON.parse(await fs.readFile(catalogFile)));
  const catalog = await web('window.devkitPlugins.request("list")');
  const groupCount=new Set(catalog.map(p=>p.logicalId ? p.publisher+'/'+p.logicalId : p.id)).size;
  const sample=catalog.find(p=>p.id==='excel');
  const companion=catalog.find(p=>p.id==='geography' && p.category===sample.category) ?? catalog.find(p=>p.id==='parquet');
  assert.equal(companion.category,sample.category);
  const packages = ['excel',companion.id,'code-format'].map(id => catalog.find(plugin => plugin.id === id));
  const fixture = p => path.join(folderRoot,p.filename);
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'devkit-offline-ui-'));
  const originalPicker = dialog.showOpenDialog, size = win.getSize(), minimum = win.getMinimumSize();
  const throttle = win.webContents.getBackgroundThrottling();
  try {
    win.webContents.setBackgroundThrottling(false);
    win.setMinimumSize(360, 600);
    for (const width of [1360, 390]) {
      win.setContentSize(width, 844);
      const folder = path.join(temporary, '我的 DevKit 插件安装包与离线备份 ' + width);
      await fs.mkdir(folder);
      dialog.showOpenDialog = async (_, options) => {
        assert.ok(options.properties.includes('openDirectory'));
        return { canceled: false, filePaths: [folder] };
      };
      await input('.smart-open textarea', '离线安装插件');
      await click('.smart-open .smart-suggestion');
      await wait(field(source('offline')) + '?.getAttribute("aria-pressed") === "true"');
      await web(field('[data-offline=choose]') + '.focus()');
      await press('[data-offline=choose]');
      const saved = await fs.realpath(folder);
      await wait(field('.offline-source') + '?.textContent.includes(' + JSON.stringify(saved) + ')');
      await wait(field('[data-offline=scan]') + '?.matches(":enabled")');
      assert.ok(await web(count(0)));
      await wait('document.activeElement === ' + field('[data-offline=choose]'));
      assert.equal(await web('window.devkitPlugins.request("offline-folder")'), saved);

      // No package here depends on an online listing or on a selected library.
      const chooseFolder = dialog.showOpenDialog;
      const cron = catalog.find(p => p.id === 'cron-jobs');
      try {
        const selectFile = '[title*="devkit-plugin"]';
        let cancelReader;
        const picker = new Promise(resolve => { cancelReader = resolve; });
        dialog.showOpenDialog = async () => picker;
        await web(field(selectFile) + '.focus()');
        await press(selectFile);
        await wait(field(selectFile) + '?.matches(":disabled")');
        cancelReader({ canceled: true, filePaths: [] });
        await wait('document.activeElement === ' + field(selectFile));
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [fixture(cron)] });
        await press(selectFile);
        await click('.confirm-dialog[open] .confirm-cancel');
        await wait('!document.querySelector(".confirm-dialog[open]")');
        await wait('document.activeElement === ' + field(selectFile));
        assert.equal(await web('window.devkitPlugins.request("list").then(rows => rows.find(p => p.id === "cron-jobs").status)'), 'available');
        await press(selectFile);
        await wait(first('.confirm-dialog[open] .plugin-review') + '?.textContent.includes(' + JSON.stringify(cron.filename) + ')');
        await click('.confirm-dialog[open] .confirm-discard');
        await wait(first('.confirm-dialog[open]:not([inert]) .confirm-discard') + '?.textContent.includes("继续并启用")');
        await click('.confirm-dialog[open] .confirm-discard');
        await wait('!document.querySelector(".confirm-dialog[open]")');
        await wait(field(source('local')) + '?.getAttribute("aria-pressed") === "true" && ' + field(action(cron.id, 'disable')));
        await wait('document.activeElement.dataset.pluginId === "cron-jobs"');
        await assertFit(width);
        await press(action(cron.id, 'disable'));
        await click('.confirm-dialog[open] .confirm-discard');
        await wait('!document.querySelector(".confirm-dialog[open]")');
        await wait(field(action(cron.id, 'enable')) + '?.matches(":enabled")');
        await press(selectFile);
        await click('.confirm-dialog[open] .confirm-discard');
        await wait(field('footer') + '?.textContent.includes("仍为停用状态")');
        assert.ok(await web(field(action(cron.id, 'enable')) + '?.matches(":enabled")'));
        // A missing catalog entry must stay visible without inventing a version
        // or offering an executable action. Only touch this run's profile.
        const id = 'removed-package';
        const marker = path.join(app.getPath('userData'), 'official-plugins', id + '.json');
        assert.ok(marker.startsWith(path.resolve(output) + path.sep));
        await fs.writeFile(marker+'.pending', JSON.stringify({ status: 'disabled' }), { flag: 'wx' });
        await fs.rename(marker+'.pending',marker);
        // Narrow or short windows can show only one installed card per page.
        await wait(count(2));
        await locate(id);
        await wait(field(action(id, 'repair')));
        const text = await web(field(row(id)) + '.textContent');
        for (const expected of ['本机版本未知', '原选择为停用']) assert.ok(text.includes(expected), text);
        await inspect(id,'暂无在线版本可核对');
        assert.ok(!await web(field(action(id, 'enable'))));
        await assertFit(width);
        await remove(id);
        await click('.confirm-dialog[open] .confirm-discard');
        await wait('!document.querySelector(".confirm-dialog[open]") && ' + count(1));
        await remove(cron.id);
        await click('.confirm-dialog[open] .confirm-discard');
        await wait('!document.querySelector(".confirm-dialog[open]")');
        await wait(count(0));
        await switchTo('offline');
      } finally { dialog.showOpenDialog = chooseFolder; }
      for (const [index, plugin] of packages.entries()) {
        await fs.copyFile(fixture(plugin), path.join(folder, plugin.filename));
        await press('[data-offline=scan]');
        await wait(count(index + 1));
        await locate(plugin.id);
        await wait(field(row(plugin.id) + ' .plugin-purpose') + '?.title.includes(' + JSON.stringify(plugin.description) + ')');
      }
      await switchTo('catalog');
      await wait(count(groupCount));
      await switchTo('offline');
      await wait(count(packages.length));
      await verifyOrder();
      const search = page + ' input[type=search]';
      await setCategory(packages[2].category);
      await wait(count(1) + ' && ' + field(row('code-format')));
      await setCategory(packages[0].category);
      await input(search, 'excel');
      await wait(count(1) + ' && ' + field(row('excel')));
      await press(row('excel') + ' input[type=checkbox]');
      await wait(field('[data-offline=batch]') + '?.matches(":enabled")');
      await input(search, '');
      await wait(count(2));
      await wait(field('[data-offline=batch]') + '?.disabled');
      await setCategory('');
      await wait(count(packages.length));
      await delay(350);
      await assertFit(width);
      await fs.writeFile(path.join(output, 'offline-' + width + '.png'), (await win.webContents.capturePage()).resize({ width }).toPNG());
      for (const plugin of packages) {
        await locate(plugin.id);
        const button = field(action(plugin.id, 'install'));
        assert.ok(await web(`(() => {
          const b = ${button};
          b.focus(); b.scrollIntoView({ block:'nearest', behavior:'instant' });
          const r = b.getBoundingClientRect(), list = b.closest('.official-plugin-list').getBoundingClientRect();
          return document.activeElement === b && r.top >= list.top - 1 && r.bottom <= list.bottom + 1 && r.right <= list.right + 1;
        })()`), '键盘焦点未落在可见的安装操作 ' + plugin.id);
      }

      // Revisit via the regular entry. Neither the folder nor the chosen source needs reselecting.
      await press('[aria-label="返回上一页"]');
      await wait('!' + first(page));
      if (width < 760) await click('.breadcrumb .icon-button');
      await click('.sidebar [title="官方插件"]');
      await wait(field(source('offline')) + '?.getAttribute("aria-pressed") === "true" && ' + count(packages.length));
      await wait(field('.offline-source') + '?.textContent.includes(' + JSON.stringify(saved) + ')');

      // Replace a package after the scan. The stale card must fail without falling back online.
      const excelPath = path.join(folder, packages[0].filename);
      await fs.writeFile(excelPath, 'partial');
      await locate('excel');
      await press(action('excel', 'install'));
      await wait(field(row('excel') + ' [role=alert]'));
      assert.equal(await web('window.devkitPlugins.request("list").then(rows=>rows.find(p=>p.id==="excel").status)'), 'available');
      await fs.copyFile(fixture(packages[0]), excelPath);
      await press('[data-offline=scan]');
      await wait(count(packages.length) + ' && !' + field(row('excel') + ' [role=alert]'));
      await locate('excel');
      await press(action('excel', 'install'));
      await press(action('excel', 'disable'));
      await press(action('excel', 'enable'));
      await wait(field(action('excel', 'disable')));
      await uninstall('excel');
      await press('[data-offline=all]');
      for (const p of packages) {
        await locate(p.id);
        assert.ok(await web('!!' + field(row(p.id) + ' input[type=checkbox]:checked')));
      }
      // Hold the first or last IPC call until the user has left this view.
      const { pathToFileURL } = require('node:url');
      const { officialPlugins } = await import(pathToFileURL(path.join(process.env.DEVKIT_TEST_APP, 'server/official-plugins.mjs')).href);
      const originalInstall = officialPlugins.installOffline;
      const gate = Promise.withResolvers();
      const hold = width === 1360 ? 1 : packages.length;
      let started = 0;
      officialPlugins.installOffline = async (...args) => {
        if (++started === hold) await gate.promise;
        return originalInstall(...args);
      };
      try {
        await press('[data-offline=batch]');
        await wait(field('.plugin-batch summary') + '?.textContent.includes("' + hold + ' / ' + packages.length + '")');
        await press('[aria-label="返回上一页"]');
        await wait('!' + first(page));
        gate.resolve();
        if (width < 760) await click('.breadcrumb .icon-button');
        await click('.sidebar [title="官方插件"]');
        await wait(field('.plugin-batch summary') + '?.textContent.includes("成功 3 项，失败 0 项")');
        assert.equal(started, packages.length);
        await wait(field('[data-offline=scan]') + '?.matches(":enabled")');
        for (const p of packages) {
          await locate(p.id);
          await wait(field(action(p.id,'disable')));
        }
      } finally {
        gate.resolve();
        officialPlugins.installOffline = originalInstall;
      }

      // Simulate unplugging the removable drive. Restore its path before retrying.
      await wait(field('[data-offline=scan]') + '?.matches(":enabled")');
      const removed = path.join(temporary, 'removed-' + width);
      await fs.rename(folder, removed);
      await press('[data-offline=scan]');
      await wait(field('[role=alert] button'));
      await fs.rename(removed, folder);
      await press('[role=alert] button');
      await wait(count(packages.length) + ' && !' + field('[role=alert]'));

      // Include more files than the old top-level scan limit.
      const broken = 520;
      for (let start = 0; start < broken; start += 30) {
        await Promise.all(Array.from({ length: Math.min(30, broken - start) }, (_, i) =>
          fs.writeFile(path.join(folder, 'broken-' + String(start + i).padStart(3, '0') + '.devkit-plugin'), 'bad')));
      }
      await press('[data-offline=scan]');
      await wait(field('.offline-problems summary') + '?.textContent.includes("' + broken + '")');
      await press('.offline-problems summary');
      await wait(field('.offline-problems[open]'));
      assert.equal(await web(all(page + ' .offline-problems li') + '.length'), broken);
      for (const index of [0, broken - 1]) {
        assert.ok(await web(`(() => {
          const item = ${all(page + ' .offline-problems li')}[${index}];
          item.scrollIntoView({ block:'nearest', behavior:'instant' });
          const r = item.getBoundingClientRect(), box = item.parentElement.getBoundingClientRect();
          return r.top >= box.top - 1 && r.bottom <= box.bottom + 1 && r.right <= box.right + 1;
        })()`), '问题包首末项应能在明细中查看 ' + index);
      }
      await assertFit(width);
      assert.ok(await web(count(packages.length)));
      await press('[data-offline=clear]');
      await wait('!' + field('[data-offline=scan]') + ' && ' + count(0));
      assert.equal(await web('window.devkitPlugins.request("offline-folder")'), '');
      await switchTo('catalog');
      for (const p of packages) {
        assert.deepEqual(await fs.readFile(path.join(folder, p.filename)), await fs.readFile(fixture(p)));
        await locate(p.id);
        await wait(field(action(p.id, 'disable')));
        await uninstall(p.id);
      }
      const requests = [];
      requests.retryFile=packages[0].filename;
      const categories = new Set(catalog.map(p => p.category));
      await wait(count(groupCount));
      assert.deepEqual(await categoriesInOrder(), [...categories]);
      await assertFit(width);
      allowDownloads(requests);
      await web(field('[data-plugin-download=all]') + '.focus()');
      await press('[data-plugin-download=all]');
      await wait(field('[data-plugin-download=retry]'));
      await wait('document.activeElement === ' + field('[data-plugin-download=retry]'));
      await assertFit(width);
      assert.equal(requests.length, signed.length);
      assert.ok(await web(field('.plugin-download-result') + '.textContent.includes("失败 1 个")'));
      await press('[data-plugin-download=retry]');
      await wait(field('[data-plugin-download=all]') + ' && ' + field('[data-plugin-download=use]'));
      allowDownloads(undefined);
      assert.equal(requests.length, signed.length + 1);
      assert.equal(requests.at(-1), packages[0].filename);
      const downloaded = path.join(saved, 'DevKit-Plugins');
      assert.ok(await web(field('.plugin-download-result') + '.textContent.includes(' + JSON.stringify(downloaded) + ')'));
      assert.equal(await web('window.devkitPlugins.request("offline-folder")'), '');
      await assertFit(width);
      for (const item of signed) assert.equal((await fs.stat(path.join(downloaded,item.categoryName,item.filename))).size,item.size);
      await press('[data-plugin-download=use]');
      await wait(field(source('offline')) + '?.getAttribute("aria-pressed") === "true" && ' + count(groupCount));
      assert.equal(await web('window.devkitPlugins.request("offline-folder")'), downloaded);
      assert.deepEqual(await categoriesInOrder(), [...categories]);
      const nested = path.join(downloaded, '混合存放', '随意命名', '多层目录');
      await fs.mkdir(nested,{recursive:true});
      await fs.rename(path.join(downloaded, packages[0].categoryName, packages[0].filename),path.join(nested,'任意文件名.devkit-plugin'));
      await press('[data-offline=scan]');
      await wait(field('[data-offline=scan]') + '?.matches(":enabled")');
      await inspect('excel','任意文件名.devkit-plugin');
      assert.ok(await web(field('[data-plugin-category="' + packages[0].category + '"]' + row('excel')) + ' != null'));
      assert.ok(await web(count(groupCount)));
      await assertFit(width);
      await fs.writeFile(path.join(output, 'offline-library-' + width + '.png'), (await win.webContents.capturePage()).resize({ width }).toPNG());
      await locate('excel');
      await press(action('excel', 'install'));
      await wait(field(action('excel','disable')));
      await uninstall('excel');
      await shareLibrary(width, downloaded, categories);
      await press('[data-offline=clear]');
      await wait('!' + field('[data-offline=scan]') + ' && ' + count(0));
      await press('[aria-label="返回上一页"]');
      await wait(first('.smart-open textarea') + '?.value === "离线安装插件"');
    }
  } finally {
    await web('window.devkitPlugins.request("share-stop")').catch(() => {});
    dialog.showOpenDialog = originalPicker;
    win.webContents.setBackgroundThrottling(throttle);
    win.setMinimumSize(...minimum);
    win.setSize(...size);
    await fs.rm(temporary, { recursive: true, force: true, maxRetries: 3 });
  }
  console.log('通过只读 HTTP 共享、局域网安装和离线插件文件夹的宽窄屏选择、筛选、安装、批量、重试与忘记文件夹检查。');
};
