const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { clipboard } = require('electron');
const { testPackage, hostRequire } = require('./harness.cjs');
const { checkClipboard, pressClipboardKey } = hostRequire('./remote-clipboard-smoke.cjs');

exports.permissions = { rdp: true };
exports.checkAbsent = async js => {
  assert.equal(await js('document.querySelectorAll(".lan-host-form input:is([value=vnc],[value=rdp])").length'), 0);
};
exports.checkSession = async ({ window, fixture, js, wait, button, fill, selector, selectHost, delay }) => {
  console.log('Portal: validating the embedded remote desktop');
  await fixture.plugins.importFile(await testPackage('remote-desktop'));
  await selector('.portal-access summary');
  await wait('document.querySelector(".portal-access[open] p")?.textContent.includes("可连接 VNC / RDP")');
  await selector('.portal-access summary');
  const rdp = await (await import('./rdp-fixture.mjs')).rdpFixture();
  const driveRoot = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'devkit-portal-drive-'));
  const gateway = { DEVKIT_RDP_DRIVE_ROOT: driveRoot, DEVKIT_GUACD_DRIVE_ROOT: '', DEVKIT_GUACD_HOST: '127.0.0.1', DEVKIT_GUACD_PORT: String(rdp.port), DEVKIT_GUACD_TLS: 'false' };
  const previousGateway = Object.fromEntries(Object.keys(gateway).map(key => [key, process.env[key]]));
  Object.assign(process.env, gateway);
  try {
    // Only the fixture guacd receives the saved address. No Windows host is contacted.
    const deployed = await js(`fetch('/api/lan-hosts/save', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'测试远程桌面',mode:'ssh',address:'192.0.2.45',user:'fixture',port:22,platform:'win32',displayPort:3391})}).then(r=>r.status)`);
    assert.equal(deployed, 200);
    await button('刷新', '.lan-heading-actions button');
    await selectHost('测试远程桌面');
    await button('连接远程桌面', '.lan-host-list button');
    await fill('.lan-rdp-form input[name=username]', 'portal-rdp-user');
    await fill('.lan-rdp-form input[name=password]', 'portal-rdp-test');
    await button('进入远程桌面', '.lan-rdp-form button');
    await wait('document.querySelector(".lan-rdp-toolbar [role=status]")?.textContent==="远程桌面已连接"');
    await wait(`Array.from(document.querySelectorAll('.lan-rdp-viewport canvas')).some(canvas=>canvas.width>=640&&Array.from(canvas.getContext('2d').getImageData(1,1,1,1).data).join(',')==='40,100,150,255')`);
    await checkClipboard(window, '.lan-rdp-viewport > div', {
      text: '长文本🙂'.repeat(7000), selection: 'selected-remote'.repeat(3000),
      pasted: () => rdp.pastes.length === 1 && rdp.pastes[0] === '长文本🙂'.repeat(7000),
    });
    await selector('.lan-session-clipboard summary');
    await wait('document.querySelector(".lan-session-clipboard textarea[readonly]").value === "selected-remote".repeat(3000)');
    const drive = rdp.connections.at(-1)['drive-path'];
    assert.ok(drive && drive.startsWith(driveRoot));
    const { nativeImage, ClipboardItem } = require('electron');
    const pixels = Buffer.from([9,15,214,255]), png = nativeImage.createFromBitmap(pixels, { width: 1, height: 1 }).toPNG();
    await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
    async function pasteToDrive() {
      window.focus();
      window.webContents.focus();
      await js('document.querySelector(".lan-rdp-viewport > div").focus()');
      await wait('document.hasFocus() && document.activeElement === document.querySelector(".lan-rdp-viewport > div")');
      // On macOS a synthetic Cmd+V may only reach keydown. Use the native
      // paste command so the browser actually delivers its trusted image/file event.
      if (process.platform === 'darwin') window.webContents.paste();
      else pressClipboardKey(window, 'V');
    }
    await pasteToDrive();
    await wait('document.querySelector(".lan-rdp-toolbar [role=status]").textContent.includes("已发送到远端")');
    const [name] = await fs.readdir(drive);
    assert.deepEqual(nativeImage.createFromBuffer(await fs.readFile(path.join(drive, name))).toBitmap(), pixels);
    assert.equal(rdp.pastes.length, 1, 'drive paste must not type stale text into the remote application');
    if (process.platform === 'win32') {
      const local = path.join(driveRoot, 'from-explorer.bin');
      const bytes = Buffer.from([34,0,8,67,0,255]);
      await fs.writeFile(local, bytes);
      const run = require('node:util').promisify(require('node:child_process').execFile);
      await run('powershell.exe', ['-NoProfile', '-STA', '-Command',
        'Add-Type -AssemblyName System.Windows.Forms; $list = New-Object System.Collections.Specialized.StringCollection; [void]$list.Add($env:DEVKIT_CLIPBOARD_TEST_FILE); ' +
        'for ($i=0; $i -lt 8; $i++) { ' +
        'try { [System.Windows.Forms.Clipboard]::SetFileDropList($list) } ' +
        'catch { if ($i -eq 7) { throw } }; ' +
        'if ([System.Windows.Forms.Clipboard]::GetFileDropList().Contains($env:DEVKIT_CLIPBOARD_TEST_FILE)) { exit 0 }; ' +
        'Start-Sleep -Milliseconds 150 }; throw "File drop clipboard did not match"'],
        { windowsHide: true, timeout: 20000, env: { ...process.env, DEVKIT_CLIPBOARD_TEST_FILE: local } });
      await pasteToDrive();
      await wait('document.querySelector(".lan-rdp-toolbar [role=status]").textContent.includes("DevKit\\\\from-explorer.bin")');
      assert.deepEqual(await fs.readFile(path.join(drive, 'from-explorer.bin')), bytes);
    }
    const oversized = '长文本🙂'.repeat(44000);
    await clipboard.writeText(oversized);
    await pasteToDrive();
    await wait('document.querySelector(".lan-rdp-toolbar [role=status]").textContent.includes("已发送到远端") && document.querySelector(".lan-rdp-toolbar [role=status]").textContent.endsWith(".txt")');
    const textFile = (await fs.readdir(drive)).find(name => name.endsWith('.txt'));
    assert.equal(await fs.readFile(path.join(drive, textFile), 'utf8'), oversized);
    const downloaded = path.join(driveRoot, 'received.bin');
    const received = new Promise((resolve, reject) => window.webContents.session.once('will-download', (_event, item) => {
      item.setSavePath(downloaded);
      item.once('done', (_event, state) => state === 'completed' ? resolve() : reject(Error(state)));
    }));
    const fileBytes = Buffer.from([0,255,8,42,0]);
    rdp.sendFile('received.bin', fileBytes);
    await received;
    assert.deepEqual(await fs.readFile(downloaded), fileBytes);
    const dimensions = window.getSize();
    const viewport = await js('[innerWidth, innerHeight]');
    try {
      window.setSize(520, 700);
      await wait('window.innerWidth <= 520');
      await wait('Array.from(document.querySelectorAll(".lan-rdp-toolbar button")).every(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth; })');
      // Scrolling to the bottom of a short dialog used to leave a stale
      // scroll offset behind the header when the window grew again.
      await js(`(() => {
        const body = document.querySelector('.lan-rdp-view').closest('.pc-modal-body, .pc-modal-slot');
        body.scrollTop = body.scrollHeight;
      })()`);
    } finally { window.setSize(...dimensions); }
    // Native resize returns before the renderer reflows the clipboard. Only send
    // pointer input after both the viewport and the hit target have settled.
    await wait(`innerWidth === ${viewport[0]} && innerHeight === ${viewport[1]}`);
    await wait(`(async () => {
      const field = document.querySelector('.lan-session-clipboard textarea:not([readonly])');
      if (!field || field.disabled) return false;
      const start = field.getBoundingClientRect();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const end = field.getBoundingClientRect();
      return start.x === end.x && start.y === end.y && start.width === end.width &&
        start.height === end.height && end.height > 0 && end.width > 0;
    })()`);
    window.focus();
    window.webContents.focus();
    await fill('.lan-session-clipboard textarea:not([readonly])', '本地文本');
    await button('发送到远端', '.lan-session-clipboard button');
    await wait('document.querySelector(".lan-session-clipboard [role=status]").textContent.includes("已发送")');
    const toolbar = await js(`(() => {
      const screen = document.querySelector('.lan-rdp-viewport');
      const body = screen.closest('.pc-modal-body, .pc-modal-slot');
      const rect = body.getBoundingClientRect();
      const blocked = [...document.querySelectorAll('.lan-rdp-toolbar button')].filter(button => {
        const box = button.getBoundingClientRect();
        return box.height && (box.top < rect.top || box.bottom > rect.bottom ||
          !button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)));
      });
      return { viewport: [innerWidth, innerHeight], scroll: body.scrollTop,
        height: screen.clientHeight, blocked: blocked.map(button => button.textContent) };
    })()`);
    assert.ok(toolbar.height >= 180, JSON.stringify(toolbar));
    assert.deepEqual(toolbar.blocked, [], JSON.stringify(toolbar));
    await button('原始比例', '.lan-rdp-toolbar button');
    await wait('document.querySelector(".lan-rdp-viewport").dataset.original === "true"');
    await button('适配窗口', '.lan-rdp-toolbar button');
    await wait('document.querySelector(".lan-rdp-viewport").dataset.original === "false"');
    await button('切回本地输入', '.lan-rdp-toolbar button');
    await wait('document.querySelector(".lan-rdp-viewport [tabindex]").inert');
    assert.equal(await js('[...document.querySelectorAll(".lan-rdp-toolbar button")].find(el => el.textContent.includes("Ctrl+Alt+Del")).disabled'), true);
    await button('恢复远端输入', '.lan-rdp-toolbar button');
    await wait('document.activeElement === document.querySelector(".lan-rdp-viewport [tabindex]")');
    const full = process.platform === 'darwin' && !window.isFullScreen()
      ? new Promise(resolve => window.once('enter-full-screen', resolve)) : null;
    await button('会话全屏', '.lan-rdp-toolbar button');
    await wait('!!(document.fullscreenElement || document.querySelector(".lan-rdp-maximized"))');
    if (full && await js('!!document.fullscreenElement')) await Promise.race([full, delay(1800)]);
    await wait('document.hasFocus()');
    await wait('document.querySelector(".lan-rdp-view .lan-dock-panel").inert');
    assert.ok(await js('document.querySelector(".lan-rdp-viewport").clientHeight >= innerHeight - 1'));
    // After entering fullscreen the compositor may still be targeting the old
    // bounds. Move onto the display first, then hover the handle's top 4 CSS px.
    const edge = await js(`(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const r = document.querySelector('.lan-rdp-view .lan-dock-handle').getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + 2;
      return { x, y, hit: !!document.elementFromPoint(x, y)?.closest('.lan-rdp-view') };
    })()`);
    assert.ok(edge.hit, JSON.stringify(edge));
    const zoom = window.webContents.getZoomFactor();
    const move = y => window.webContents.sendInputEvent({type:'mouseMove', x:Math.round(edge.x * zoom), y:Math.round(y * zoom)});
    await js(`(() => {
      const probe = window.dockProbe = { events: [] };
      probe.move = event => {
        probe.events.push([event.clientX, event.clientY, event.buttons, event.pointerType, event.target.tagName]);
        if (probe.events.length > 6) probe.events.shift();
      };
      document.addEventListener('pointermove', probe.move, true);
    })()`);
    try {
      move(edge.y + 160);
      await delay(80);
      move(edge.y);
      await wait('!document.querySelector(".lan-rdp-view .lan-dock-panel").inert');
    } catch (failure) {
      const actual = await js(`({
        handle: document.querySelector('.lan-rdp-view .lan-dock-handle')?.getBoundingClientRect().toJSON(),
        events: window.dockProbe.events, focus: document.hasFocus(), viewport: [innerWidth, innerHeight]
      })`);
      console.error('Remote fullscreen hover', JSON.stringify({edge, zoom, actual}));
      throw failure;
    } finally {
      await js('document.removeEventListener("pointermove", window.dockProbe.move, true); delete window.dockProbe');
    }
    const leaving = process.platform === 'darwin' && window.isFullScreen()
      ? new Promise(resolve => window.once('leave-full-screen', resolve)) : null;
    await button('退出全屏', '.lan-rdp-toolbar button');
    await wait('!document.fullscreenElement && !document.querySelector(".lan-rdp-maximized")');
    if (leaving) await Promise.race([leaving, delay(1800)]);
    await wait(`document.hasFocus() && innerWidth === ${viewport[0]} && innerHeight === ${viewport[1]}`);
    await wait(`(async () => {
      const dock = document.querySelector('.lan-rdp-view .lan-inline-tools');
      if (!dock) return false;
      const before = dock.getBoundingClientRect();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const after = dock.getBoundingClientRect();
      return before.x === after.x && before.y === after.y && before.width === after.width && before.height === after.height;
    })()`);
    const fixtureConnection = rdp.connections.at(-1);
    assert.deepEqual([fixtureConnection.hostname, fixtureConnection.port, fixtureConnection.username], ['192.0.2.45', '3391', 'portal-rdp-user']);
    await button('发送 Ctrl+Alt+Del', '.lan-rdp-toolbar button');
    for (let attempt = 0; attempt < 40 && !rdp.messages.some(row => row.join(',') === 'key,65535,0'); attempt++) await delay(25);
    assert.ok(rdp.messages.some(row => row.join(',') === 'key,65535,0'));
    await button('断开连接', '.lan-rdp-toolbar button');
    await wait('!document.querySelector(".lan-rdp-form").hidden && !document.querySelector(".lan-rdp-form input[name=password]").value');
    await selector('button[aria-label="关闭远程桌面"]');
    await wait('!document.querySelector(".lan-rdp-dialog[open]")');
    await button('添加主机', '.lan-heading-actions button');
    await js('document.querySelector(".lan-host-form input[value=vnc]").click()');
    await fill('.lan-address input', '192.0.2.46:1');
    await wait('document.querySelector(".lan-port input").value === "5901"');
    await fill('.lan-host-name input', '网页 VNC');
    await button('保存并连接', '.lan-host-form button');
    await wait('document.querySelector(".lan-rdp-dialog h2")?.textContent.includes("VNC")');
    await button('guacd 网关', '.lan-rdp-form button');
    assert.equal(await js('document.querySelector(".lan-rdp-form input[name=username]").required'), false);
    await button('通过网关连接', '.lan-rdp-form button');
    await wait('document.querySelector(".lan-rdp-toolbar [role=status]")?.textContent==="远程桌面已连接"');
    assert.deepEqual(rdp.messages.filter(([op]) => op === 'select').at(-1), ['select', 'vnc']);
    assert.equal(rdp.connections.at(-1).port, '5901');
    rdp.sendClipboardBlob('invalid base64!');
    await wait('document.querySelector(".lan-rdp-toolbar [role=status]")?.textContent.includes("剪贴板文本编码无效")');
    const previousPastes = rdp.pastes.length;
    await checkClipboard(window, '.lan-rdp-viewport > div', {
      text: 'VNC 网关粘贴', selection: 'selected-remote'.repeat(3000),
      pasted: () => rdp.pastes.length === previousPastes + 1 && rdp.pastes.at(-1) === 'VNC 网关粘贴',
    });
    await selector('button[aria-label="关闭远程桌面"]');
  } finally {
    await rdp.close();
    await fs.rm(driveRoot, { recursive: true, force: true, maxRetries: 3 });
    for (const [key, value] of Object.entries(previousGateway)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
};
