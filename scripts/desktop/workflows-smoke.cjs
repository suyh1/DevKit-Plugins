const {hostRequire} = require('./harness.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

module.exports = async function workflowsSmoke(window, output) {
  window.webContents.setBackgroundThrottling(false);
  const js = code => window.webContents.executeJavaScript(code, true).catch(error => {
    throw Error('工具交互失败 ' + code.slice(0,160), { cause:error });
  });
  const pane = '.task-pane:not([hidden])';
  async function wait(expression, attempts = 120) {
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (await js(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    console.error(await js(`JSON.stringify({focus:document.hasFocus(),status:document.querySelector('${pane} .task-status, ${pane} .color-status')?.textContent, error:document.querySelector('${pane} .task-error')?.textContent,tool:document.querySelector('${pane} h1')?.textContent})`));
    await fs.writeFile(path.join(output, 'workflow-failure.png'), (await window.webContents.capturePage()).toPNG());
    throw new Error(`Workflow condition not met: ${expression}`);
  }
  const fill = async (selector, value) => {
    await js(`{ const input = document.querySelector(${JSON.stringify(selector)}); const type = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(type.prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', {bubbles:true})); }`);
  };
  await js('[...document.querySelectorAll(".tab-close")].forEach(button => button.click())');
  await wait('document.querySelectorAll(".task-tab").length === 0');
  const size = window.getSize(), minimum = window.getMinimumSize();
  window.setMinimumSize(360, 600);
  window.setSize(1440, 1000);
  const { catalog, openTool } = hostRequire('./navigation-helpers.cjs')(window);
  const registry = await catalog();
  assert.ok(registry.some(tool => tool.id === 'code-format'), 'The formatter keeps its original tool entry');
  const report = [];
  const audit = hostRequire('./interaction-audit-smoke.cjs')(window, output);
  const codeCopy = 'button[data-copy-document="output"]';
  const chooseView = async label => {
    const control = `[...document.querySelectorAll('${pane} button')].find(button=>button.checkVisibility()&&button.textContent.trim()===${JSON.stringify(label)})`;
    await wait(`!!${control}`);
    await js(`${control}.click()`);
  };
  const sqlBody = output => {
    assert.match(output, /^-- 方言转换：/u);
    const separator = output.indexOf('\n\n');
    assert.ok(separator > 0);
    return output.slice(separator + 2);
  };
  const workflows = {
    'sql-dialect': {
      copySelector: codeCopy,
      copiedText: sqlBody,
      async verifyExtraExport(output) {
        const notes = `document.querySelector('${pane} .sql-notes input')`;
        assert.equal(await js(`${notes}.checked`), true);
        await js(`${notes}.click()`);
        await wait(`!${notes}.checked`);
        const file = await hostRequire('./smoke-ipc.cjs').saveCase(window, 'uncommented', () =>
          js(`document.querySelector('${pane} button[title="导出结果文件"]').click()`));
        assert.equal(await fs.readFile(file, 'utf8'), sqlBody(output));
        await js(`${notes}.click()`);
      },
    },
    'mermaid-diagram': {
      copySelector: codeCopy, exportSelector: 'button.mm-export',
      beforeCopy: () => chooseView('查看 SVG'), beforeExport: () => chooseView('返回图表'),
    },
    'svg-optimize': {
      copySelector: codeCopy, exportSelector: 'button.svo-download',
      beforeCopy: () => js(`document.querySelector('${pane} button[aria-label="核对优化后源码"]').click()`),
    },
  };
  const startId = process.env.DEVKIT_TEST_WORKFLOW_START;
  const first = startId ? registry.findIndex(entry => entry.id === startId) : 0;
  assert.ok(first >= 0, 'Unknown workflow start tool: ' + startId);
  if (first) console.log('Checking workflows from ' + startId + ' (entry ' + (first + 1) + ' of ' + registry.length + ')');
  for (const { name, id: entryId } of registry.slice(first)) {
    console.log(`Checking workflow UI: ${name}`);
    await openTool(name);
    await wait(`document.querySelector('${pane} h1')?.textContent === ${JSON.stringify(name)}`);
    const id = await js(`document.querySelector('${pane} [data-tool]')?.dataset.tool`);
    const localFiles = ['file-join', 'pdf-pages', 'screenshot-ocr'].includes(entryId);
    if (localFiles || Object.hasOwn(reviewChecks, entryId)) {
      const args = { id:entryId, name, window, js, wait, fill, pane, output };
      const interaction = localFiles ? await localFileWorkflow(args) : await reviewWorkflow(args);
      // Replay the same real file import, edge cases, native save and reopen
      // checks as the install/disable/enable suite, after the sample workflow.
      await require('../offline-tools-smoke.cjs')({
        window, pane, id:entryId, js, waitFor:condition => wait(condition, localFiles ? 1200 : 400),
        saveCase:hostRequire('./smoke-ipc.cjs').saveCase,
      });
      report.push({ name, id:entryId, workflow:localFiles ? 'plugin-files' : 'plugin-review', status:'success', interaction });
    } else if (id) {
      await wait(`!!document.querySelector('${pane} .run-button')`);
      await require('./select-example.cjs')(window, { optional: true });
      if (id === 'hmac') await fill(`${pane} .field-key input`, 'key');
      await js(`document.querySelector('${pane} .run-button').click()`);
      await wait(`!!document.querySelector('${pane} .status-success')`, id === 'mermaid-diagram' ? 440 : 120);
      if (id === 'geo-coordinates') await require('./geography-smoke.cjs')(window, output);
      if (id === 'json') {
        await wait(`getComputedStyle(document.querySelector('${pane} .input-card')).display === 'none'`);
        await js(`document.querySelector('${pane} .output-card .document-tabs button[value=input]').click()`);
        await wait(`getComputedStyle(document.querySelector('${pane} .output-card')).display === 'none'`);
        await js(`document.querySelector('${pane} .input-card .document-tabs button[value=output]').click()`);
        await wait(`document.querySelector('${pane} .output-card').checkVisibility()`);
      }
      if (id === 'chmod') {
        await js(`document.querySelector('${pane} input[aria-label="所有者读取"]').click()`);
        await wait(`!!document.querySelector('${pane} .status-stale')`);
        assert.equal(await js(`!!document.querySelector('${pane} .result-preview')`), false);
        await js(`document.querySelector('${pane} .run-button').click()`);
        await wait(`!!document.querySelector('${pane} .status-success')`);
        assert.equal(await js(`document.querySelector('${pane} .perm-result strong').textContent`), '4355');
      }
      if (id === 'hash') {
        const digest = await js(`document.querySelector('${pane} .digest-value').textContent`);
        await fill(`${pane} input[aria-label="待核对摘要或签名"]`, digest.toUpperCase());
        await wait(`document.querySelector('${pane} .digest-result')?.textContent.includes('完全一致')`);
        await fill(`${pane} input[aria-label="待核对摘要或签名"]`, 'bad');
        await wait(`document.querySelector('${pane} .digest-result')?.textContent.includes('长度不符，应为 ${digest.length} 个字符。')`);
        const different = (digest[0] === '0' ? '1' : '0') + digest.slice(1);
        await fill(`${pane} input[aria-label="待核对摘要或签名"]`, different);
        await wait(`document.querySelector('${pane} .digest-result')?.textContent.includes('值不一致')`);
      }
      if (id === 'ulid') {
        await js(`document.querySelector('${pane} .field-mode button[value=parse]').click()`);
        await wait(`!!document.querySelector('${pane} .field-mode button[value=parse][aria-pressed=true]') && !!document.querySelector('${pane} .input-card .cm-content')`);
        await js(`document.querySelector('${pane} .run-button').click()`);
        await wait(`!!document.querySelector('${pane} .status-success')`);
        await wait(`!!document.querySelector('${pane} .ulid-results')`);
      }
      if (id === 'http-code') {
        // Real editor input followed by a form edit must not round or rewrite an untouched body.
        const config = '{"method":"POST","url":"https://example.com","body":{"id":9007199254740993,"value":1.2300e+2}}';
        window.show(); window.focus(); window.webContents.focus();
        await js(`document.querySelectorAll('${pane} .request-input-tabs button')[1].click()`);
        await wait(`!!document.querySelector('${pane} .input-card .cm-content')`);
        await js(`document.querySelector('${pane} .input-card .cm-content').focus()`);
        window.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'A', modifiers: [process.platform === 'darwin' ? 'meta' : 'control'] });
        window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'A', modifiers: [process.platform === 'darwin' ? 'meta' : 'control'] });
        await wait(`getSelection()?.toString().replace(/\\r|\\n/g,'') === document.querySelector('${pane} .input-card .cm-content')?.textContent.replace(/\\r|\\n/g,'')`);
        await window.webContents.insertText(config);
        await wait(`document.querySelector('${pane} .input-card .cm-content')?.textContent===${JSON.stringify(config)}`);
        await js(`document.querySelector('${pane} .request-input-tabs button').click()`);
        await wait(`!!document.querySelector('${pane} input[aria-label="请求 URL"]')`);
        await fill(`${pane} input[aria-label="请求 URL"]`, 'https://example.com/edited');
        await js(`document.querySelector('${pane} .run-button').click()`);
        await wait(`!!document.querySelector('${pane} .status-success')`);
        await wait(`document.querySelector('${pane} .output-card .cm-content')?.textContent.includes('/edited')`);
        await js(`document.querySelectorAll('${pane} .request-input-tabs button')[1].click()`);
        await wait(`document.querySelector('${pane} .input-card .cm-content')?.textContent.includes('/edited')`);
        assert.ok(await js(`document.querySelector('${pane} .input-card .cm-content').textContent.includes('9007199254740993')`));
        assert.ok(await js(`document.querySelector('${pane} .input-card .cm-content').textContent.includes('1.2300e+2')`));
        await js(`document.querySelector('${pane} .request-input-tabs button').click()`);
      }
      const interaction = id === 'geo-coordinates' ? { dedicatedGeographyFlow: true } : await audit(id, workflows[id]);
      report.push({ name, id, workflow: await js(`document.querySelector('${pane} .text-workbench').className`), status: 'success', interaction });
      await js(`document.querySelector('button[aria-label="关闭通知"]')?.click()`);
      for (const theme of ['light', 'dark']) {
        await js(`document.documentElement.dataset.theme = '${theme}'`);
        await js('new Promise(resolve => setTimeout(resolve, 250))');
        if (['json', 'diff', 'ipv4', 'chmod', 'cron', 'hash', 'password', 'jwt', 'http-status', 'text-stats', 'http-code', 'json-csv'].includes(id)) {
          await fs.writeFile(path.join(output, `workflow-${id}-${theme}.png`), (await window.webContents.capturePage()).toPNG());
        }
        for (const width of [1440, 1024, 768, 375]) {
          window.setSize(width, 1000);
          await js('new Promise(resolve => setTimeout(resolve, 50))');
          assert.equal(await js('document.documentElement.scrollWidth <= window.innerWidth'), true, `${name} ${theme} ${width}: horizontal overflow`);
        }
        if (['chmod', 'cron', 'http-code', 'json-csv'].includes(id)) await fs.writeFile(path.join(output, `workflow-${id}-${theme}-narrow.png`), (await window.webContents.capturePage()).toPNG());
        window.setSize(1440, 1000);
      }
    } else if (await js(`!!document.querySelector('${pane} > [data-file-tool]')`)) {
      const fileId=await js(`document.querySelector('${pane} > [data-file-tool]').dataset.fileTool`);
      await hostRequire('./analysis-file-smoke.cjs')(window,pane,fileId);
      report.push({name,id:fileId,status:'verified',workflow:'file'});
    } else if (await js(`!!document.querySelector('${pane} [data-live-tool]')`)) {
      const liveId = await js(`document.querySelector('${pane} [data-live-tool]').dataset.liveTool`);
      await hostRequire('./basic-tools-smoke.cjs').live(window, liveId, output);
      report.push({ name, id: liveId, status: 'verified', workflow: 'live' });
    } else {
      await wait(`!!document.querySelector('${pane} .color-workbench .color-control-panel .color-value-input')`);
      const original = 'rgba(10, 20, 30, 0.5)';
      const primary = `${pane} .color-control-panel .color-value-input`;
      await fill(primary, original);
      assert.equal(await js(`document.querySelector(${JSON.stringify(primary)}).value`), original);
      if (await js(`!!document.querySelector('${pane} .color-secondary-button') && [...document.querySelectorAll('${pane} .color-secondary-button')].some(b=>b.textContent==='交换颜色')`)) {
        const secondary = await js(`document.querySelectorAll('${pane} .color-control-panel .color-value-input')[1].value`);
        for (let n=0;n<2;n++) await js(`[...document.querySelectorAll('${pane} .color-secondary-button')].find(b=>b.textContent==='交换颜色').click()`);
        assert.equal(await js(`document.querySelector(${JSON.stringify(primary)}).value`), original);
        assert.equal(await js(`document.querySelectorAll('${pane} .color-control-panel .color-value-input')[1].value`), secondary);
      }
      if (name === '取色器') {
        await js(`[...document.querySelectorAll('${pane} button')].find(b=>b.textContent==='示例图片').click()`);
        await js(`[...document.querySelectorAll('${pane} button')].find(b=>b.textContent==='取此像素').click()`);
        assert.equal(await js(`document.querySelector(${JSON.stringify(primary)}).value`), '#147D64');
        await fill(pane + ' [aria-label="像素 X 坐标"]', '400');
        await wait(`document.querySelector('${pane} .color-image-meta code')?.textContent === '#FF966C'`);
        assert.equal(await js(`document.querySelector(${JSON.stringify(primary)}).value`), '#147D64');
        await fill(primary, '#FF000080');
        await fill(pane + ' .color-control-panel input[type=color]', '#00ff00');
        await wait(`document.querySelector(${JSON.stringify(primary)}).value === 'rgb(0 255 0 / 50.2%)'`);
        await fill(primary, original);
      }
      const { clipboard } = require('electron');
      window.show(); window.focus(); window.webContents.focus();
      await wait('document.hasFocus()');
      await clipboard.clear();
      if (await js(`!!document.querySelector('${pane} .color-formats button')`)) {
        const visible = await js(`document.querySelector('${pane} .color-formats button code').textContent`);
        await js(`document.querySelector('${pane} .color-formats button').click()`);
        await wait(`document.querySelector('${pane} .color-status').textContent.includes('已复制')`);
        assert.equal(await clipboard.readText(), visible);
      } else if (await js(`!!document.querySelector('${pane} .color-export button')`)) {
        await js(`document.querySelector('${pane} .color-export button').click()`);
        await wait(`document.querySelector('${pane} .color-status').textContent.includes('已复制')`);
        if (entryId === 'color-mix') {
          const active = await js(`document.querySelector('${pane} .color-mixed[data-current=true] code').textContent`);
          assert.equal(await clipboard.readText(), active);
        } else assert.ok((await clipboard.readText()).length > 10);
      } else {
        assert.ok(await js(`Number.parseFloat(document.querySelector('${pane} .color-ratio strong').textContent)>1`));
      }
      assert.equal(await js(`document.querySelector(${JSON.stringify(primary)}).value`), original, `${name}: output actions preserve input`);
      await fill(primary, 'invalid-color');
      assert.equal(await js(`!!document.querySelector('${pane} .color-error')`), true);
      assert.equal(await js(`!!document.querySelector('${pane} .color-formats button')`), false);
      assert.equal(await js(`!!document.querySelector('${pane} .color-export button')`), false);
      await fill(primary, original);
      report.push({ name, id: entryId, workflow: 'color', status: 'verified', interaction: { inputPreserved: true, actualCopyOrContrast: true, invalidatedResults: true, imagePixel: name === '取色器' } });
    }
    await js('document.querySelector(".task-tab.selected .tab-close").click()');
    await wait('document.querySelectorAll(".task-tab").length === 0');
  }
  await js("document.documentElement.dataset.theme = 'light'");
  window.setSize(...size); window.setMinimumSize(...minimum);
  await fs.writeFile(path.join(output, 'workflow-report.json'), JSON.stringify(report, null, 2));
  assert.equal(report.length, registry.length - first);
  console.log(first ? 'Checked ' + report.length + ' of ' + registry.length + ' tool UIs, starting at ' + startId
    : `All ${report.length} tool UIs checked.`);
};

