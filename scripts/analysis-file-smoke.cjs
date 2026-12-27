const assert = require('node:assert/strict');
const { nativeImage } = require('electron');
async function fixture(id) {
  if (id === 'sqlite-inspect') {
    const { DatabaseSync } = require('node:sqlite');
    const fs = require('node:fs/promises');
    const path = require('node:path');
    const dir = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'devkit-ui-sqlite-'));
    const file = path.join(dir, 'sample.sqlite');
    try {
      const db = new DatabaseSync(file);
      try {
        db.exec(`CREATE TABLE inventory(id INTEGER PRIMARY KEY, price INTEGER,
          gross INTEGER AS (price * 2) VIRTUAL, name TEXT);
          INSERT INTO inventory(price,name) VALUES(42,'widget');
          ALTER TABLE inventory ADD COLUMN flag INTEGER DEFAULT 3;`);
      }
      finally { db.close(); }
      return ['sample.sqlite', await fs.readFile(file), 'inventory'];
    } finally { await fs.unlink(file); await fs.rmdir(dir); }
  }
  if (id === 'font-inspect') {
    const path = require('node:path');
    const [font, family] = process.platform === 'win32'
      ? [path.join(process.env.SystemRoot, 'Fonts', 'arial.ttf'), 'Arial']
      : process.platform === 'darwin' ? ['/System/Library/Fonts/Supplemental/Arial.ttf', 'Arial']
      : ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'DejaVu Sans'];
    return ['sample.ttf', await require('node:fs/promises').readFile(font), family];
  }
  if (id === 'excel-compare') {
    const file = require('node:path').join(__dirname,'fixtures', 'orders.xlsx');
    return ['orders.xlsx', await require('node:fs/promises').readFile(file), '范围内未发现差异'];
  }
  if (id === 'lighthouse-compare') {
    const report = { lighthouseVersion: '13.0.0', finalUrl: 'https://example.org/',
      configSettings: { formFactor: 'desktop', screenEmulation: { disabled: true }, throttlingMethod: 'provided' },
      audits: { 'largest-contentful-paint': { numericUnit: 'millisecond', numericValue: 1300 } } };
    return ['baseline.json', Buffer.from(JSON.stringify(report)), 'largest-contentful-paint'];
  }
  if (id === 'jpeg-privacy') {
    const image = nativeImage.createFromBitmap(Buffer.alloc(8 * 8 * 4, 0xff), { width: 8, height: 8 });
    return ['photo.jpg', image.toJPEG(90), '原图方向'];
  }
  if (id === 'parquet-view' || id === 'excel-inspect') {
    const name = id === 'excel-inspect' ? 'orders.xlsx' : 'orders.parquet';
    const file = require('node:path').join(__dirname,'fixtures', name);
    return [name, await require('node:fs/promises').readFile(file), id === 'excel-inspect' ? 'A2*B2' : '2 行'];
  }
  if (id === 'jar-inspect') {
    const Zip = require('jszip'),
      zip = new Zip();
    zip.file('META-INF/MANIFEST.MF', 'Manifest-Version: 1.0\r\nMain-Class: demo.Main\r\n');
    zip.file('lib/a.jar', '');
    zip.file('a/main.txt', 'left');
    zip.file('b/main.txt', 'right');
    return [
      'demo.jar',
      await zip.generateAsync({ type: 'nodebuffer' }),
      'main.txt',
    ];
  }
  const png = nativeImage
    .createFromBitmap(Buffer.from([0x10, 0x20, 0x40, 0xff]), { width: 1, height: 1 })
    .toPNG();
  return [
    'image.png',
    png,
    {
      'pixel-diff': '0 个不同像素',
      'image-compress': 'quality-',
      'favicon-kit': 'site-icons.zip',
    }[id],
  ];
}
module.exports = async (window, pane, id, beforeRun, saveCase) => {
  const [name, bytes, expected] = await fixture(id),
    selector = pane + ' > [data-file-tool]';
  assert.ok(expected, id + ' 缺少文件回归用例');
  await window.webContents.executeJavaScript(
    '(' +
      ((selector, b64, name, id) => {
        const root = document.querySelector(selector),
          inputs = root.querySelectorAll('input[type=file]');
        const dt = new DataTransfer();
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        dt.items.add(new File([bytes], name, { type: name.endsWith('.png') ? 'image/png' : name.endsWith('.jpg') ? 'image/jpeg' : '' }));
        inputs[0].files = dt.files;
        inputs[0].dispatchEvent(new Event('change', { bubbles: true }));
        if (['pixel-diff', 'excel-compare', 'lighthouse-compare'].includes(id)) {
          const compare = new DataTransfer();
          compare.items.add(new File([bytes], name.replace(/^[^.]+/, 'second'), { type: id === 'pixel-diff' ? 'image/png' : '' }));
          inputs[1].closest('label').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: compare }));
        }
      }).toString() +
      ')(' +
      [selector, Buffer.from(bytes).toString('base64'), name, id].map(JSON.stringify).join(',') +
      ')',
    true,
  );
  const js = (code) => window.webContents.executeJavaScript(code, true),
    root = 'document.querySelector(' + JSON.stringify(selector) + ')';
  if (['pixel-diff','excel-compare','lighthouse-compare'].includes(id)) {
    const files = await js('[...' + root + '.querySelectorAll(".file-source .file-name")].map(el => el.title)');
    assert.deepEqual(files, [name, name.replace(/^[^.]+/, 'second')]);
  }
  await beforeRun?.();
  await js(root + ".querySelector('.file-run-actions .run-button').click()");
  for (let i = 0; i < 220; i++) {
    if (id === 'excel-inspect' && await js(root + ".querySelector('.xlsx-modes button:nth-child(2):enabled')?.getAttribute('aria-pressed')==='false'")) {
      await js(root + ".querySelector('.xlsx-modes button:nth-child(2)').click()");
    }
    const text = await js(root + '.innerText');
    const waitingForCopy = id === 'jpeg-privacy' && await js(
      root + '.querySelector(".im-desk") !== null && !' + root + '.querySelector(".im-save:enabled")');
    if (text.includes(expected) && !waitingForCopy) {
      // Released viewers predate logical column support. Exercise the
      // regression against the selected development package in the real worker.
      if (id === 'sqlite-inspect' && process.env.DEVKIT_DEV_SESSION) {
        const rows = await js('[...' + root + '.querySelectorAll("section[aria-label=行数据] tr")].map(row=>[...row.cells].map(cell=>cell.textContent))');
        assert.deepEqual(rows, [['id', 'price', 'gross', 'name', 'flag'], ['1', '42', '84', 'widget', '3']]);
        const file = await saveCase(window, 'sqlite', () =>
          js('[...' + root + '.querySelectorAll("button")].find(b=>b.textContent==="下载结果"||b.textContent.includes("当前批 CSV")).click()'));
        const csv = await require('node:fs/promises').readFile(file, 'utf8');
        assert.equal(csv.trim().replace(/\r\n/g, '\n'), 'id,price,gross,name,flag\n1,42,84,widget,3');
      }
      if (id === 'font-inspect' && !await js(root + '.querySelector(".font-preview-waterfall, .font-sample > p[style]") !== null')) {
        await new Promise(resolve => setTimeout(resolve, 60));
        continue;
      }
      if (id === 'font-inspect' && await js(root + '.querySelector(".ft-info") !== null')) {
        const controls = await js(`(() => {
          const surface = ${root};
          const style = getComputedStyle(surface.querySelector(".ft-preview .fr-controls"));
          return [
            style.borderBottomWidth, style.gap,
            getComputedStyle(surface.querySelector(".ft-info > p")).paddingTop,
            getComputedStyle(surface.querySelector(".ft-metrics dd")).marginTop,
          ];
        })()`);
        assert.deepEqual(controls, ['0px', '8px', '4px', '3px'], 'Shared file styles must preserve the specimen controls');
        const preview = await js('[...' + root + '.querySelectorAll(".font-preview-waterfall p")].map(p=>[p.textContent,p.querySelector("u")?.textContent])');
        assert.ok([4, 6, 8].includes(preview.length));
        assert.ok(preview.every(([text]) => text.includes('012345')));
        if (process.platform === 'linux') assert.equal(preview[0][1], '开发工具');
      }
      if (['favicon-kit', 'pixel-diff', 'image-compress', 'jpeg-privacy'].includes(id)) {
        const { dialog } = require('electron');
        const fs = require('node:fs/promises'), path = require('node:path');
        const folder = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'devkit-image-export-'));
        const filePath = path.join(folder, 'export');
        const previous = dialog.showSaveDialog;
        let name, bytes;
        try {
          dialog.showSaveDialog = async (_, options) => {
            name = options.defaultPath;
            return { canceled: false, filePath };
          };
          await js('[...' + root + '.querySelectorAll("button")].find(b=>["下载结果", "下载所选版本", "下载图标 ZIP", "另存清理副本", "下载差异热图"].includes(b.textContent.trim())).click()');
          for (let retry = 0; retry < 100; retry++) {
            try { bytes = await fs.readFile(filePath); break; }
            catch (error) { if (error.code !== 'ENOENT') throw error; }
            await new Promise(resolve => setTimeout(resolve, 50));
          }
          assert.ok(bytes?.length, id + ' did not write an image');
        } finally {
          dialog.showSaveDialog = previous;
          await fs.rm(filePath, { force:true });
          await fs.rmdir(folder);
        }
        if (id === 'favicon-kit') {
          const archive = await require('jszip').loadAsync(bytes),
            icon = await archive.file('favicon.ico').async('nodebuffer');
          assert.equal(icon.readUInt16LE(2), 1);
          assert.equal(icon.readUInt16LE(4), 3);
          for (const [i, size] of [16, 32, 48].entries()) {
            assert.equal(icon[6 + i * 16], size);
            assert.equal(icon.readUInt32BE(icon.readUInt32LE(18 + i * 16)), 0x89504e47);
          }
          const manifest = JSON.parse(await archive.file('site.webmanifest').async('string'));
          assert.deepEqual(manifest.icons.map(item => item.sizes), ['192x192', '512x512']);
          for (const entry of manifest.icons) assert.ok(archive.file(entry.src));
          for (const size of [16, 32, 48, 180, 192, 512]) {
            const png = await archive.file('icon-' + size + '.png').async('nodebuffer');
            assert.equal(png.readUInt32BE(16), size);
            assert.equal(png.readUInt32BE(20), size);
          }
          const links = await archive.file('links.html').async('string');
          for (const [, src] of links.matchAll(/href="([^"]+)"/g)) assert.ok(archive.file(src));
        } else if (id === 'pixel-diff') {
          assert.equal(name, 'diff.png');
          assert.equal(bytes.readUInt32BE(0), 0x89504e47);
          assert.equal(bytes.readUInt32BE(16), 1);
          assert.equal(bytes.readUInt32BE(20), 1);
        } else if (id === 'jpeg-privacy') {
          assert.equal(name, 'photo-已清理.jpg');
          assert.equal(bytes.readUInt16BE(0), 0xffd8);
          assert.ok(!bytes.includes(Buffer.from('Exif\0\0')));
          assert.deepEqual(require('electron').nativeImage.createFromBuffer(bytes).getSize(), {width: 8, height: 8});
        }
        else {
          assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
          assert.equal(name, 'quality-80.webp');
        }
      }
      return;
    }
    const error = await js(root + ".querySelector('[role=alert]')?.innerText");
    if (error) throw Error(id + ': ' + error);
    await new Promise((r) => setTimeout(r, 60));
  }
  const content = await js(root + '.innerText.slice(0, 450)');
  assert.fail(id + ' 未得到预期产物 ' + expected + '。实际结果为 ' + content);
};
