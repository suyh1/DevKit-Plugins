const { hostRequire } = require('./harness.cjs');
const assert = require('node:assert/strict');
const { clipboard } = require('electron');
module.exports = async function analysisWorkflows(window) {
  window.show();
  window.focus();
  window.webContents.focus();
  const { openTool, catalog } = hostRequire('./navigation-helpers.cjs')(window),
    entries = await catalog();
  let current;
  const js = async (code) => {
    const where = new Error('Renderer action failed in ' + current);
    try { return await window.webContents.executeJavaScript(code, true); }
    catch (cause) { where.cause = cause; throw where; }
  },
    pane = '.task-pane:not([hidden])';
  const find = (s) => 'document.querySelector(' + JSON.stringify(pane + ' ' + s) + ')';
  async function checkCardFooters(selector) {
    const fits = await js(`[...${find(selector)}.querySelectorAll('.report-card > footer')].map(footer => {
      const card = footer.parentElement.getBoundingClientRect();
      const bounds = footer.getBoundingClientRect();
      return bounds.left >= card.left - 1 && bounds.right <= card.right + 1;
    })`);
    assert.ok(fits.length > 0 && fits.every(Boolean), selector + ' keeps card footers inside their own column');
  }
  async function wait(label, check) {
    for (let i = 0; i < (label.includes('Mermaid') ? 440 : 150); i++) {
      if (await js(check)) return;
      if (label === 'Mermaid 已绘制' && await js(find('.status-error') + ' !== null')) break;
      await new Promise((resolve) => setTimeout(resolve, 70));
    }
    const renderer = label.includes('Mermaid') ? await js(`JSON.stringify({engine: typeof window.mermaid,
      scripts: [...document.scripts].filter(script => script.src.includes('/official-plugins')).map(script => script.src),
      assets: performance.getEntriesByType('resource').filter(entry => entry.name.includes('/official-plugins')).map(entry => [entry.duration, entry.responseStatus, entry.transferSize]),
      diagrams: document.querySelectorAll('svg[id^="diagram"]').length})`) : '';
    throw Error(label + ' · ' + (await js(find('[role="alert"]') + '?.innerText || ' +
      find('.task-status') + '?.innerText + " · " + ' + find('.run-button') + '?.innerText')) + ' ' + renderer);
  }
  async function open(id) {
    current = id;
    assert.ok(entries.some(e=>e.id===id), '未加载工具入口 '+id);
    await js('[...document.querySelectorAll(".tab-close")].reverse().forEach(b=>b.click())');
    await openTool(entries.find((e) => e.id === id).name);
    if (['geo-coordinates', 'coord-convert', 'geojson-map'].includes(id)) {
      await wait(id, '!!' + find(id === 'geo-coordinates' ? '.geo-toolbar' : '.input-card .cm-content'));
      return;
    }
    if (id === 'mermaid-diagram') {
      await wait('Mermaid 定义与示例', find('.input-card .cm-content') + ' && ' +
        find('.input-card') + '?.textContent.includes("示例")');
      return;
    }
    await wait(id, find('h1') + '?.textContent === ' + JSON.stringify(entries.find((e) => e.id === id).name));
  }
  async function checkDiagram() {
    await open('mermaid-diagram');
    // Drive the editor through the same sample/run actions as a normal task.
    await js(
      '[...' +
        find('.input-card') +
        '.querySelectorAll("button")].find(b=>b.textContent.includes("示例")).click()',
    );
    await require('./mermaid-plugin-smoke.cjs')(window);
    await wait('Mermaid 工具就绪', find('.run-button') + ' && !' + find('.run-button') + '.disabled');
    await js(find('.run-button') + '.click()');
    await wait('Mermaid 已绘制', find('img[alt="Mermaid 图"]') + '?.naturalWidth > 0');
    // Older packages still provide the Report view.
    if (await js(find('.mm-pair') + ' !== null')) {
      await wait('Mermaid 节点统计', find('.mm-card footer') + '?.textContent.includes("3 个节点 · 2 条连线")');
      assert.equal(await js(find('.mm-viewport') + '.querySelector("svg") === null'), true);
      const click = (parent, label) => js('[...' + find(parent) +
        '.querySelectorAll("button")].find(b=>b.textContent.trim()===' + JSON.stringify(label) + ').click()');
      await click('.mm-card', '查看 SVG');
      await wait('Mermaid SVG 源码', find('.mm-output .cm-content') + '?.textContent.startsWith("<svg")');
      await click('.mm-output .doc-code', '返回图表');
      await wait('Mermaid 返回图表', find('.mm-card') + '?.hidden===false');
      await click('.mm-card', '放大画布');
      await wait('Mermaid 放大画布', find('dialog.mm-full[open]') + ' !== null');
      await click('dialog.mm-full[open]', '还原画布');
      await wait('Mermaid 还原画布', find('dialog.mm-full') + ' === null');
    }
    for (const [source, valid] of [
      ['sequenceDiagram\n  A->>B: 订单', true],
      ['erDiagram\n  USER ||--o{ ORDER : places', true],
      ['flowchart LR\n A --[', false],
    ]) {
      const selector = pane + ' input[aria-label="选择输入文件"]';
      await js(
        '(' +
          ((selector, source) => {
            const el = document.querySelector(selector),
              dt = new DataTransfer();
            dt.items.add(new File([source], 'diagram.mmd'));
            el.files = dt.files;
            el.dispatchEvent(new Event('change', { bubbles: true }));
          }).toString() +
          ')(' +
          JSON.stringify(selector) +
          ',' +
          JSON.stringify(source) +
          ')',
      );
      await wait('已导入 Mermaid 源码', find('.status-stale') + '!==null');
      await js(find('.run-button') + '.click()');
      await wait(
        'Mermaid 渲染状态',
        valid ? find('img[alt="Mermaid 图"]') + '?.naturalWidth>0' : find('.status-error') + '!==null',
      );
    }
  }
  if (process.env.DEVKIT_TEST_DIAGRAM_ONLY === '1') return checkDiagram();
  const clickLabel = (parent, label) =>
    js(
      '[...' +
        find(parent) +
        '.querySelectorAll("button")].find(b=>(b.getAttribute("aria-label") || b.textContent.trim())===' +
        JSON.stringify(label) +
        ').click()',
    );
  async function fill(selector, value) {
    await js(
      '(' +
        ((s, v) => {
          const el = document.querySelector(s);
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v);
          el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
        }).toString() +
        ')(' +
        JSON.stringify(pane + ' ' + selector) +
        ',' +
        JSON.stringify(value) +
        ')',
    );
  }
  async function sampleInput() {
    const sample = `[...document.querySelectorAll('${pane} .rp-commands > button, ${pane} .editor-footer button')].find(b=>b.textContent.includes("示例") && b.getClientRects().length)`;
    await wait('填入示例可用', '!!' + sample);
    await js(sample + '.click()');
  }
  async function runSample(id) {
    await open(id);
    await sampleInput();
    await js(find('.run-button') + '.click()');
    await wait(id + '生成结果', '!!' + find('.status-success'));
  }
  await runSample('reconcile');
  await wait('组合业务键表头', `[...document.querySelectorAll("${pane} .rp-differences th")].slice(0,2).map(t=>t.textContent.trim()).join(",") === "订单,商品"`);
  await js(find('.rp-differences th button') + '.click()');
  await js(find('.rp-differences button[aria-label^="记录详情 订单 001"]') + '.click()');
  await wait('排序后同一订单的两条源记录', `(() => {
    const body = ${find('dialog[open]')};
    return body?.innerText.includes('订单 001') && body.innerText.includes('基准表 · 1 条')
      && body.innerText.includes('待核对表 · 1 条') && body.innerText.includes('18') && body.innerText.includes('19');
  })()`);
  await js(find('button[aria-label=关闭记录详情]') + '.click()');
  await runSample('pseudonym');
  await wait('脱敏预览与命名空间', find('.rp-alias-cards') + '?.innerText.includes("已隐藏原值")');
  assert.match(await js(find('.rp-alias') + '.innerText'), /匿名-/);
  assert.doesNotMatch(await js(find('.rp-safe-rows') + '.innerText'), /张三|李四/);
  await runSample('spring-config');
  await wait('配置来源与覆盖顺序', find('.rp-layers') + '?.textContent.includes("Profile YAML") && ' +
    find('.rp-layers') + '?.textContent.includes("8081") && ' + find('.rp-effective') + '?.textContent.includes("8082")');
  await open('yaml');
  await wait('源格式选项', '!!' + find('select[aria-label=源格式]'));
  await fill('select[aria-label=源格式]', 'toml');
  await sampleInput();
  await js(find('.run-button') + '.click()');
  await wait('TOML 样例转成 YAML', find('.output-card .cm-content') + '?.textContent.includes("ports:")');
  await js(find('button[aria-label=交换转换方向]') + '.click()');
  await js(find('.run-button') + '.click()');
  await wait('转换结果作为反方向输入', find('.output-card .cm-content') + '?.textContent.includes("[app]")');
  await open('xml');
  await wait('XML 输入区', '!!' + find('.input-card .cm-content'));
  await js(find('.input-card .cm-content') + '.focus()');
  await window.webContents.insertText('<root>\n<item></root>');
  await js(find('.run-button') + '.click()');
  await wait('XML 文法错误可以定位', find('.task-error') + '?.textContent.includes("定位到原文")');
  await clickLabel('.task-error', '定位到原文');
  await wait('定位后键盘可在原文修正', 'document.activeElement === ' + find('.input-card .cm-content'));
  await open('json-csv');
  const records = Array.from({ length: 52 }, (_, i) => ({ id: i, name: i === 51 ? '长文本'.repeat(100) : '简短值' }));
  await wait('JSON 输入编辑器', '!!' + find('.input-card .cm-content'));
  await js(find('.input-card .cm-content') + '.focus()');
  await window.webContents.insertText(JSON.stringify(records));
  await js(find('.run-button') + '.click()');
  const nextPage = find('.sheet-preview [aria-label=下一页]');
  await wait('表格分页', nextPage + ' && !' + nextPage + '.disabled');
  assert.ok(await js(`(() => {
    const preview = ${find('.sheet-preview')}, table = preview.querySelector('.sheet-grid');
    return preview.scrollHeight <= preview.clientHeight + 1 && table.scrollHeight > table.clientHeight;
  })()`), 'Only the table scrolls inside a standalone results pane');
  await js(nextPage + '.click()');
  const inline = find('.analysis-row-toggle[aria-expanded]'), long = find('.analysis-row-toggle[aria-haspopup=dialog]');
  const size = window.getSize(), minimum = window.getMinimumSize();
  try {
    window.setMinimumSize(360, 600);
    for (const width of [1340, 390]) {
      window.setContentSize(width, 844);
      await wait('窗口调整宽度', width < 500 ? 'innerWidth < 450' : 'innerWidth > 1200');
      await js(inline + '.focus();' + inline + '.click()');
      await wait('简短记录在行下展开', find('tr.analysis-row-detail') + '?.innerText.includes("简短值") && document.activeElement === ' + inline);
      assert.equal(await js('!!document.querySelector("dialog[open]")'), false);
      await js(inline + '.click()');
      await js(long + '.focus();' + long + '.click()');
      await wait('长记录的完整内容', find('dialog[open] .analysis-row-detail') + '?.textContent.includes(' + JSON.stringify(records[51].name) + ')');
      await js(find('button[aria-label=关闭记录详情]') + '.click()');
      await wait('返回原记录与页码', 'document.activeElement === ' + long + ' && ' + long + '.textContent === "52"');
    }
    // The runner's original window can put the document desk in single-editor mode.
    const wide = async () => {
      window.setContentSize(1440, 844);
      await wait('文档工作区宽窗', 'innerWidth > 1200');
    };
    await wide();
    await open('json');
    await wait('JSON Patch 入口', '!!' + find('.doc-settings'));
    await clickLabel('.doc-settings', 'JSON Patch');
    const patch = 'dialog.doc-patch';
    await wait('三份 JSON 文档可编辑', find(patch) + '?.querySelectorAll(".patch-documents section:not([hidden]) .cm-content[contenteditable=true]").length === 3');
    const tabs = patch + ' [role=group][aria-label="当前文档"]';
    const editors = '.patch-documents section:not([hidden]) .cm-content[contenteditable=true]';
    window.setContentSize(390, 844);
    await wait('窄窗文档切换', 'innerWidth < 450 && ' + find(tabs) + '?.checkVisibility()');
    for (const name of ['目标 JSON', '应用补丁的文档', '源 JSON']) {
      await clickLabel(tabs, name);
      const active = find(patch + ' ' + editors);
      await wait('窄窗编辑并聚焦' + name,
        find(patch) + '.querySelectorAll("' + editors + '").length === 1 && ' +
        find(tabs + ' [aria-pressed=true]') + '?.getAttribute("aria-label") === ' + JSON.stringify(name) + ' && ' +
        active + '?.getAttribute("aria-label") === ' + JSON.stringify(name) + ' && document.activeElement === ' + active);
    }
    await wide();
    await wait('回到三份 JSON 文档', find(patch) + '.querySelectorAll("' + editors + '").length === 3');
    await clickLabel(patch, '填入示例');
    await clickLabel(patch, '生成并预演');
    await wait('生成补丁', find(patch + ' .patch-preview .cm-content') + '?.textContent.includes("/state")');
    await clickLabel(patch, '应用预演');
    await wait('第三份文档预演', find(patch + ' .patch-preview .cm-content') + `?.textContent.includes('"state": "closed"')`);
    await clickLabel(patch, '应用补丁');
    await wait('补丁编辑器', '!!' + find(patch + ' section:not([hidden]) [role=textbox][aria-label="JSON Patch"]'));
    await clickLabel(patch, '填入示例');
    await clickLabel(patch, '预演应用');
    await wait('补丁应用到预演文档', find(patch + ' .patch-preview .cm-content') + `?.textContent.includes('"state": "closed"')`);
    assert.equal(await js(find(patch) + '.querySelectorAll(".patch-documents section:not([hidden]) .cm-content[contenteditable=true]").length'), 2);
    await clickLabel(patch, '关闭补丁面板');
    await open('yaml');
    await wait('独立转换入口', '!!' + find('.rp-commands'));
    await clickLabel('.rp-commands', '独立转换 YAML ↔ TOML');
    const trial = 'dialog.toml-dialog';
    await wait('独立转换面板', '!!' + find(trial + ' .cm-content'));
    await clickLabel(trial, '填入示例');
    await js(find(trial + ' .run-button') + '.click()');
    await wait('独立转换的结果', find(trial + ' section:last-child .cm-content[aria-readonly=true]') + '?.textContent.includes("1420")');
    await clickLabel(trial, '关闭独立转换');
  } finally {
    window.setSize(...size);
    window.setMinimumSize(...minimum);
  }
  await open('sql');
  await wait('SQL 工作区', '!!' + find('.sql-mode'));
  await clickLabel('.sql-mode', '批量 INSERT');
  await wait('INSERT 来源', '!!' + find('.trial-source'));
  await clickLabel('.trial-source','填入示例');
  await clickLabel('.trial-workspace','生成 INSERT');
  await wait('INSERT 中区分空值和空字符串', find('.trial-output .cm-content') +
    `?.textContent.includes("NULL") && ` + find('.trial-output .cm-content') + `?.textContent.includes("''")`);
  await clickLabel('.trial-workspace .sql-mode','格式化');
  await wait('回到格式化',find('.sql-format')+'.checkVisibility() || '+find('.sql-format .input-card')+'.checkVisibility()');
  await open('http-code');
  await wait('请求表单','!!'+find('.code-builder'));
  await clickLabel('.code-builder','导入 cURL');
  const curl='dialog.curl-dialog';
  await wait('cURL 命令', '!!' + find(curl+' .trial-source'));
  await clickLabel(curl,'填入示例');
  await clickLabel(curl,'生成预览');
  await wait('Fetch 预览',find(curl+' .trial-output .cm-content')+'?.textContent.includes("fetch(")');
  await clickLabel(curl,'Axios');
  await wait('清除旧预览','!'+find(curl+' .trial-output .cm-content'));
  await clickLabel(curl,'生成预览');
  await wait('Axios 预览',find(curl+' .trial-output .cm-content')+'?.textContent.includes("axios.request")');
  await checkCardFooters(curl);
  await clickLabel(curl,'导入到请求表单');
  await wait('导入请求重新生成',find('.output-card .cm-content')+'?.textContent.includes("axios.request")');
  for (const [id, expected] of Object.entries({
    diff: '冲突',
    timestamp: '97200000',
    cron: '2026-11-01T06:30',
    uuid: '-',
    'css-unit': 'clamp(',
    'geo-coordinates': '距离（米）',
  })) {
    await open(id);
    if (id === 'geo-coordinates') {
      await clickLabel('.geo-toolbar', '距离与方位');
      await clickLabel('.geo-toolbar', '示例');
      await js(find('.geo-run-row .run-button') + '.click()');
      await wait('WGS84 距离和初始方位', find('.geo-distance') + '?.innerText.includes(' + JSON.stringify(expected) + ') && ' + find('.geo-distance') + '?.innerText.includes("152.907513")');
      await clickLabel('.geo-copy-actions', '复制结果');
      for (let i = 0; i < 80 && !/初始方位/.test(await clipboard.readText()); i++)
        await new Promise(resolve => setTimeout(resolve, 40));
      assert.match(await clipboard.readText(), /1066799\.077,1066\.799077,152\.907513/);
      console.log('Validated distance and bearing ' + id);
      for (const documentId of ['coord-convert', 'geojson-map']) {
        await open(documentId);
        await require('./geo-documents-smoke.cjs')(window, documentId);
      }
      continue;
    }
    const modal = ({ diff: 'dc-merge', timestamp: 'time-compare', cron: 'cr-preview', uuid: 'v7-dialog', 'css-unit': 'clamp-dialog' })[id];
    const parent = modal ? 'dialog.' + modal + '[open]' : '[data-upgrade="' + id + '"]';
    if (id === 'uuid') {
      await js('{ const el=' + find('select[aria-label="UUID 版本"]') +
        '; el.value="7"; el.dispatchEvent(new Event("change",{bubbles:true})); }');
    }
    if (id === 'css-unit') await clickLabel('.doc-settings', '响应字号 clamp()');
    if (id === 'diff') await clickLabel('.doc-settings', '三方合并');
    if (id === 'timestamp') await clickLabel('.doc-settings', '比较时刻');
    if (id === 'cron') await clickLabel('.rp-commands', '按 IANA 时区预览');
    await wait(id + ' 进阶操作', '!!' + find(parent));
    if (!modal) await js(find(parent) + '.open=true');
    await clickLabel(parent, '填入示例');
    if (id === 'timestamp' || id === 'diff') await checkCardFooters(parent);
    if (id !== 'css-unit') await clickLabel(parent, id === 'uuid' ? '生成 UUID v7' : '运行');
    await wait(
      id + ' 结果',
      find(parent) + '.innerText.includes(' + JSON.stringify(expected) + ') && !!' + find(parent + (id === 'timestamp' ? ' tbody' : id === 'cron' ? ' .cr-hit' : id === 'uuid' ? ' .v7-item' : ' pre')),
    );
    if (id === 'diff') {
      assert.equal(await js(find(parent) + '.innerText.includes("剩余 1 处冲突")'), true);
      await js(find(parent + ' input[type=radio][aria-label="祖先"]') + '.click()');
      await wait(
        '已解决冲突',
        '[...' +
          find(parent) +
          '.querySelectorAll("button")].some(b=>b.textContent==="复制结果"&&!b.disabled)',
      );
      await clickLabel(parent, '复制结果');
      for (let i = 0; i < 80 && !/原文/.test(await clipboard.readText()); i++)
        await new Promise((r) => setTimeout(r, 40));
      assert.match(await clipboard.readText(), /原文/);
      await clickLabel(parent, '关闭三方合并');
    }
    if (id === 'timestamp') {
      await clickLabel(parent, '复制结果');
      for (let i = 0; i < 80 && !/97200000/.test(await clipboard.readText()); i++)
        await new Promise((r) => setTimeout(r, 40));
      assert.match(await clipboard.readText(), /97200000,97200000/);
      await clickLabel(parent, '关闭时刻比较');
    }
    if (id === 'cron') {
      const hits = await js('[...' + find(parent) + '.querySelectorAll(".cr-hit")].map(row => row.innerText)');
      assert.ok(hits.some(row => /01:30:00/.test(row) && /UTC-04:00/.test(row)));
      assert.ok(hits.some(row => /01:30:00/.test(row) && /UTC-05:00/.test(row)));
      await clickLabel(parent, '关闭时区预览');
    }
    if (id === 'uuid') {
      const rows = await js('[...' + find(parent) + '.querySelectorAll(".v7-item code")].map(el=>el.textContent)');
      assert.equal(rows.length, 5);
      assert.ok(rows.every(id => /^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(id)));
      await clickLabel(parent, '关闭 UUID v7');
    }
    if (id === 'css-unit') {
      await clickLabel(parent, '起始宽度');
      await wait('起始字号', find(parent + ' strong') + '?.textContent==="14.00 px"');
      await clickLabel(parent, '结束宽度');
      await wait('结束字号', find(parent + ' strong') + '?.textContent==="22.00 px"');
      await clickLabel(parent, '关闭响应字号');
      await wait('恢复单位换算焦点', 'document.activeElement?.getAttribute("aria-label")==="单位换算"');
    }
    console.log('Validated upgrade ' + id);
  }
  await open('regex');
  await clickLabel('.rp-commands', '正则回归样例');
  let parent = 'dialog.rx-cases[open]';
  await wait('回归样例窗口', '!!' + find(parent));
  await clickLabel(parent, '新增样例');
  await fill(parent + ' textarea', 'dev@example.com');
  await fill(parent + ' label:nth-of-type(2) textarea', 'dev@example.com');
  await wait('自动运行正则样例', find(parent) + '.innerText.includes("通过")');
  await clickLabel(parent, '保存样例');
  await wait('保存结果', find(parent)+'.innerText.includes("样例已保存到本机")');
  await clickLabel(parent, '关闭正则回归样例');
  await fill('.field-pattern input', 'nomatch');
  await clickLabel('.rp-commands', '运行回归');
  await wait('失配即时反馈', find(parent) + '.innerText.includes("失败")');
  await clickLabel(parent, '关闭正则回归样例');
  await open('base64');
  parent = '[data-upgrade=base64]';
  await js(find('button[aria-label="文件与 Base64 / Data URL 互转"]') + '.click()');
  await wait('独立文件任务已打开', '!!'+find(parent));
  await js(
    '{const f=' +
      find(parent + ' input[type=file]') +
      ';const t=new DataTransfer();t.items.add(new File([new Uint8Array([0,255,128])],"example.bin"));f.files=t.files;f.dispatchEvent(new Event("change",{bubbles:true}));}',
  );
  await wait('编码精确保留字节', find(parent + ' textarea') + '.value.endsWith("AP+A")');
  await js(find('button[aria-label="关闭文件互转"]') + '.click()');
  await wait('文件窗口关闭后回到转换任务', '!'+find(parent));
  await open('qr-code');
  await js(find('[data-live-tool=qr-code] button[value=scan]') + '.click()');
  await wait('二维码图片工具已打开', find('[data-file-tool=qr-code]') + '?.checkVisibility()');
  const qr = hostRequire('qrcode-generator')(0, 'M');
  qr.addData('local-qr-check');
  qr.make();
  const bits = Array.from({ length: qr.getModuleCount() }, (_, i) =>
    Array.from({ length: qr.getModuleCount() }, (_, j) => qr.isDark(i, j)),
  );
  await js(
    '(async()=>{const bits=' +
      JSON.stringify(bits) +
      ';const c=document.createElement("canvas");c.width=c.height=(bits.length+8)*6;const ctx=c.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle="black";bits.forEach((r,i)=>r.forEach((v,j)=>{if(v)ctx.fillRect((j+4)*6,(i+4)*6,6,6)}));const dt=new DataTransfer();dt.items.add(new File([await new Promise(r=>c.toBlob(r))],"qr.png",{type:"image/png"}));' +
      find('[data-file-tool=qr-code]') +
      '.dispatchEvent(new ClipboardEvent("paste",{clipboardData:dt,bubbles:true}));})()',
  );
  await wait(
    '二维码图片已载入',
    find('[data-file-tool=qr-code] .qr-original') + ' && !' + find('[data-file-tool=qr-code] button.run-button') + '.disabled',
  );
  await clickLabel('[data-file-tool=qr-code]', '识别二维码');
  await wait('截图解码', find('[data-file-tool=qr-code]') + '.innerText.includes("local-qr-check")');
  await checkDiagram();
  await open('encoding-repair');
  await hostRequire('./analysis-file-smoke.cjs')(window, pane, 'encoding-repair');
  const root = find('[data-file-tool=encoding-repair]');
  await js(
    '{const s=' +
      root +
      '.querySelector("select[aria-label=导出编码]");s.value="gb18030";s.dispatchEvent(new Event("change",{bubbles:true}));}',
  );
  await wait('GB18030 编码副本', root + '.querySelector(".repair-save small")?.textContent.includes("gb18030.txt") && ' +
    root + '.querySelector(".repair-save button.secondary-button:enabled")?.innerText.includes("保存修复后的文本")');
  assert.match(await js(root + '.querySelector(".inspect-result").innerText'), /中文/);

  await open('color-contrast');
  await wait('打开收藏色矩阵', find('.color-matrix summary') + ' !== null');
  await js(find('.color-matrix summary') + '.click()');
  for (const color of ['#000000', '#FFFFFF']) {
    await fill('.color-value-input', color);
    await clickLabel('.color-workbench', '收藏主颜色');
  }
  const blackOnWhite = find('.contrast-matrix td[title="文字 #000000 / 背景 #FFFFFF"]');
  await wait('黑白收藏色 WCAG',
    blackOnWhite + '?.querySelector("strong")?.textContent === "21.00 : 1" && ' +
    blackOnWhite + '?.querySelector(".color-verdict")?.textContent === "AAA"');
  await js(blackOnWhite + '.click()');
  await wait('矩阵标明文字与背景', find('.color-matrix-readout') +
    '?.textContent.includes("文字 #000000") && ' + find('.color-matrix-readout') + '?.textContent.includes("背景 #FFFFFF")');
  for (const single of [true, false]) {
    await js(find('.color-matrix-panel input[type=checkbox]') + '.click()');
    await wait('单色对照和矩阵保留焦点', find('.color-matrix-panel input[type=checkbox]') + '.checked === ' + single +
      ' && document.activeElement === ' + blackOnWhite);
  }

  await open('hash');
  await wait('摘要来源已就绪', '!!' + find('.doc-settings [aria-label="摘要来源"] button[value=files]'));
  await clickLabel('.doc-settings', '文件与清单');
  await clickLabel('.checksum-work', '文件校验与清单核对');
  await wait('打开文件校验', find('.checksum-panel[open]') + '!==null');
  async function directory(map) {
    await js(
      '(' +
        ((s, map) => {
          const field = document.querySelector(s),
            dt = new DataTransfer();
          for (const [path, text] of Object.entries(map)) {
            const f = new File([text], path.split('/').at(-1));
            Object.defineProperty(f, 'webkitRelativePath', { value: 'root/' + path });
            dt.items.add(f);
          }
          field.files = dt.files;
          field.dispatchEvent(new Event('change', { bubbles: true }));
        }).toString() +
        ')(' +
        JSON.stringify(pane + ' input[webkitdirectory]') +
        ',' +
        JSON.stringify(map) +
        ')',
    );
  }
  await directory({ 'a/x.txt': 'one', 'b/x.txt': 'two' });
  await wait('目录相对路径', find('.checksum-panel') + '.innerText.includes("b/x.txt")');
  await clickLabel('.checksum-panel', '将当前目录设为对照基准');
  await directory({ 'a/x.txt': 'changed', 'c/x.txt': 'new' });
  await wait(
    '目录增删改',
    ['清单不一致', '清单未列出', '缺少文件 · b/x.txt']
      .map((t) => find('.checksum-panel') + '.innerText.includes(' + JSON.stringify(t) + ')')
      .join('&&'),
  );

  await clickLabel('.checksum-panel', '返回清单');
  await open('json');
  const library = '.recipe-panel';
  await js(
    'localStorage.setItem("devkit:recipe:历史流程", JSON.stringify([{tool:"json",options:{mode:"format",indent:"2"}},{tool:"base64",options:{mode:"encode"}}]))',
  );
  await wait('工具处理流程入口','!!' + find('.recipe-trigger'));
  await js(find('.recipe-trigger') + '.click()');
  await wait('配方加载', find('.recipe-actions') + '!==null && ' +
    find('.recipe-library select') + '?.textContent.includes("历史流程")');
  await js(
    '{const s=' +
      find('.recipe-library select') +
      ';s.value="历史流程";s.dispatchEvent(new Event("change",{bubbles:true}));}',
  );
  await wait(
    '旧格式配方迁移',
    'document.querySelectorAll(' + JSON.stringify(pane + ' .recipe-steps > button') + ').length===2',
  );
  await clickLabel(library,'流程回归样例');
  await clickLabel(library, '新增样例');
  await fill('.recipe-pair label textarea', '{}');
  await fill('.recipe-pair label:nth-of-type(2) textarea', 'e30=');
  await clickLabel(library, '新增样例');
  await fill('.recipe-pair label textarea', 'invalid');
  await fill('.recipe-pair label:nth-of-type(2) textarea', '{}');
  await clickLabel(library,'返回流程');
  await fill('.recipe-save input', '回归检查');
  await clickLabel(library, '保存流程');
  await wait('保存两条回归样例', find('.recipe-actions [role=status]') +
    '?.textContent.includes("已保存「回归检查」· 2 条样例")');
  await js(
    '{const s=' +
      find('.recipe-library select') +
      ';s.value="回归检查";s.dispatchEvent(new Event("change",{bubbles:true}));}',
  );
  await clickLabel(library,'流程回归样例');
  await clickLabel(library, '运行全部样例');
  await wait(
    '配方通过与指定步骤失败',
    find('.recipe-panel footer [role=status]') +
      '.textContent.includes("通过") && ' +
      find('.recipe-samples .recipe-step [role=status]') +
      '?.textContent.includes("样例 2 · 步骤 1")',
  );

  console.log(
    'Verified merge selections, typed data conversion, two DST folds, regression cases, binary and QR inputs, and offline rendering.',
  );
};