// Plugin-owned review screens have a source textarea, result summary and dedicated controls.
// Do not infer the workflow from a missing text editor: an unknown UI must still fail the audit.
const reviewChecks = {
  'json-query': (out) => assert.deepEqual(out, ['001']),
  'xml-json': (out) => {
    assert.ok(Array.isArray(out));
    for (const value of ['urn:shop','x:id','001','002','note']) assert.ok(JSON.stringify(out).includes(value), value);
  },
  'ipv6-range': out => {
    assert.equal(out.rows.length, 3);
    assert.equal(out.rows[1][7], (1n << 128n).toString());
    assert.equal(out.rows[2][3], 'eth0');
  },
  'quartz-preview': out => {
    assert.equal(out.rows.length, 10);
    assert.ok(out.rows.every((r,i)=>Number.isFinite(r[2]) && (!i || r[2]>out.rows[i-1][2])));
  },
  'log-patterns': out => {
    assert.equal(out.rows.length, 2);
    assert.equal(out.counts['新增'], 1);
    assert.equal(out.counts['消失'], 1);
  },
  'trace-view': out => {
    assert.equal(out.timelines.length,1);
    assert.deepEqual(out.timelines[0].spans.map(s=>s.op), ['POST orders','validate']);
    assert.equal(out.timelines[0].spans[0].self,4800);
    assert.equal(out.timelines[0].spans[1].offset,900);
  },
  'openapi-check': out => {
    assert.equal(out.openapi,'3.1.0');
    assert.ok(out.diagnostics.some(d=>JSON.stringify(d).includes('RESP002')));
  },
  'graphql-check': out => {
    assert.equal(out.summary,'操作与本地类型定义匹配');
    assert.deepEqual(out.rows,[]);
  },
  'xsd-check': out => {
    assert.equal(out.summary,'XML 符合本地 XSD');
    assert.deepEqual(out.rows,[]);
  },
  'rename-preview': out => {
    assert.equal(out.summary,'2 项预演 · 0 项写入');
    assert.deepEqual(out.rows.map(r=>r.slice(0,2)),[['照片 1.jpg','旅行 1.jpg'],['照片 2.jpg','旅行 2.jpg']]);
  },
  'table-cluster': text => assert.equal(text, '城市,编号\n上海,001\n上海,1\nＳＨ,2\nsh,3'),
};

