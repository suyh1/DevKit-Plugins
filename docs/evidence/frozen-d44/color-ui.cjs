// Invoke only via scripts/run-isolated-electron.mjs <electron> <log> <this> <asar> <new-output>.
const { app } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const [asar, output] = process.argv.slice(2);
assert.ok(path.isAbsolute(asar) && path.isAbsolute(output));
const digest = () => createHash('sha256').update(require('original-fs').readFileSync(asar)).digest('hex');
const results = { before: digest(), cases: [], recent: [] };
const profile = path.join(output, 'profile');
fs.mkdirSync(output);
fs.mkdirSync(profile);
app.disableHardwareAcceleration();
app.setPath('userData', profile);
app.setPath('sessionData', profile);
process.env.DEVKIT_PREVIEW_PROFILE = profile;
process.env.DEVKIT_DEV_ROOT = output;
const timeout = setTimeout(() => finish(Error('Color UI timed out')), 120000);
let done = false;
function finish(error) {
  if (done) return;
  done = true;
  clearTimeout(timeout);
  results.after = digest();
  if (results.after !== results.before) error = Error('ASAR digest changed');
  if (error) {
    results.error = error.stack || String(error);
    console.error(results.error);
  }
  fs.writeFileSync(path.join(output, 'checks.json'), JSON.stringify(results, null, 2) + '\n');
  app.exit(error ? 1 : 0);
}
app.once('browser-window-created', (_, w) => {
  w.show = () => {};
  w.webContents.setBackgroundThrottling(false);
  w.webContents.once('did-finish-load', () => review(w.webContents).then(() => finish(), finish));
});
async function review(wc) {
  wc.debugger.attach();
  const send = (name, data) => wc.debugger.sendCommand(name, data);
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  const js = source => wc.executeJavaScript(source, true);
  const q = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
  const wait = async expr => {
    for (let i = 0; i < 140; i++) {
      if (await js('Boolean(' + expr + ')')) return;
      await delay(80);
    }
    throw Error('Missing ' + expr + ' ' + await js('document.body.innerText.slice(-250)'));
  };
  const height = 855;
  const size = async width => {
    await send('Emulation.setDeviceMetricsOverride', { width, height, mobile: false, deviceScaleFactor: 1 });
    await wait('innerWidth === ' + width + ' && innerHeight === ' + height);
    await delay(680);
  };
  const capture = async (width, name) => {
    await delay(650);
    await wc.capturePage();
    await delay(300);
    await wc.capturePage();
    await delay(750);
    const frame = await wc.capturePage();
    const image = frame.resize({ width });
    const file = name + '-' + width + '.png';
    fs.writeFileSync(path.join(output, file), image.resize({ width: Math.min(width, 800) }).toPNG());
    assert.deepEqual(image.getSize(), { width, height });
    return { image, file };
  };
  const reach = async expr => {
    await wait(expr);
    // A hidden Electron window advances compositor transitions on capture.
    await wc.capturePage();
    await delay(450);
    await wc.capturePage();
    await js(expr + '.scrollIntoView({block:"center",behavior:"instant"});void 0');
    await delay(430);
    await wc.capturePage();
    await delay(320);
    await wc.capturePage();
    const box = await js(`(() => {
      const el = ${expr}, r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { left:r.left, top:r.top, width:r.width, height:r.height, right:r.right, bottom:r.bottom,
        reached: !!hit && el.contains(hit) && !el.disabled, overflow: document.documentElement.scrollWidth - innerWidth };
    })()`);
    const width = await js('innerWidth');
    if (!box.reached) {
      const frame = await wc.capturePage();
      fs.writeFileSync(path.join(output, 'unreachable.png'),frame.toPNG());
    }
    assert.ok(box.reached && box.overflow <= 1 && box.width > 0 && box.height > 0 &&
      box.left >= -1 && box.top >= -1 && box.right <= width + 1 && box.bottom <= height + 1,
      expr + ' ' + JSON.stringify(box));
    return box;
  };
  const click = async expr => {
    await reach(expr);
    await js(expr + '.click();void 0');
    await delay(540);
  };
  const snapshot = () => js('window.devkitPlugins.request("snapshot")');
  await wait(q('.smart-open textarea'));
  assert.deepEqual((await snapshot()).revisions, {});
  await size(1360);
  await click(q('.overview-library-entry'));
  const filter = q('.home-catalog input[aria-label="筛选工具库"]');
  await wait('!document.querySelector(".home-catalog").inert');
  if (!process.argv.includes('--all-cards')) {
  await reach(filter);
  await js(filter + '.focus()');
  await wc.insertText('gradient');
  await wait(filter + '.value === "gradient"');
  await delay(850);
  }
  const card = '.tool-card[data-motion-key="color-gradient"]';
  await click(q('.home-catalog ' + card + ' .card-star[title="新建独立任务"]'));
  const panel = '.task-pane:not([hidden]) [data-color-tool="color-gradient"] ';
  const main = q(panel + '.color-gradient-preview > div');
  const compact = q(panel + '[aria-label="当前渐变预览"]');
  const angle = q(panel + '[aria-label="渐变角度"]');
  await wait(main + ' && ' + compact);
  for (const width of [1360, 390]) {
    await size(width);
    const entry = { width };
    results.cases.push(entry);
    entry.angle = await reach(angle);
    entry.before = await js('getComputedStyle(' + main + ').backgroundImage');
    const degrees = width === 1360 ? 90 : 105;
    await js(`(() => {
      const slider = ${angle};
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(slider, '${degrees}');
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await wait(`getComputedStyle(${main}).backgroundImage.includes('${degrees}deg')`);
    entry.layout = await js(`(() => {
      const preview = ${main}, swatch = ${compact};
      const bounds = [...document.querySelectorAll(${JSON.stringify(panel + '.color-panel')})]
        .map(e => ({ x:e.getBoundingClientRect().left, right:e.getBoundingClientRect().right, overflow:e.scrollWidth-e.clientWidth }));
      return { main: getComputedStyle(preview).backgroundImage, compact: getComputedStyle(swatch).backgroundImage,
        shown: swatch.checkVisibility(), sticky: getComputedStyle(swatch).position, bounds };
    })()`);
    assert.notEqual(entry.layout.main, entry.before);
    assert.match(entry.layout.main, /^linear-gradient\(/);
    assert.equal(entry.layout.main, entry.layout.compact);
    assert.equal(entry.layout.shown, width === 390);
    assert.ok(entry.layout.bounds.length >= 3 && entry.layout.bounds.every(r => r.x >= -1 && r.right <= width + 1 && r.overflow <= 1), JSON.stringify(entry.layout));
    if (width === 390) assert.equal(entry.layout.sticky, 'sticky');
    entry.previews = [];
    for (const [name, expr] of width === 390 ? [['compact', compact], ['gradient', main]] : [['gradient', main]]) {
      const box = await reach(expr);
      const { image, file } = await capture(width, name);
      const pixels = image.toBitmap();
      const samples = [0.2, 0.8].map(x => {
        const i = 4 * (Math.floor(box.top + box.height / 2) * width + Math.floor(box.left + box.width * x));
        return [...pixels.subarray(i, i + 3)].reverse();
      });
      entry.previews.push({ name, file, box, samples });
      assert.ok(samples[1][0] - samples[0][0] > 50 && samples[1][1] > samples[0][1], JSON.stringify(samples));
    }
    entry.export = await reach(q(panel + '.color-export .color-panel-heading button:last-child'));
  }
  await click(q('.breadcrumb [aria-label="展开导航"]'));
  const history = q('.sidebar-workspace button[title="最近使用"]');
  assert.equal(await js(history + '.querySelector("small").textContent'), '1');
  await click(history);
  const overview = '.overview-workspace:not([hidden]) ';
  await wait(q(overview + '.overview-heading h1') + '?.textContent === "最近使用"');
  for (const width of [390, 1360]) {
    await size(width);
    const open = await reach(q(overview + card + ' .tool-card-open'));
    const entries = await js('[...document.querySelectorAll(' + JSON.stringify(overview + '.tool-card') + ')].map(el=>el.dataset.motionKey)');
    assert.deepEqual(entries, ['color-gradient']);
    const { file } = await capture(width, 'history');
    results.recent.push({ width, entries, open, file });
  }
  await click(q(overview + card + ' .tool-card-open'));
  await wait(main);
  assert.equal(await js(angle + '.value'), '105');
  assert.deepEqual((await snapshot()).revisions, {});
}
require(path.join(asar, 'main.cjs'));
