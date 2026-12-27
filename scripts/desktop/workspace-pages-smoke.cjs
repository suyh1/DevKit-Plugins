const { hostRequire } = require('./harness.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

module.exports = async function workspacePages(window, output) {
  window.webContents.setBackgroundThrottling(false);
  const js = code => window.webContents.executeJavaScript(code, true);
  const paint = () => js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const { openSharedPanel, openWorkspace } = hostRequire('./navigation-helpers.cjs')(window);
  const size = window.getSize(), minimum = window.getMinimumSize();
  const report = [];
  let count = 2;
  const fixtures = () => Array.from({ length: count }, (_, i) => {
    const name = '长目录项目 ' + i + ' / ' + '跨平台'.repeat(14);
    return { id: 'item-' + i, name, title: name, entries: [], params: [], checklist: [], updatedAt: '2026-01-01',
      content: '127.0.0.1 localhost', enabled: false, risk: 'low', env: 'dev', status: 'draft',
      engine: 'sqlite', readOnly: true, file: 'compose.yml', template: '', category: '演示' };
  });
  let queryStarted, finishQuery;
  window.webContents.ipc.handle('devkit:ops', async (_event, module, action, payload) => {
    if (module === 'db-workbench' && action === 'query' && queryStarted) {
      const blocked = new Promise(resolve => { finishQuery = resolve; });
      queryStarted(payload.id);
      await blocked;
      return { data: { elapsedMs: 1, columns: ['连接'], rows: [[payload.id]] } };
    }
    const rows = fixtures();
    if (action === 'read-compose') return { data: { content: 'services: {}', path: '/fixture/compose.yml' } };
    if ((module === 'knowledge' || module === 'dev-docs') && action === 'library')
      return { data: { pages: [], folders: [] } };
    if (module === 'git' && action === 'list') return { data: [] };
    assert.equal(action, 'get', module + ' must only read fixtures');
    const data = {
      'env-vault': { sets: rows }, 'net-diag': { hostsPath: '/fixture/hosts', systemHosts: '', profiles: rows, ports: [] },
      containers: { runtime: { available: false }, projects: rows, containers: [] }, runbooks: { items: rows },
      'audit-release': { releases: rows, audit: [] }, 'db-workbench': { connections: rows, savedQueries: [] },
      'project-todos': { documents: rows.map(row => ({
        id: row.id, name: row.name, body: '一项待办', published: false, revision: 1,
      })) },
      'cron-jobs': { jobs: [], history: [] },
      'incident-blackbox': { items: [] }, 'fleet-radar': { profiles: [], scans: [], availableHosts: [] },
      'protocol-lab': { profiles: [], specs: [] },
      'project-archive': { roots: [], hosts: [], jobs: [], presets: [] },
      'git-remote-batch': { roots: [], targets: [], rules: [], history: [] },
      'traffic-proxy': { proxyId: '', proxies: [], running: false, config: {}, rules: [], addresses: [], captures: [], markedCaptures: [] },
    };
    return { data: data[module] };
  });
  window.webContents.ipc.handle('devkit:file-shares', () => ({ data: {
    revision: 1, shares: fixtures().slice(0, 40).map((row, index) => ({
      id: row.id, name: row.name, port: 8780 + index, roots: [], links: [], running: false,
    })),
  } }));
  const active = '.workspace-stage > .workspace:not([hidden])';
  try {
    window.setMinimumSize(360, 580);
    window.setContentSize(1340, 844);
    // A provider may expose multiple workspaces. Count routes, not installed packages.
    const registered = await js('window.devkitPlugins.request("snapshot").then(s => s.registry.workspaces)');
    const ids = Object.keys(registered).sort();
    const visited = new Map();
    const singlePage = new Set(['audit-release', 'containers', 'runbooks', 'env-vault']);
    const directories = [...singlePage, 'db-workbench', 'net-diag'];
    for (const id of directories) assert.ok(ids.includes(id), 'Missing directory route: ' + id);
    if (Object.values(registered).includes('documents')) {
      for (const id of ['dev-docs', 'knowledge']) assert.equal(registered[id], 'documents', 'Missing document route ' + id);
    }
    async function waitFor(expression, label) {
      for (let frame = 0; frame < 180; frame++) {
        if (await js(expression)) return;
        await paint();
      }
      throw Error('Workspace not ready: ' + label + ' (' + expression + ')');
    }
    async function settlePage(label) {
      // Allow newly mounted panels to start their entry transition. Infinite loading,
      // terminal and caret animations are independent of page geometry.
      await paint();
      await waitFor(`(() => {
        const page = document.querySelector('${active}');
        const side = document.querySelector('.sidebar');
        return !!page && !document.getAnimations().some(animation => {
          const element = animation.effect?.target;
          if (!(element instanceof Element) || !(element === side || element.contains(page) || page.contains(element))) return false;
          const duration = animation.effect.getComputedTiming().endTime;
          return animation.playState === 'running' && Number.isFinite(duration) && duration > 0 && duration <= 3000;
        });
      })()`, label + ' transitions');
      await paint();
    }
    await openSharedPanel();
    await paint();
    const names = await js('[...document.querySelectorAll("#shared-sidebar-panel .category-tool[title]")].map(b => b.title)');
    assert.ok(names.includes('代码项目打包'));
    assert.equal(new Set(names).size, names.length, 'Duplicate workspace title in navigation');
    assert.equal(names.length, ids.length, 'Workspace count must match the active registry');
    await js('document.querySelector(".shared-sidebar-trigger").click()');
    const rowSelector = active + ' .ops-split > aside .ops-list > .ops-list-item';
    const composeCards = active+' .compose-option .ops-list-item';
    const releaseCards = active+' .ar-board .ar-ticket';
    const hostRows = active+' .network-profile-item button';
    async function checkDirectory(id, name, width, total) {
      if (id === 'containers') {
        const back=active+' .compose-detail .ops-directory-back';
        const actions=active+' .compose-filters nav button';
        const visible=selector=>`document.querySelector('${selector}')?.checkVisibility()`;
        if(await js(visible(back)))await js(`document.querySelector('${back}').click()`);
        const page=async next=>{
          const btn=`document.querySelectorAll('${actions}')[${next?1:0}]`;
          for(let n=0;n<Math.ceil(total/8)&&await js(`${btn} && !${btn}.disabled`);n++){
            await js(`${btn}.click()`);
            await paint();
          }
        };
        await waitFor(`document.querySelectorAll('${composeCards}').length===${Math.min(8,total)}`,name+' compose page');
        await page(false);
        for(const i of [0,total-1]){
          if(i)await page(true);
          const selected=`document.querySelector('${composeCards}[data-stack-id="item-${i}"]')`;
          await waitFor(`${selected}?.checkVisibility()`,name+' registration '+i);
          await js(`${selected}.focus();${selected}.click()`);
          await waitFor(`document.querySelector('${active} .compose-location strong')?.textContent.startsWith('长目录项目 ${i} /')`,name+' selected registration');
          await waitFor(`document.querySelector('${active} .compose-file textarea')?.value==='services: {}'`,name+' correct compose file');
          assert.equal(await js(visible(composeCards)),width!==390);
          if(width===390){
            await waitFor(`document.activeElement===document.querySelector('${back}')`,name+' keyboard detail');
            await js(`document.querySelector('${back}').click()`);
            await waitFor(`document.activeElement===${selected}`,name+' registration focus restored');
          }
        }
        return;
      }
      if (id === 'audit-release') {
        await waitFor(`document.querySelectorAll('${releaseCards}').length===${total}`,name+' release count');
        const back=active+' .ar-detail .ops-directory-back';
        for (const index of [0,total-1]) {
          const card=`document.querySelectorAll('${releaseCards}')[${index}]`;
          const y=await js(`(() => {
            const target=${card}; target.scrollIntoView({block:'nearest'}); target.focus();
            const top=target.getBoundingClientRect().top;
            target.click(); return top;
          })()`);
          await waitFor(`document.querySelector('${active} .ar-headline h2')?.textContent.startsWith('长目录项目 ${index} /')`,name+' selected release');
          await waitFor(`document.activeElement===document.querySelector('${back}')`,name+' detail keyboard return');
          await js(`document.querySelector('${back}').click()`);
          await waitFor(`document.activeElement===${card}`,name+' release focus restored');
          assert.ok(Math.abs(await js(`${card}.getBoundingClientRect().top`)-y)<3,name+' release position restored');
        }
        return;
      }
      if (id === 'net-diag') {
        await waitFor(`document.querySelectorAll('${hostRows}').length===${total}`,name+' profile count');
        for (const index of [0,total-1]) {
          await js(`document.querySelector('${active} .network-profiles>button').click()`);
          await waitFor(`document.querySelector('${hostRows}')?.checkVisibility()`,name+' picker');
          const metrics=await js(`(() => {
            const row=document.querySelectorAll('${hostRows}')[${index}];
            const list=row.closest('.network-profile-list');
            row.focus();
            const result={height:list.clientHeight, scroll:list.scrollHeight>list.clientHeight, focused:document.activeElement===row};
            row.click();
            return result;
          })()`);
          assert.ok(metrics.height>0 && metrics.focused);
          assert.equal(metrics.scroll,total>2);
          await waitFor(`document.querySelector('${active} .network-fields input')?.value.startsWith('长目录项目 ${index} /')`,name+' selected editor');
          await waitFor(`document.activeElement===document.querySelector('${active} .network-fields input')`,name+' editor focus');
          assert.equal(await js(`document.querySelector('${hostRows}').checkVisibility()`),false);
        }
        return;
      }
      const stacked = width === 390;
      const detail = active + ' .ops-split > aside + .ops-card';
      const back = id==='db-workbench' ? active + ' .db-directory-button' : (id==='env-vault' ? active : detail) + ' .ops-directory-back';
      await waitFor(`document.querySelectorAll('${rowSelector}').length === ${total}`, name + ' directory rows');
      const selector = rowSelector;
      const pick = (index) => js(`(() => {
        const row = document.querySelectorAll('${selector}')[${index}];
        const button = row.matches('button') ? row : row.querySelector('button');
        button.focus(); button.click(); return button.textContent;
      })()`);
      if (stacked) {
        await js(`document.querySelector('${back}')?.click()`);
        await paint();
      }
      await waitFor(`document.querySelector('${selector}')?.checkVisibility()`, name + ' visible directory');
      await paint();
      const metrics = await js(`(() => {
        const rows = document.querySelector('${selector}').closest('.ops-list');
        return { room: rows.clientHeight, content: rows.scrollHeight, bottom: rows.getBoundingClientRect().bottom,
          viewport: Math.min(innerHeight, rows.closest('.workspace').getBoundingClientRect().bottom) };
      })()`);
      if (total > 2) {
        assert.ok(metrics.room > 0 && metrics.content > metrics.room, name + ' scrolls within the directory ' + width + ' ' + JSON.stringify(metrics));
        assert.ok(metrics.bottom > metrics.viewport - 85, name + ' uses the remaining height at ' + width + ': ' + metrics.bottom);
      } else assert.ok(metrics.room > 0 && metrics.room <= metrics.content + 1 && metrics.room < 300, name + ' short directory stays compact ' + width + ' ' + JSON.stringify(metrics));
      if (id === 'runbooks') {
        // Compact rows must still show the full name, category, parameter count and risk.
        const readable = await js(`(() => {
          const rows = document.querySelectorAll('${selector}');
          return [rows[0], rows[rows.length - 1]].every(row => {
            const title = row.querySelector('.handbook-identity strong');
            const info = row.querySelector('.handbook-identity small');
            const risk = row.querySelector('.ops-badge');
            const fits = el => el?.checkVisibility() && el.scrollWidth <= el.clientWidth + 1 &&
              el.scrollHeight <= el.clientHeight + 1;
            if (![title, info, risk].every(fits)) return false;
            const a = title.getBoundingClientRect(), b = info.getBoundingClientRect(), c = risk.getBoundingClientRect();
            return a.bottom <= Math.min(b.top, c.top) + 1 && b.right <= c.left + 1 &&
              b.top < c.bottom && c.top < b.bottom;
          });
        })()`);
        assert.ok(readable, name + ' labels and risk must fit without overlap at ' + width);
      }
      for (const index of [0, total - 1]) {
        await waitFor(`(() => {const row = document.querySelectorAll('${selector}')[${index}];
          const button = row?.matches('button') ? row : row?.querySelector('button');
          return button?.checkVisibility() && !button.disabled;})()`, name + ' ready row ' + index);
        await pick(index);
        await paint();
        await waitFor(`document.querySelector('${detail}')?.checkVisibility()`, name + ' detail');
        const selected = '长目录项目 ' + index + ' /';
        const identity = id === 'env-vault' ? active + ' .vault-identity strong' : detail;
        await waitFor(`[document.querySelector('${identity}')?.textContent || '', ...[...document.querySelectorAll('${detail} input')].map(el => el.value)].some(text => text.includes(${JSON.stringify(selected)}))`, name + ' selected detail ' + index);
        assert.equal(await js(`document.querySelector('${selector}').checkVisibility()`), !stacked, name + ' directory layout ' + width);
        if (stacked) {
          await waitFor(`document.querySelector('${back}')?.checkVisibility()`, name + ' visible return action');
          await js(`document.querySelector('${back}').click()`);
          await paint();
          assert.ok(await js(`document.querySelectorAll('${selector}')[${index}].contains(document.activeElement)`), name + ' focus restored');
        }
      }
    }
    async function resizePage(width) {
      window.setContentSize(width, 844);
      for (let frame = 0; frame < 120; frame++) {
        await paint();
        const ready = await js(`(() => {
          const side = document.querySelector('.sidebar');
          const rect = side.getBoundingClientRect();
          return Math.abs(innerWidth - ${width}) <= 1 && (${width} > 760
            ? !side.inert && rect.left >= 0
            : side.inert && rect.right <= 0);
        })()`);
        if (ready) return;
      }
      throw Error('Sidebar did not settle at viewport width ' + width);
    }
    for (const name of names) {
      await openWorkspace(name);
      const id = await js(`document.querySelector('${active}')?.id.replace(/^panel-/, '')`);
      assert.ok(ids.includes(id) && !visited.has(id), 'Unexpected or duplicate route ' + id + ' for ' + name);
      visited.set(id, name);
      // Lazy plugin panels can render their heading before the host data arrives.
      for (let frame = 0; frame < 120; frame++) {
        if (await js(`[...document.querySelector('${active}').querySelectorAll('button, input, select, textarea, summary')].some(el => el.getClientRects().length)`)) break;
        await paint();
      }
      for (const width of [1340, 390]) {
        await resizePage(width);
        const result = await js(`(() => {
          const page = document.querySelector('${active}');
          return { title: page?.querySelector('h1, h2')?.textContent,
            controls: [...(page?.querySelectorAll('button, input, select, textarea, summary') || [])].filter(el => el.getClientRects().length).length,
            width: innerWidth, pageWidth: document.documentElement.scrollWidth };
        })()`);
        assert.ok(result.title && result.controls > 0, name + ' ' + JSON.stringify(result));
        assert.ok(result.pageWidth <= result.width + 1, name + ' horizontal overflow');
        const directory = directories.includes(id);
        if (directory) await checkDirectory(id, name, width, count);
        const rows = await js(`document.querySelectorAll('${id==='containers'?composeCards:id==='audit-release'?releaseCards:id==='net-diag'?hostRows:rowSelector}').length`);
        if (directory) assert.equal(rows, count, name);
        await settlePage(name + ' ' + width);
        const capture = 'workspace-' + name + '-' + width + '.png';
        await fs.writeFile(path.join(output, capture), (await window.webContents.capturePage()).toPNG());
        const theme = await js('document.documentElement.dataset.theme || "system"');
        report.push({ id, provider: registered[id], name, rows, ...result, capture, theme, requestedWidth: width });
      }
      window.setContentSize(1340, 844);
      await paint();
    }
    assert.deepEqual([...visited.keys()].sort(), ids, 'Include every registered workspace route exactly once');
    count = 200;
    for (const id of directories) {
      const name = visited.get(id);
      await openWorkspace(name);
      for (const width of [1340, 390]) {
        await resizePage(width);
        await checkDirectory(id, name, width, count);
        report.push({ name, rows: count, width, firstAndLast: true });
      }
      window.setContentSize(1340, 844); await paint();
    }
    for (count of [2, 200]) {
      for (const [name, selector] of [['待办清单', '.td-document-picker select'], ['本机文件共享管理', '.file-share-list']]) {
        await resizePage(1340);
        await openWorkspace(name);
        for (const width of [1340, 390]) {
          await resizePage(width);
          const expected = name === '待办清单' ? count : Math.min(count, 20);
          await waitFor(`document.querySelector('${active} ${selector}')?.children.length === ${expected}`, name + ' list count');
          await settlePage(name + ' ' + width + ' ' + expected);
          const metrics = await js(`(() => {
            const list = document.querySelector('${active} ${selector}');
            return { height: list.clientHeight, count: list.children.length, overflow: list.scrollHeight > list.clientHeight,
              viewport: innerHeight, bottom: list.getBoundingClientRect().bottom };
          })()`);
          const todo = name === '待办清单';
          assert.equal(metrics.count, expected);
          if (todo) {
            // Todo now uses one compact picker at both breakpoints, not a desktop sidebar.
            assert.ok(metrics.height > 0 && metrics.height < 90, 'Todo picker ' + width + ' ' + JSON.stringify(metrics));
            const picker = active + ' .td-document-picker select';
            await waitFor(`document.querySelector('${picker}')?.checkVisibility() && !document.querySelector('${picker}').disabled`, 'Todo picker');
            const options = await js(`(() => {
              const field = document.querySelector('${picker}');
              const rect = field.getBoundingClientRect();
              return { ids: [...field.options].map(o => o.value), height: rect.height,
                fits: rect.left >= 0 && rect.right <= innerWidth + 1 && field.offsetWidth <= field.parentElement.clientWidth + 1 };
            })()`);
            assert.deepEqual(options.ids, fixtures().map(row => row.id));
            assert.ok(options.fits && options.height > 0 && options.height < 90, 'Compact Todo picker at ' + width + 'px');
            for (const index of [count - 1, 0]) {
              const target = fixtures()[index];
              await js(`(() => {
                const field = document.querySelector('${picker}');
                field.focus(); field.value = ${JSON.stringify(target.id)};
                field.dispatchEvent(new Event('change', { bubbles: true }));
              })()`);
              await waitFor(`document.querySelector('${active} .td-sheet-head h2')?.textContent === ${JSON.stringify(target.name)}
                && document.querySelector('${picker}').value === ${JSON.stringify(target.id)}`, 'Todo selection ' + index + ' at ' + width);
            }
          } else {
            if (count > 2) {
              for (const [direction, first] of [['下一页', 20], ['上一页', 0]]) {
                await js(`document.querySelector('${active} .fs-inventory [aria-label="${direction}"]').click()`);
                await waitFor(`document.querySelector('${active} ${selector} > li')?.dataset.id === ${JSON.stringify(fixtures()[first].id)}`,
                  'Shares page ' + direction + ' at ' + width);
              }
            }
            if (count <= 2) assert.equal(metrics.overflow, false, name + ' ' + width + ' ' + JSON.stringify(metrics));
            if (count > 2 && width > 390) {
              // macOS can constrain the requested 844px window to the available display.
              // Preserve the original 84px footer budget against the actual viewport.
              const gap = metrics.viewport - metrics.bottom;
              assert.ok(gap >= -1 && gap < 84, name + ' uses available desktop height ' + JSON.stringify(metrics));
            }
            if (count > 2) {
              const reached = await js(`(() => {
                const list = document.querySelector('${active} ${selector}');
                const button = list.lastElementChild.querySelector('button');
                button.focus({ preventScroll: true });
                button.scrollIntoView({ block: 'nearest', behavior: 'instant' });
                const row = button.getBoundingClientRect(), box = list.getBoundingClientRect();
                const target = document.elementFromPoint(row.left + row.width / 2, row.top + row.height / 2);
                return document.activeElement === button && button.contains(target) &&
                  row.top >= Math.max(0, box.top) - 1 && row.bottom <= Math.min(innerHeight, box.bottom) + 1;
              })()`);
              assert.ok(reached, name + ' last visible row is fully reachable at ' + width);
            }
          }
        }
      }
    }
    await resizePage(1340);
    // A late response from the first connection must not populate the last connection.
    await openWorkspace('数据库与缓存工作台');
    const rows = active + ' aside button.ops-list-item';
    await waitFor(`document.querySelectorAll('${rows}').length === ${count} && !document.querySelector('${rows}').disabled`, 'database connections');
    await js(`document.querySelector('${rows}').click()`);
    await paint();
    await js(`[...document.querySelectorAll('${active} button')].find(b => b.textContent === 'SQL 查询台').click()`);
    await paint();
    const started = new Promise(resolve => { queryStarted = resolve; });
    await js(`[...document.querySelectorAll('${active} button')].find(b => b.textContent === '执行').click()`);
    let queryTimeout;
    try {
      const source = await Promise.race([started, new Promise((_, reject) => {
        queryTimeout = setTimeout(() => reject(Error('The first connection did not submit its SQL query')), 8000);
      })]);
      assert.equal(source, 'item-0', 'SQL should run against the first connection');
    } finally {
      clearTimeout(queryTimeout);
    }
    await js(`[...document.querySelectorAll('${rows}')].at(-1).click()`);
    await waitFor(`[...document.querySelectorAll('${rows}')].at(-1).getAttribute('aria-current') === 'true'`, 'last connection selected');
    await paint();
    finishQuery();
    await paint();
    await paint();
    assert.equal(await js(`document.querySelector('${active} .ops-pager') === null`), true);
    await fs.writeFile(path.join(output, 'workspace-pages.json'), JSON.stringify(report, null, 2));
    console.log(`Verified ${names.length} workspace pages at 1340 and 390 px.`);
  } finally {
    finishQuery?.();
    for (const channel of ['devkit:ops', 'devkit:file-shares']) window.webContents.ipc.removeHandler(channel);
    window.setMinimumSize(...minimum);
    window.setSize(...size);
  }
};