async function reviewWorkflow({id, name, window, js, wait, fill, pane, output}) {
  const d = require('../../plugins/' + id + '/plugin.json').desktop[0];
  assert.equal(d.id,id);
  assert.equal(d.name,name);
  const source = pane + ' textarea[aria-label=' + JSON.stringify(d.input) + ']';
  const read = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
  const current = read(source);
  const status = read(pane + ' .status-success');
  const action = (label, selector = 'button') =>
    '[...document.querySelectorAll(' + JSON.stringify(pane+' '+selector) + ')].find(b=>b.textContent.trim().startsWith(' +
    JSON.stringify(label)+') && b.checkVisibility({visibilityProperty:true}))';
  const click = async (label,selector) => {
    const ref = action(label,selector);
    await wait(ref + ' && !' + ref + '.matches(":disabled")');
    await js('(()=>{const node='+ref+';node.scrollIntoView({block:"nearest"});node.focus();node.click()})()');
  };
  const sample = async () => {
    await click(id==='json-query'?'载入示例数据':'示例','.editor-footer button');
    await wait(current+'?.value === '+JSON.stringify(d.sample));
    if (d.analysis?.second) {
      const other = read(pane+' textarea[aria-label='+JSON.stringify(d.analysis.second)+']');
      await wait(other+'?.value === '+JSON.stringify(d.defaults.target));
    }
  };
  const run = async () => {
    await click(id === 'xml-json' ? '转为 JSON' : d.action,'.run-button');
    await wait(status + '?.innerText.trim().length > 0', id === 'xsd-check' ? 400 : 150);
    assert.equal(await js(current+'.value'),d.sample,id+' retains the source while running');
  };
  await sample();
  await run();
  const {saveCase} = hostRequire('./smoke-ipc.cjs');
  const clustered = id === 'table-cluster';
  if (clustered) {
    assert.ok(await js(action('另存清洗副本')+'.disabled'));
    assert.ok(await js(action('另存映射')+'.disabled'));
    await click('01','.cluster-queue button');
    await click('确认并下一组');
    await wait(read(pane)+'.innerText.includes("已确认 1 / 2 组")');
    await wait('document.activeElement==='+read(pane+' .cluster-choices :checked'));
  }
  const saveLabel = clustered ? '另存清洗副本' : id === 'xsd-check' ? '另存 JSON · ' : id === 'xml-json' ? '另存 JSON' : '另存完整结果';
  const copyLabel = id === 'xsd-check' ? '复制报告 · ' : id === 'xml-json' ? '复制完整 JSON' : '复制完整结果';
  const file = await saveCase(window, 'review-'+id, () => click(saveLabel));
  const saved = (await fs.readFile(file,'utf8')).replace(/\r\n/g,'\n');
  reviewChecks[id](clustered ? saved : JSON.parse(saved));
  if (clustered) {
    await click('01','.cluster-queue button');
    // Open the source before the next frame can run a stale group-focus callback.
    await js(`(async () => {
      const keep = ${action('保留原文')};
      keep.focus();
      keep.click();
      await Promise.resolve();
      const edit = ${current}.closest('.dk-source').querySelector('.dk-show');
      edit.focus();
      edit.click();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    })()`);
    assert.ok(await js(current+'.checkVisibility() && document.activeElement==='+current));
    await js(current+'.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))');
    await wait('!'+current+'.checkVisibility()');
    await wait(action(saveLabel)+'.disabled');
    assert.ok(await js(action('另存映射')+'.disabled'));
  } else {
    const {clipboard} = require('electron');
    window.show(); window.focus(); window.webContents.focus();
    await wait('document.hasFocus()');
    await clipboard.clear();
    await click(copyLabel);
    await wait('document.querySelector(".app-toast")?.textContent.includes("已复制")');
    assert.equal((await clipboard.readText()).replace(/\r\n/g,'\n'),saved,id+' whole export matches clipboard');
  }
  if (id === 'json-query') {
    await click('常用表达式','summary');
    await click('只取编号');
    await wait('!'+status+' && !'+action(saveLabel));
    await run();
    await click('源码');
    await wait(read(pane+' pre')+'?.textContent.includes("002")');
    assert.deepEqual(JSON.parse(await js(read(pane+' pre')+'.textContent')),['001','002']);
    // File import retains user options. Restore the query used by the next
    // real-file workflow after testing the alternative projection.
    const expression=pane+' input[aria-label='+JSON.stringify(d.fields[0].label)+']';
    await fill(expression,d.defaults.expression);
    await wait(read(expression)+'.value==='+JSON.stringify(d.defaults.expression)+' && !'+status);
  }
  // Compact previews keep the textarea mounted. Exercise its actual edit
  // action and keyboard return before mutating the source.
  const showSource = async () => {
    if (await js(current+'.checkVisibility()')) return;
    const trigger = current+'.closest(".dk-source").querySelector(".dk-show")';
    await wait(trigger+'?.checkVisibility()');
    await js(trigger+'.focus();'+trigger+'.click()');
    await wait(current+'.checkVisibility() && document.activeElement==='+current);
    return trigger;
  };
  const trigger = await showSource();
  if (trigger) {
    await js(current+'.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))');
    await wait('document.activeElement==='+trigger+' && !'+current+'.checkVisibility()');
    await showSource();
  }
  await fill(source,d.sample+'\nchanged');
  await wait('!'+status+' && !'+action(saveLabel)+' && !'+action(copyLabel));
  await sample();
  await run();
  await wait('!!'+action(saveLabel));
  await showSource();
  await pluginLayout({id,name,window,js,pane,output,current,status,read});
  return {inputPreserved:true,actualSave:true,clipboardChecked:!clustered,manualSelection:clustered,invalidatedResults:true,reran:true};
}

