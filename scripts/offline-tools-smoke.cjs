const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

// These custom workbenches use the public plugin SDK, with no data-file-tool
// host. Run after the existing sample and disable/enable checks. Use generated
// documents, browser File objects and an isolated save dialog on every OS.
const sources = {
  'openapi-check': [
    ['订单.yaml', "openapi: 3.1.0\ninfo: {title: Order, version: '1'}\npaths:\n  /orders/{id}:\n    get:\n      operationId: fetch\n      responses: {'200': {description: ok}}\n  /orders:\n    get:\n      operationId: fetch\n      responses: {'200': {description: ok}}"],
  ],
  'table-cluster': [['公司.csv', '公司,编号\nＡ公司,001\nA公司,1']],
  'json-query': [['订单.json', '[{"id":"001","price":3},{"id":"007","price":26}]']],
  'quartz-preview': [['月末.txt', '0 0 10 L * ?']],
  'xsd-check': [
    ['订单.xml', '<order>abc</order>'],
    ['订单.xsd', '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="order" type="xs:integer"/></xs:schema>'],
  ],
  'ipv6-range': [['网段.txt', '2001:db8::/127\n1::2::3']],
  'graphql-check': [
    ['请求.graphql', 'query Orders { missing }'],
    ['类型.graphql', 'type Query { orders: String }'],
  ],
  'trace-view': [['调用链.json', JSON.stringify({ data: [{
    traceID: 'abc', processes: { p: { serviceName: '订单中心' } },
    spans: Array.from({ length: 51 }, (_, i) => ({
      spanID: String(i + 1), processID: 'p', operationName: '查单' + i, startTime: 100 + i * 5, duration: 2,
    })),
  }] })]],
  'log-patterns': [
    ['发布前.log', 'ERROR HTTP 401 token=sample-before\n    at org.site.Test(Test.java:4)'],
    ['发布后.log', 'ERROR HTTP 403 token=sample-after'],
  ],
  'xml-json': [['商品.xml', '<item id="001">前<qty>2</qty><!--核对-->后</item>']],
};

