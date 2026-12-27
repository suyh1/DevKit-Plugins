const assert = require('node:assert/strict');
const { clipboard } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

// The segmented control animates its highlight after the pane resizes.
const modeAligned = `(() => {
  const group = document.querySelector('.task-pane:not([hidden]) .geo-workbench .geo-toolbar > .segmented-control');
  const pill = group.querySelector('.motion-pill')?.getBoundingClientRect();
  const active = group.querySelector('[aria-pressed=true]').getBoundingClientRect();
  return !pill || (Math.abs(pill.left - active.left) < 2 && Math.abs(pill.right - active.right) < 2);
})()`;

module.exports = async function geographySmoke(window, output) {
  window.show(); window.focus(); window.webContents.focus();
  const pane = '.task-pane:not([hidden])', js = code => window.webContents.executeJavaScript(code, true);
  const wait = async expression => { for (let n = 0; n < 100; n++) { if (await js(expression)) return; await new Promise(resolve => setTimeout(resolve, 40)); } await fs.writeFile(path.join(output, 'geography-failure.png'), (await window.webContents.capturePage()).toPNG()); throw new Error(`Geo condition not met: ${expression}; toast: ${await js('document.querySelector(".app-toast")?.textContent')}`); };
  const click = async label => { await js(`document.querySelector('${pane} [aria-label=${JSON.stringify(label)}]').click()`); };
  const set = async (label, value) => { await js(`{ const el = document.querySelector('${pane} [aria-label=${JSON.stringify(label)}]'); if (el.getAttribute('role') === 'group') { [...el.querySelectorAll('button')].find(button => button.value === ${JSON.stringify(value)}).click(); } else { const proto = el.tagName === 'SELECT' ? HTMLSelectElement : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype,'value').set.call(el,${JSON.stringify(value)}); el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input',{bubbles:true})); } }`); };
  const run = async () => { await js(`document.querySelector('${pane} .run-button').click()`); await wait(`!!document.querySelector('${pane} .status-success')`); };
  const copy = async (label, expected, prefix = false) => {
    window.focus(); window.webContents.focus();
    await wait('document.hasFocus()');
    if (['复制纬度列','复制经度列','复制全部坐标'].includes(label))
      await set('输出列', label === '复制纬度列' ? 'lat' : label === '复制经度列' ? 'lon' : 'both');
    await clipboard.clear();
    await click(label);
    await wait(`document.querySelector('${pane} .geo-feedback')?.textContent.includes('已复制坐标')`);
    let text = '';
    for (let n = 0; n < 100; n++) {
      text = (await clipboard.readText()).replace(/\r\n/g, '\n');
      if (prefix ? text.startsWith(expected) : text === expected) return text;
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    assert.fail(label + ' clipboard mismatch: ' + JSON.stringify(text));
  };
  assert.match(await js(`document.querySelector('${pane} .geo-output').textContent`), /116°23′28.68″E/);
  await copy('复制全部坐标', '116.391300,39.907500');
  await copy('复制经度十进制度', '116.391300');
  await js("document.querySelector('.task-pane:not([hidden]) .geo-output .geo-format > summary').click()");
  await wait("!!document.querySelector('.task-pane:not([hidden]) .geo-output .geo-format[open]')");
  await set('复制格式', 'dms');
  await copy('复制纬度度分秒', '39°54′27.00″N');
  await copy('复制纬度十进制度', '39.907500');
  await js(`[...document.querySelectorAll('${pane} .geo-section-title button')].find(b=>b.textContent==='粘贴坐标对').click()`);
  await wait(`!!document.querySelector('${pane} input[aria-label="粘贴坐标对"]')`);
  await set('粘贴坐标对', 'N39°54′27″ E116°23′28.68″');
  await js(`[...document.querySelectorAll('${pane} button')].find(b=>b.textContent==='填入经纬字段').click()`);
  assert.equal(await js(`document.querySelector('${pane} input[aria-label="经度"]').value`), 'E116°23′28.68″');
  assert.equal(await js(`document.querySelector('${pane} input[aria-label="纬度"]').value`), 'N39°54′27″');
  await run();
  await click('圆周点计算');
  await js(`[...document.querySelectorAll('${pane} .editor-footer button')].find(b=>b.textContent.includes('示例')).click()`);
  await set('方向', 'all'); await run();
  assert.equal(await js(`document.querySelectorAll('${pane} .geo-point').length`), 4);
  await set('方向', 'east'); await run();
  const ellipsoid = await js(`document.querySelector('${pane} .geo-point').textContent`);
  await set('圆周算法', 'sphere');
  assert.equal(await js(`document.querySelector('${pane} [aria-label="复制全部坐标"]').disabled`), true);
  await run();
  assert.notEqual(await js(`document.querySelector('${pane} .geo-point').textContent`), ellipsoid);
  await click('格式转换');
  assert.equal(await js(`document.querySelector('${pane} [aria-label="复制全部坐标"]').disabled`), false, 'cached conversion survives tab switches');
  await set('经度', '-116E'); await runError();
  assert.equal(await js(`document.querySelector('${pane} [aria-label="复制全部坐标"]').disabled`), true);
  await set('经度', '116.3913'); await run();
  await click('文本提取');
  await checkExtractionLayout();
  await js(`[...document.querySelectorAll('${pane} .editor-footer button')].find(b=>b.textContent.includes('示例')).click()`);
  await run();
  assert.equal(await js(`document.querySelectorAll('${pane} .geo-table tbody tr').length`), 3);
  assert.match(await js(`document.querySelector('${pane} .geo-result-heading').textContent`), /已识别 3 对/);
  assert.match(await js(`document.querySelector('${pane} .geo-issues summary').innerText`), /待核对 2 项[\s\S]*第 4 行 · .+[\s\S]*116 23 28.68/);
  assert.match(await js(`document.querySelectorAll('${pane} .geo-table tbody .text-button')[2].title`), /116※23¤28.68§，39※54¤27§/);
  await captureExtraction('geography-smart-extract');
  await set('复制格式', 'decimal');
  await copy('复制纬度列', '39.907500\n31.230500\n39.907500');
  await copy('复制经度列', '116.391300\n121.473667\n116.391300');
  await set('复制顺序', 'lat-lon'); await set('分隔符', 'tab'); await set('表头', 'on');
  const all = await copy('复制全部坐标', '纬度\t经度\n', true);
  assert.ok(all.startsWith('纬度\t经度\n39.907500\t116.391300'));
  assert.equal(all.includes('点位'), false);
  assert.equal(all.trim().split('\n').length, 4, 'Only confirmed coordinates enter the clipboard');
  assert.match(await js(`document.querySelector('${pane} .geo-issues').textContent`), /180/);
  await checkIssueDisclosure();
  await set('重复点', 'on'); await run();
  assert.equal(await js(`document.querySelectorAll('${pane} .geo-table tbody tr').length`), 2);
  // Use the repeating-fraction coordinate from row two; do not overwrite the transferred center with a sample.
  await js(`document.querySelectorAll('${pane} .geo-table tbody tr')[1].querySelector('.geo-cell').click()`);
  await js(`[...document.querySelectorAll('${pane} .geo-point-actions button')].find(b=>b.textContent==='用作圆心').click()`);
  await wait(`!!document.querySelector('${pane} input[aria-label="圆心经度"]')`);
  const transferred = await js(`document.querySelector('${pane} input[aria-label="圆心经度"]').value`);
  assert.equal(transferred, '121°28\'25.2"E', 'extracted coordinates retain the original DMS input');
  for (const algorithm of ['ellipsoid', 'sphere']) {
    await set('圆周算法', algorithm); await run();
    assert.equal(await js(`document.querySelectorAll('${pane} .geo-point').length`), 1);
  }
  await js(`[...document.querySelectorAll('${pane} .geo-point button')].find(b=>b.textContent==='送到格式转换').click()`);
  await run();
  assert.equal(await js(`document.querySelector('${pane} [aria-label="复制全部坐标"]').disabled`), false);
  // Empty visible conversion fields must not borrow a valid pair from the hidden extraction page.
  await set('经度', ''); await set('纬度', '');
  await click('文本提取');
  await checkReviewOnly();
  await set('包含度分秒坐标的文本', '会议 12:30:15，13:30:15'); await run();
  await wait(`document.querySelector('${pane} .geo-output').textContent.includes('未识别到完整的度分秒坐标对')`);
  const pasted = '東經１１６⁰２３＇２８．６８＂，北緯３９∘５４‵２７‶';
  await set('包含度分秒坐标的文本', '测绘记录\n' + pasted); await run();
  await wait(`document.querySelector('${pane} .geo-source')?.textContent === ${JSON.stringify(pasted)}`);
  assert.deepEqual(await js(`[...document.querySelectorAll('${pane} .geo-table tbody code')].map(c=>c.textContent)`), ['39.907500', '116.391300']);
  await click('格式转换'); await runError();
  assert.match(await js(`document.querySelector('${pane} .task-error').textContent`), /请输入经度和纬度/);
  await js(`[...document.querySelectorAll('${pane} .geo-section-title button')].find(b=>b.textContent==='粘贴坐标对').click()`);
  await wait(`!!document.querySelector('${pane} input[aria-label="粘贴坐标对"]')`);
  await set('粘贴坐标对', 'N39°54′27″ E116°23′28.68″');
  await js(`[...document.querySelectorAll('${pane} button')].find(b=>b.textContent==='填入经纬字段').click()`); await run();
  for (const tab of ['格式转换', '圆周点计算', '文本提取']) {
    await click(tab);
    for (const theme of ['light', 'dark']) {
      await js(`document.documentElement.dataset.theme=${JSON.stringify(theme)}`);
      window.setSize(1440, 1000);
      await js('new Promise(resolve=>setTimeout(resolve,200))');
      await fs.writeFile(path.join(output, `geography-${tab}-${theme}.png`), (await window.webContents.capturePage()).toPNG());
      await js(`document.querySelector('${pane} .geo-output').scrollIntoView({block:'start'})`);
      await js('new Promise(resolve=>setTimeout(resolve,100))');
      await fs.writeFile(path.join(output, `geography-${tab}-${theme}-result.png`), (await window.webContents.capturePage()).toPNG());
      await js(`document.querySelector('${pane} .geo-workbench').scrollIntoView({block:'start'})`);
      for (const width of [1440, 768, 375]) {
        window.setSize(width, 1000);
        await js('new Promise(resolve=>setTimeout(resolve,100))');
        assert.equal(await js('document.documentElement.scrollWidth <= innerWidth'), true, `${tab} ${theme} ${width}`);
        assert.equal(await js(`(()=>{const group=document.querySelector('${pane} [aria-label="经纬度功能"]'),r=group.getBoundingClientRect();return [...group.querySelectorAll('button')].every(button=>{const b=button.getBoundingClientRect();return b.height>=30&&b.top>=r.top&&b.bottom<=r.bottom;});})()`), true, `${tab} ${theme} ${width}: mode buttons must not be clipped`);
      }
      await wait(modeAligned);
      await fs.writeFile(path.join(output, `geography-${tab}-${theme}-narrow.png`), (await window.webContents.capturePage()).toPNG());
    }
  }
  window.setSize(1440, 1000);
  await fs.writeFile(path.join(output, 'geography-report.json'), JSON.stringify({ conversion: true, pastePair: true, pastePreservesDms: true, extractedCenterPreservesSource: true, singleCopyMatchesVisibleFormat: true, hiddenExtractionNotUsedForEmptyConversion: true, ellipsoidAndSphere: true, fourDirections: true, extraction: true, extractedCenterCalculatedWithoutReplacing: true, calculatedPointConverted: true, actualClipboard: true, columnAndTsv: true, rejectedCoordinates: true, tabCache: true, dedupe: true, responsiveThemes: true }, null, 2));
  async function checkExtractionLayout() {
    const tool = `document.querySelector('${pane} .geo-workbench')`;
    const input = `${tool}.querySelector('textarea')`;
    const emptyHeight = await js(`${input}.offsetHeight`);
    await js(`(() => {
      const file = ${tool}.querySelector('input[type=file]');
      const data = new DataTransfer();
      const line = '116※23¤28.68§，39※54¤27§'.padEnd(59) + '\\n';
      data.items.add(new File([line.repeat(5000)], '测绘记录.txt'));
      file.files = data.files;
      file.dispatchEvent(new Event('change', {bubbles:true}));
    })()`);
    await wait(`${input}.value.length === 300000 && ${input}.scrollHeight > ${input}.clientHeight`);
    assert.ok(await js(`${input}.offsetHeight`) > emptyHeight, 'Long documents grow and scroll within the input');
    for (const width of [1340, 651, 540, 340, 300]) {
      // Keep the window wide to exercise split panes independently of viewport media queries.
      await js(`${tool}.style.maxWidth = '${width}px'`);
      const metrics = await js(`(() => {
        const panel = ${tool}.querySelector('[aria-label="坐标输入"]');
        const rect = selector => panel.querySelector(selector).getBoundingClientRect();
        const select = rect('[aria-label="重复点"]'), pick = rect('.file-pick-button'), count = rect('.geo-count');
        const run = panel.querySelector('.run-button');
        return {
          sizes: [select, pick, count].map(({x,y,width,height}) => ({x,y,width,height})),
          fits: [panel, ...panel.querySelectorAll('.geo-extract-options, .geo-run-row, .run-actions, button, select')]
            .every(el => el.scrollWidth <= el.clientWidth + 1),
          sameRow: Math.abs(select.top - pick.top) < 1 && Math.abs(select.bottom - pick.bottom) < 1,
          stacked: pick.top >= select.bottom,
          countAligned: Math.abs(count.top + count.height / 2 - pick.top - pick.height / 2) < 1,
          countBelow: count.top >= pick.bottom && Math.abs(count.left - rect('.geo-source-edit').left) < 1,
          primary: getComputedStyle(run).backgroundColor !== 'rgba(0, 0, 0, 0)' && run.offsetHeight >= 32
        };
      })()`);
      assert.ok(metrics.fits && metrics.primary, `Input controls and primary action fit at ${width}px`);
      assert.ok(width === 300 ? metrics.stacked : metrics.sameRow, `Import and deduplication controls at ${width}px: ${JSON.stringify(metrics.sizes)}`);
      assert.ok(metrics.countAligned || metrics.countBelow, `Character count at ${width}px`);
    }
    await js(`${tool}.style.removeProperty('max-width')`);
    await js(`[...${tool}.querySelectorAll('.geo-section-title button')].find(b => b.textContent.includes('撤销')).click()`);
    await wait(`${input}.value.length === 0`);
  }
  async function captureExtraction(name) {
    await wait(`(() => {
      const close = document.querySelector('.app-toast button[aria-label="关闭通知"]');
      close?.click();
      return !close && !document.querySelector('${pane} [aria-label="复制全部坐标"]').innerText.includes('已复制');
    })()`);
    window.setContentSize(1440, 950);
    await js(`document.querySelector('${pane} .geo-output').scrollIntoView({block:'center',behavior:'instant'})`);
    await js('new Promise(resolve=>setTimeout(resolve,250))');
    await fs.writeFile(path.join(output, name + '.png'), (await window.webContents.capturePage()).toPNG());
  }
  async function checkReviewOnly() {
    const input = '包含度分秒坐标的文本';
    const suspect = '116 23 28.68，39 54 27';
    const details = `document.querySelector('${pane} .geo-issues')`;
    await set(input, '测绘记录\n' + suspect); await run();
    await wait(details + '.querySelector("summary").innerText.includes("待核对 1 项")');
    assert.match(await js(`document.querySelector('${pane} .task-status').innerText`), /请核对原文/);
    assert.match(await js(details + '.querySelector("summary").innerText'), /第 2 行 · .+[\s\S]*116 23 28.68/);
    assert.equal(await js(`!document.querySelector('${pane} .geo-table') && document.querySelectorAll('${pane} .geo-copy-actions button:disabled').length === 2 && document.querySelector('${pane} .geo-export [aria-label=输出列]').options.length===3`), true);
    await js(details + '.querySelector("summary").click()');
    await captureExtraction('geography-smart-review');
    await click('定位原文第 2 行');
    await wait(`document.activeElement.tagName === 'TEXTAREA' && document.activeElement.value.slice(document.activeElement.selectionStart,document.activeElement.selectionEnd) === ${JSON.stringify(suspect)}`);
    const confirmed = '东经121◇28☐25.2 北纬31⚬13•49.8';
    await set(input, confirmed);
    await wait(details + '.querySelector("button").disabled');
    await run();
    await wait(`!${details} && document.querySelector('${pane} .geo-source')?.textContent === ${JSON.stringify(confirmed)}`);
  }
  async function checkDistancePanel(width) {
    const control = label => `document.querySelector('${pane} [aria-label="${label}"]')`;
    await js(control('文本提取') + '.focus()');
    const key = keyCode => {
      window.webContents.sendInputEvent({ type:'keyDown', keyCode });
      window.webContents.sendInputEvent({ type:'keyUp', keyCode });
    };
    key('Right');
    await wait('document.activeElement === ' + control('距离与方位') + ' && !!' + control('起点（经度,纬度）'));
    await set('起点（经度,纬度）','0,0');
    await set('终点（经度,纬度）','1,0');
    await run();
    const panel = `document.querySelector('${pane} .geo-distance')`;
    await wait(panel + '.textContent.includes("111319.491") && ' + panel + '.textContent.includes("90.000000")');
    await js(panel + '.scrollIntoView({block:"center",behavior:"instant"})');
    await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    await fs.writeFile(path.join(output, `geography-distance-${width}.png`), (await window.webContents.capturePage()).toPNG());
    assert.equal(await js(`[...document.querySelectorAll('${pane} .geo-panel, ${pane} .geo-distance')].every(el=>el.scrollWidth<=el.clientWidth+1)`), true, `Inverse distance at ${width}px`);
    await js(control('距离与方位') + '.focus()');
    key('Left');
    await wait('document.activeElement === ' + control('文本提取') + ' && ' + control('坐标页码') + '?.value === "1"');
  }
  async function checkIssueDisclosure() {
    const input = '包含度分秒坐标的文本';
    const saved = await js(`document.querySelector('${pane} [aria-label="${input}"]').value`);
    const details = `document.querySelector('${pane} .geo-issues')`;
    const summary = details + '.querySelector("summary")';
    await js(`document.querySelectorAll('.notice-stack button[aria-label="关闭通知"]').forEach(button => button.click())`);
    await wait('!document.querySelector(".notice-stack .app-toast")');
    const key = keyCode => {
      window.webContents.sendInputEvent({ type: 'keyDown', keyCode });
      window.webContents.sendInputEvent({ type: 'keyUp', keyCode });
    };
    for (const width of [1340, 390]) {
      window.setContentSize(width, 844);
      await wait(width < 500 ? 'innerWidth < 450' : 'innerWidth > 1200');
      await js(`document.querySelector('${pane} .geo-export .geo-format').open=true`);
      assert.equal(await js(`(() => {
        const fields = [...document.querySelectorAll('${pane} .geo-export select')];
        return fields.length === 5 && fields.every(field =>
          field.checkVisibility() && field.getBoundingClientRect().width > 0 && field.options.length >= 2 &&
          field.scrollWidth <= field.clientWidth + 1);
      })()`), true, 'Column, representation, order, delimiter and header fields are visible and fit');
      await js(`document.querySelector('${pane} .geo-export .geo-format').open=false`);
      for (const count of [1, 200]) {
        await set(input, ['东经116度0分0秒，北纬39度0分0秒', ...Array(count).fill('东经181度0分0秒，北纬39度0分0秒')].join('\n'));
        await run();
        await wait(summary + '.textContent.includes("待核对 ' + count + ' 项")');
        assert.match(await js(summary + '.innerText'), /第 2 行 · .*[\s\S]*181/);
        assert.equal(await js(`[...document.querySelectorAll('${pane} .geo-output, ${pane} .geo-issues, ${pane} .geo-table-scroll, ${pane} .geo-copy-actions')].every(el => el.scrollWidth <= el.clientWidth + 1)`), true, 'The review and confirmed result fit the viewport');
        window.focus(); window.webContents.focus();
        await js(summary + '.scrollIntoView({block:"center",behavior:"instant"});' + summary + '.focus({preventScroll:true})');
        await wait('document.hasFocus() && document.activeElement === ' + summary);
        const height = await js(details + '.offsetHeight');
        key('Space');
        await wait(details + '.open');
        if (count === 1) {
          await wait(`${details}.offsetHeight > ${height} && document.activeElement === ${summary}`);
          assert.equal(await js(details + '.querySelector("[popover]") === null'), true);
          assert.equal(await js(details + '.querySelector("code").innerText.includes("181")'), true);
        } else {
          const body = details + '.querySelector(".floating-details-body")';
          await wait(details + '.querySelector("[popover]").matches(":popover-open") && ' + body + '.scrollHeight > ' + body + '.clientHeight');
          assert.equal(await js(details + '.offsetHeight'), height, 'Opening long results leaves the underlying layout in place');
          await js(body + '.scrollTop = ' + body + '.scrollHeight');
          await js(details + '.querySelector(".geo-issue-pager button:last-child").click()');
          await wait(details + '.querySelector(".geo-issue strong").innerText.startsWith("第 102 行") && ' + body + '.scrollTop === 0');
        }
        if (width === 390) {
          await js('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
          await fs.writeFile(path.join(output, 'geo-issues-' + count + '-narrow.png'), (await window.webContents.capturePage()).toPNG());
        }
        key(count === 1 ? 'Space' : 'Escape');
        await wait(`!${details}.open && document.activeElement === ${summary}`);
        if (count === 200) {
          // The native popover closes on the details toggle, after focus returns.
          await wait(details + '.querySelector("[popover]").matches(":not(:popover-open)")');
          key('Space');
          await wait(details + '.querySelector("[popover]").matches(":popover-open")');
          // Reopen in the same task as a dismiss. A queued event from the old
          // popover must not close the new disclosure or steal its focus.
          await js(`{
            const panel = ${details}.querySelector('[popover]');
            ${details}.open = false;
            panel.hidePopover();
            ${summary}.click();
          }`);
          await wait(`${details}.open && ${details}.querySelector('[popover]').matches(':popover-open') &&
            document.activeElement === ${details}.querySelector('.floating-details-close')`);
          await click('定位原文第 201 行');
          await wait(`!${details}.open && document.activeElement.tagName === 'TEXTAREA' && document.activeElement.scrollTop > 0 && document.activeElement.selectionEnd === document.activeElement.value.length`);
        }
      }
      await set(input, Array(5000).fill('116※23¤28.68§，39※54¤27§').join('\n'));
      await run();
      await wait(`document.querySelector('${pane} .geo-result-heading').innerText.includes("已识别 5000 对")`);
      const table = `document.querySelector('${pane} .geo-table-scroll')`;
      assert.equal(await js(`${table}.querySelectorAll("tbody tr").length`), 50);
      assert.equal(await js(`${table}.scrollHeight > ${table}.clientHeight && ${table}.scrollWidth <= ${table}.clientWidth + 1`), true);
      await js(`${table}.scrollTop = ${table}.scrollHeight`);
      await js(`[...document.querySelectorAll('${pane} .geo-output button')].find(b=>b.textContent==='下一页').click()`);
      await wait(`${table}.querySelector('tbody td').innerText === '51 行' && ${table}.scrollTop === 0`);
      await checkDistancePanel(width);
    }
    window.setContentSize(1440, 1000);
    await set(input, saved);
    await run();
  }
  async function runError() { await js(`document.querySelector('${pane} .run-button').click()`); await wait(`!!document.querySelector('${pane} .status-error')`); }
};

module.exports.standalone = async (window, output, waitFor) => {
  window.webContents.setBackgroundThrottling(false);
  window.setMinimumSize(360, 600); window.setSize(1440, 1000);
  await window.webContents.executeJavaScript('document.querySelector(".overview-library-entry").click()');
  await waitFor('!document.querySelector(".home-catalog").inert');
  await window.webContents.executeJavaScript(`{
          const field = document.querySelector('.home-catalog .library-search input');
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '经纬度工具');
          field.dispatchEvent(new Event('input', { bubbles: true }));
        }`);
  await waitFor('!!document.querySelector(".home-catalog .tool-card[data-motion-key=geo-coordinates]")');
  await window.webContents.executeJavaScript('document.querySelector(\'button[aria-label="新建经纬度工具任务"]\').click()');
  await waitFor('!!document.querySelector(".geo-workbench .editor-footer button")');
  await window.webContents.executeJavaScript(`document.documentElement.dataset.theme = 'light';
    document.querySelector('.geo-workbench [aria-label="文本提取"]').click()`);
  await waitFor('!!document.querySelector(".geo-extract-options")');
  for (const width of [390, 1440]) {
    window.setContentSize(width, 950);
    await waitFor(width < 500 ? 'innerWidth < 450' : 'innerWidth > 1200');
    await waitFor(modeAligned);
    const bounds = await window.webContents.executeJavaScript(`(() => {
      const tool = document.querySelector('.geo-workbench');
      const {left, top, width} = tool.getBoundingClientRect();
      const {bottom} = tool.querySelector('.geo-panel').getBoundingClientRect();
      return {x: Math.floor(left - 4), y: Math.floor(top - 4), width: Math.ceil(width + 8), height: Math.ceil(bottom - top + 8)};
    })()`);
    await fs.writeFile(path.join(output, `geography-extract-input-${width}.png`), (await window.webContents.capturePage(bounds)).toPNG());
  }
  await window.webContents.executeJavaScript(`document.querySelector('.geo-workbench [aria-label="格式转换"]').click()`);
  await waitFor(`!!document.querySelector('.geo-workbench [aria-label="经度"]')`);
  await window.webContents.executeJavaScript('[...document.querySelectorAll(".geo-workbench .editor-footer button")].find(b=>b.textContent.includes("示例")).click()');
  await window.webContents.executeJavaScript('document.querySelector(".geo-workbench .run-button").click()');
  await waitFor('!!document.querySelector(".geo-workbench .status-success")');
  await module.exports(window, output);
};