async function localFileWorkflow({id,name,window,js,wait,pane,output}) {
  const d = require('../../plugins/' + id + '/plugin.json').desktop[0];
  assert.equal(d.id,id);
  assert.equal(d.name,name);
  const read = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
  const current = read(pane+' input[type=file]');
  const status = read(pane+' [role=status].status-success');
  const sample = read(pane+' .editor-footer button');
  const run = read(pane+' .run-button');
  await wait(sample+'?.checkVisibility() && !'+sample+'.disabled');
  assert.equal(await js(sample+'.innerText.trim()'),'示例');
  await js(sample+'.click()');
  await wait(read(pane+' .status-idle')+'?.textContent==="已载入本地示例"');
  await wait(run+'?.checkVisibility() && !'+run+'.disabled');
  assert.equal(await js(run+'.textContent.trim()'),d.action);
  await js(run+'.click()');
  await wait(status+'?.innerText.trim().length > 0',1200);
  await pluginLayout({id,name,window,js,pane,output,current,status,read});
  return {localSample:true, fileImport:true, actualSave:true, reopened:true};
}

async function pluginLayout({id,name,window,js,pane,output,current,status,read}) {
  await js('document.querySelector(\'button[aria-label="关闭通知"]\')?.click()');
  for (const theme of ['light','dark']) {
    await js('document.documentElement.dataset.theme = '+JSON.stringify(theme));
    for (const width of [1440,1024,768,375]) {
      window.setSize(width,1000);
      await js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,50))))');
      assert.ok(await js('document.documentElement.scrollWidth <= innerWidth && '+current+
        '.checkVisibility() && '+status+'.checkVisibility() && '+read(pane+' .run-button')+'.checkVisibility()'),
        name+' '+theme+' '+width+'px review layout');
      if (id === 'log-patterns' || id === 'ipv6-range') {
        const activeWidth = current+'.closest(".dk-source").getBoundingClientRect().width';
        const available = current+'.closest(".dk-content").clientWidth';
        const ratio = id === 'ipv6-range' && await js(available+' > 980') ? .5 : .9;
        assert.ok(await js(activeWidth+' >= '+available+' * '+ratio),name+' '+width+'px expanded source fits its column');
      }
      if (['json-query','pdf-pages','screenshot-ocr','file-join'].includes(id) && [1440,375].includes(width)) {
        await fs.writeFile(path.join(output,'workflow-'+id+'-'+theme+'-'+width+'.png'),(await window.webContents.capturePage()).toPNG());
      }
    }
  }
  window.setSize(1440,1000);
}