module.exports = async ({ window, pane, id, js, waitFor, saveCase }) => {
  if (!Object.hasOwn(sources, id) && !['file-join', 'rename-preview', 'pdf-pages', 'screenshot-ocr'].includes(id)) return;
  const root = 'document.querySelector(' + JSON.stringify(pane) + ')';
  const all = selector => '[...' + root + '.querySelectorAll(' + JSON.stringify(selector) + ')]';
  const text = root + '.innerText';
  const has = value => waitFor(text + '.includes(' + JSON.stringify(value) + ')');
  const button = label => all('button') + '.find(b=>b.textContent.trim()===' + JSON.stringify(label) + ')';
  const click = label => js(button(label) + '.click()');
  const status = state => all('.status-' + state) + '.length > 0';
  const run = async (label, expected = 'success') => {
    if (label) await click(label);
    else await js(all('.run-button') + '[0].click()');
    await waitFor(status(expected));
  };
  const setField = async (selector, index, value) => {
    const node = all(selector) + '[' + index + ']';
    await js('(' + ((el, value) => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value);
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    }).toString() + ')(' + node + ',' + JSON.stringify(value) + ')');
    await waitFor(node + '.value===' + JSON.stringify(value));
  };
  async function choose(index, files, multiple = false) {
    const node = all(multiple ? 'input[type=file][multiple]' : 'input[type=file]') + '[' + index + ']';
    const data = files.map(([name, bytes, type]) => [name, Buffer.from(bytes).toString('base64'), type || 'text/plain']);
    await js('(' + ((input, files) => {
      const selection = new DataTransfer();
      for (const [name, encoded, type] of files) {
        const bytes = Uint8Array.from(atob(encoded), value => value.charCodeAt(0));
        selection.items.add(new File([bytes], name, { type }));
      }
      input.files = selection.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }).toString() + ')(' + node + ',' + JSON.stringify(data) + ')');
  }
  // Text and Blob exports both use the desktop save IPC. Check the actual
  // receipt, the filename suggested to the dialog, then reopen its contents.
  const save = async (label, filename) => {
    const file = await saveCase(window, id, () => click(label));
    if (filename) assert.equal(path.basename(file), filename);
    await has(file);
    return fs.readFile(file, filename ? undefined : 'utf8');
  };
  const binary = name => save('另存 ' + name, name);
  const plain = 'input:not([type]),input[type=text]';
  const upload = async (index, file) => {
    await choose(index, [file]);
    await waitFor(all('textarea') + '[' + index + ']?.value===' + JSON.stringify(file[1]));
    await waitFor(status('idle') + ' || ' + status('stale'));
  };
  try {
    if (sources[id]) {
      for (const [i, file] of sources[id].entries()) await upload(i, file);
      if (id === 'quartz-preview') {
        await setField(plain, 0, 'Asia/Shanghai');
        await setField(plain, 1, '2024-02-01T00:00:00');
      }
      await run();
    }
    switch (id) {
      case 'openapi-check': {
        await has('OP001');
        await has('PATH002');
        const report = JSON.parse(await save('另存完整结果 .json'));
        const problem = report.diagnostics.find(d => d.ruleId === 'OP001');
        assert.equal(problem.line, 10);
        await click('第 10 行');
        await waitFor('document.activeElement.matches("textarea") && document.activeElement.value.slice(document.activeElement.selectionStart,document.activeElement.selectionEnd).includes("operationId: fetch")');
        break;
      }
      case 'table-cluster': {
        await has('1 组候选');
        await js(all('.cluster-queue button') + '[0].click()');
        await waitFor('!!' + button('归并到此值'));
        await click('归并到此值');
        await has('已确认 1 / 1 组');
        const copy = await save('另存清洗副本 .csv');
        assert.deepEqual(copy.trim().split(/\r?\n/), ['公司,编号', 'Ａ公司,001', 'Ａ公司,1']);
        assert.match(await save('另存映射 .csv'), /A公司,Ａ公司/);
        break;
      }
      case 'json-query': {
        assert.deepEqual(JSON.parse(await save('另存完整结果 .json')), ['007']);
        break;
      }
      case 'quartz-preview': {
        await has('2024-02-29 10:00:00');
        await js(all('summary') + '[0].click()');
        await has('本月最后一天');
        break;
      }
      case 'xsd-check': {
        await has('XML 未通过校验');
        await upload(0, ['修正.xml', '<order>21</order>']);
        await run();
        await has('XML 符合本地 XSD');
        break;
      }
      case 'ipv6-range': {
        await has('1 行需修正');
        await click('第 2 行');
        await waitFor('document.activeElement.matches("textarea") && document.activeElement.value.slice(document.activeElement.selectionStart,document.activeElement.selectionEnd)==="1::2::3"');
        break;
      }
      case 'graphql-check': {
        await has('missing');
        await upload(0, ['修正.graphql', 'query Orders { orders }']);
        await run();
        await has('操作与本地类型定义匹配');
        break;
      }
      case 'file-join': {
        const { parquetWriteBuffer } = await import('hyparquet-writer');
        const table = parquetWriteBuffer({ columnData: [
          { name: 'id', data: ['001', '001', '2'] }, { name: 'total', type: 'INT32', data: [42, 20, 15] },
        ] });
        await choose(0, [['订单.csv', 'id,name\n001,A\n1,B']]);
        await has('订单.csv');
        await choose(1, [['明细.parquet', table]]);
        await has('明细.parquet');
        await run();
        await has('联接预计 2 行');
        await has('重复键行 1');
        assert.equal(await js('!!' + button('另存 join.csv')), false);
        await run('已核对联接规模，执行查询');
        await has('生成 2 行');
        const csv = (await binary('join.csv')).toString('utf8').trim().split(/\r?\n/);
        assert.deepEqual(csv.slice(1).sort(), ['001,A,001,20', '001,A,001,42']);
        await setField('select[aria-label="键类型"]', 0, 'integer');
        await setField('select[aria-label="结果"]', 0, 'sum');
        await setField('select[aria-label="右表数值列"]', 0, 'total');
        await run();
        await has('联接预计 4 行');
        await run('已核对联接规模，执行查询');
        await has('生成 1 行');
        const totals = (await binary('join.csv')).toString('utf8').trim().split(/\r?\n/);
        assert.equal(totals[1], '1,4,124');
        break;
      }
      case 'rename-preview': {
        await choose(0, [['照片 1.jpg', ''], ['旅行 1.jpg', ''], ['COM1.txt', '']], true);
        await waitFor(status('idle') + ' || ' + status('stale'));
        await run();
        await has('目标重名');
        await has('非法名称或平台保留名');
        await has('0 项写入');
        break;
      }
      case 'pdf-pages': {
        const { PDFDocument } = require('pdf-lib');
        const pdf = async widths => {
          const doc = await PDFDocument.create();
          for (const width of widths) doc.addPage([width, 400]).drawText('Page ' + width);
          return doc.save();
        };
        await choose(0, [['左.pdf', await pdf([100, 200]), 'application/pdf']]);
        await has('左.pdf');
        await choose(1, [['右.pdf', await pdf([300]), 'application/pdf']]);
        await has('右.pdf');
        await setField(plain, 0, 'A:3');
        await run(null, 'error');
        await has('页码越界');
        assert.equal(await js('!!' + button('另存 pages.pdf')), false);
        await setField(plain, 0, 'B:1@90,A:2-1');
        await run();
        await has('合计 3 页');
        const canvases = all('canvas[aria-label$=缩略图]');
        await waitFor(canvases + '.length===3 && ' + canvases + '.every(c=>Math.max(c.width,c.height)===260)');
        const reopened = await PDFDocument.load(await binary('pages.pdf'));
        assert.deepEqual(reopened.getPages().map(p => [p.getWidth(), p.getRotation().angle]), [[300, 90], [200, 0], [100, 0]]);
        break;
      }
      case 'screenshot-ocr': {
        // A blank canvas is independent of platform fonts. Then verify that
        // only the manually corrected text reaches the exported TXT.
        const base64 = await js('(' + (() => {
          const c = document.createElement('canvas');
          c.width = 330;
          c.height = 96;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, c.width, c.height);
          return c.toDataURL().split(',')[1];
        }).toString() + ')()');
        const capture = async name => {
          if (process.env.DEVKIT_OCR_PREVIEW) {
            await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(resolve,900))))');
            await window.webContents.capturePage();
            await fs.writeFile(path.join(process.env.DEVKIT_OCR_PREVIEW, name+'.png'), (await window.webContents.capturePage()).toPNG());
          }
        };
        const transfer = (kind,name,type='image/png') => js('(' + ((panel,kind,name,type,base64)=>{
          const data = new DataTransfer();
          data.items.add(new File([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))],name,{type}));
          if(kind==='drop') return panel.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}));
          return document.body.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
        }).toString()+')('+all('.ocr-workbench')+'[0],'+[kind,name,type,base64].map(v=>JSON.stringify(v)).join(',')+')');
        const theme = await js('document.documentElement.dataset.theme');
        await js('document.documentElement.dataset.theme="light"');
        await capture('sample');
        await js(all('[aria-label=移除图片]')+'[0].click()');
        await has('拖入图片');
        await capture('empty');
        // Never acquire the actual desktop in automated plugin tests.
        if (await js('typeof window.devkitDesktop?.captureRegion==="function"')) {
          const frame = await fs.readFile(path.join(__dirname, '../tests/fixtures/small-zh.png'));
          let calls = 0;
          const shoot = async () => {
            const target = all('button[aria-label=截图识别]:enabled') + '[0]';
            await waitFor('!!' + target);
            await js(target + '.click()');
          };
          window.webContents.ipc.handle('devkit:capture-region', () => {
            calls++;
            return calls === 1 ? {error:'测试截图失败'} : {data:calls === 3 ? null : frame};
          });
          try {
            await shoot();
            await has('测试截图失败');
            await shoot();
            await waitFor(all('.ocr-editor')+'[0]?.value.includes("截图离线文字识别")');
            await setField('.ocr-editor',0,'保留我的校对');
            await shoot();
            await waitFor('!!'+all('button[aria-label=截图识别]:enabled')+'[0]');
            await waitFor(all('.ocr-editor')+'[0].value==="保留我的校对"');
            await shoot();
            await has('保留校对');
            await click('保留校对');
            assert.equal(await js(all('.ocr-editor')+'[0].value'),'保留我的校对');
            assert.equal(calls,4);
            await js(all('[aria-label=移除图片]')+'[0].click()');
            await click('确认替换');
            await has('拖入图片');
          } finally {
            window.webContents.ipc.removeHandler('devkit:capture-region');
          }
        }
        assert.equal(await transfer('paste','剪贴板.png'),false);
        await has('剪贴板.png');
        await waitFor(status('success'));
        await has('未识别到文字');
        assert.equal(await transfer('drop','无效.txt','text/plain'),false);
        await has('10 MB');
        await has('剪贴板.png');
        const longName = '很长的截图文件名'.repeat(20)+'.png';
        assert.equal(await transfer('drop',longName),false);
        await has(longName);
        await waitFor(status('success'));
        const size=window.getSize(),minimum=window.getMinimumSize();
        window.setMinimumSize(350,600);
        for(const width of [390,820,1360]){
          window.setContentSize(width,844);
          await js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,80))))');
          assert.ok(await js(all('.ocr-workbench,.ocr-panes,.ocr-heading,.ocr-bar,.ocr-source,.ocr-result')+'.every(n=>n.clientWidth>0&&n.scrollWidth<=n.clientWidth+1)'), 'OCR layout '+width);
          if(width===390) {
            await js('document.querySelector(".sidebar-backdrop")?.click()');
            await capture('narrow');
          }
        }
        window.setMinimumSize(...minimum);
        window.setSize(...size);
        // Fixed 14px dark screenshots keep the model checks independent of installed fonts.
        for (const [language, name, expected] of [
          ['中英文', 'small-zh.png', '截图离线文字识别\n拖入图片，提取文字\n识别选区'],
          ['英文', 'small-en.png', 'File name: index.ts\nBuild completed in 1.52s'],
        ]) {
          await click(language);
          await choose(0, [[name, await fs.readFile(path.join(__dirname, '../tests/fixtures', name)), 'image/png']]);
          await has(name);
          await waitFor(status('success'));
          await waitFor(all('.ocr-editor') + '[0].value === ' + JSON.stringify(expected));
        }
        await click('中英文');
        const screenshot = await js('(' + (() => {
          const canvas = document.createElement('canvas');
          canvas.width = 850;
          canvas.height = 426;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0,0,850,426);
          ctx.fillStyle = '#1c365d';
          ctx.font = 'bold 44px Arial';
          ctx.fillText('Order confirmation',48,90);
          ctx.fillStyle = '#283548';
          ctx.font = '34px Arial';
          ctx.fillText('Order number     126840',48,180);
          ctx.fillText('Delivery date      2026-12-18',48,246);
          ctx.fillText('Quantity              24',48,312);
          ctx.fillText('Total                    USD 120.00',48,378);
          return canvas.toDataURL().split(',')[1];
        }).toString()+')()');
        await choose(0, [['订单确认.png', Buffer.from(screenshot,'base64'), 'image/png']]);
        await has('订单确认.png');
        // Five distinct lines run through the local recognition engine. Keep
        // the normal wait bound for each observed advance and for completion.
        const message = all('.ocr-state') + '[0]?.textContent';
        for (let step = 0; step < 5; step++) {
          if (await js(status('success'))) break;
          const before = await js(message);
          await waitFor(`${status('success')} || ${status('error')} || ${message} !== ${JSON.stringify(before)}`);
          if (await js(status('error'))) throw Error(await js(message));
        }
        await waitFor(status('success'));
        await waitFor(all('.ocr-editor')+'[0].value.includes("126840")');
        await capture('review');
        if (await js(all('.ocr-low') + '.length')) {
          await waitFor(all('.ocr-low button')+'.length>0');
          await js(all('.ocr-low button')+'[0].click()');
          await waitFor('!!'+all('.ocr-highlight')+'[0]');
          await js(all('.ocr-low button')+'.at(-1).click()');
        }
        const rect = await js(all('.ocr-image')+'[0].getBoundingClientRect().toJSON()');
        const pointer = (type, fraction) => window.webContents.sendInputEvent({
          type, button:'left', clickCount:1, x:Math.round(rect.x+rect.width*fraction), y:Math.round(rect.y+rect.height*fraction),
        });
        pointer('mouseDown',0.05);
        pointer('mouseMove',0.85);
        pointer('mouseUp',0.85);
        await has('恢复整张');
        await has('识别选区');
        await click('恢复整张');
        await js('document.documentElement.dataset.theme='+JSON.stringify(theme));
        await choose(0, [['空白.png', Buffer.from(base64, 'base64'), 'image/png']]);
        await has('空白.png');
        await has('330 × 96');
        await waitFor(status('success'));
        await js(all('button[aria-expanded=false]')+'.find(b=>b.textContent.includes("高级设置")).click()');
        await waitFor('!!'+all('.ocr-advanced input')+'[0]');
        await setField('.ocr-advanced input',0,'5,5,250,80');
        await has('选区 250 × 80');
        const selectedImage = await saveCase(window, id, () => click('另存选区 PNG'));
        assert.match(path.basename(selectedImage), /^截图-\d{8}-\d{6}\.png$/);
        await has(selectedImage);
        const png = await fs.readFile(selectedImage);
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [250, 80]);
        await js(`Object.defineProperty(navigator, 'clipboard', {configurable:true,value:{write:async ([item])=>{
          const picture=await createImageBitmap(await item.getType('image/png'));
          window.ocrSize=[picture.width,picture.height].join('x');
          picture.close();
        }}})`);
        try {
          await click('复制选区');
          await waitFor('window.ocrSize==="250x80"');
        } finally { await js('delete navigator.clipboard; delete window.ocrSize'); }
        await click('恢复整张');
        await has('拖动框选');
        await run();
        await has('未识别到文字');
        assert.equal(await js(button('另存 TXT') + '.disabled'), true);
        await setField('textarea[aria-label=校对文字]', 0, '订单 001');
        await transfer('paste','替换.png');
        await has('保留校对');
        await click('保留校对');
        await js(`Object.defineProperty(navigator, 'clipboard', {configurable:true,value:{writeText:async text=>{window.ocrCopied=text}}})`);
        try {
          await click('复制文字');
          await waitFor('window.ocrCopied==="订单 001"');
        } finally { await js('delete navigator.clipboard; delete window.ocrCopied'); }
        assert.equal((await save('另存 TXT','screenshot.txt')).toString('utf8'), '订单 001');
        if (await js('typeof window.devkitDesktop?.onCaptured==="function"')) {
          const frame=await fs.readFile(path.join(__dirname,'../tests/fixtures/small-zh.png'));
          // A workspace tab may follow the task group when several plugins are open.
          const activeTab = 'document.querySelector(".task-tab.selected [role=tab]").id';
          const originalTab = await js(activeTab);
          window.webContents.send('devkit:shortcut-result',{data:frame});
          await waitFor('!!'+all('.capture-output')+'[0]');
          const captureTab = await js(activeTab);
          await js(all('.capture-output button')+'.find(b=>b.textContent.includes("识别文字")).click()');
          await waitFor(all('.ocr-editor')+'[0]?.value.includes("截图离线文字识别")');
          console.log('已核对快捷键截图交给新任务识别');
          await js('document.querySelector(".task-tab.selected .tab-close").click()');
          await js('document.getElementById('+JSON.stringify(captureTab)+').click()');
          await waitFor('!!'+root+' && !!'+all('.capture-output')+'[0]');
          await js('document.querySelector(".task-tab.selected .tab-close").click()');
          await waitFor('document.querySelector(".confirm-dialog[open] h2")?.textContent === "关闭前保存当前图片吗？"');
          await js('[...document.querySelectorAll(".confirm-dialog[open] button")].find(b=>b.textContent==="放弃并关闭").click()');
          await waitFor('!document.getElementById('+JSON.stringify(captureTab)+')');
          await js('document.getElementById('+JSON.stringify(originalTab)+').click()');
          await waitFor('!!'+root+' && '+all('.ocr-editor')+'[0]?.value==="订单 001"');
        }
        break;
      }
      case 'trace-view': {
        await has('订单中心');
        await click('下一页');
        await has('查单50');
        await setField('input[type=range]', 0, '5');
        const timeline = all('[aria-label="调用时间轴"]') + '[0]';
        await waitFor(timeline + '.scrollWidth > 2 * ' + timeline + '.clientWidth');
        await js(timeline + '.scrollLeft=245');
        const before = await js(timeline + '.scrollLeft');
        assert.ok(before > 0);
        await js(all('.jt-row') + '.at(-1).click()');
        await waitFor('!!' + all('.jt-row[aria-expanded=true]') + '[0]');
        const visibleInTimeline = node => '(' + ((element, panel) => {
          const rect = element.getBoundingClientRect(), bounds = panel.getBoundingClientRect();
          return rect.width > 0 && rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1;
        }).toString() + ')(' + node + ',' + timeline + ')';
        assert.ok(await js(visibleInTimeline(button('收起跨度详情'))));
        await js(timeline + '.scrollLeft=0');
        await click('收起跨度详情');
        await waitFor('document.activeElement===' + all('.jt-row') + '.at(-1)');
        assert.equal(await js(timeline + '.scrollLeft'),before);
        assert.ok(await js(visibleInTimeline(all('.jt-row .jt-label') + '.at(-1)')));
        assert.equal(await js(all('input[type=range]') + '[0].value'),'5');
        break;
      }
      case 'log-patterns': {
        await has('2 种模式');
        await js(all('summary') + '.at(-1).click()');
        await has('[隐藏]');
        assert.doesNotMatch(await js(all('details') + '.map(n=>n.textContent).join("")'), /sample-before|sample-after/);
        await js(all('details[open] button') + '.find(b=>b.textContent.trim()==="收起样例").click()');
        await waitFor('document.activeElement===' + all('summary') + '.at(-1)');
        break;
      }
      case 'xml-json': {
        const result = JSON.parse(await save('另存 JSON .json'));
        assert.deepEqual(result[0].children.map(child => child.kind), ['text', 'element', 'comment', 'text']);
        await upload(0, ['文档.json', JSON.stringify(result)]);
        await setField('select', 0, 'json');
        await run();
        assert.equal(await save('另存 XML .xml'), sources[id][0][1]);
        break;
      }
    }
  } catch (cause) {
    const statusText = await js(all('[role=status]') + '.map(el=>el.innerText).join(" ")');
    throw new Error(id + ' 文件回归失败 ' + statusText.slice(0, 220), { cause });
  }
};
