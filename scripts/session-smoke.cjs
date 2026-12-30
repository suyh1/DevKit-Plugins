const assert = require('node:assert/strict');
const { createServer } = require('node:net');
const { once } = require('node:events');
const { mkdtemp, mkdir, readFile, writeFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { constants, deflateSync, inflateSync } = require('node:zlib');

function extendedCut(flags, body = Buffer.alloc(0)) {
  const header = Buffer.alloc(12);
  header[0] = 3; header.writeInt32BE(-4 - body.length, 4); header.writeUInt32BE(flags, 8);
  return Buffer.concat([header, body]);
}

// Minimal RFB 3.8 peer, with a VNC authentication challenge and one raw red pixel.
module.exports = async function checkVncSession(window, waitFor, {electron,remote,navigation}) {
  const {clipboard,ClipboardItem,nativeImage}=electron;
  const {preserveClipboard,pressClipboardKey}=remote;
  const wait = expression => waitFor('Boolean(' + expression + ')');
  const sockets = new Set(), keys = [], pasted = [];
  let connections = 0, rejectPassword = false;
  const longText = 'long-line '.repeat(64000), selection = 'selected-remote'.repeat(4000);
  const applications = [], terminalChords = [];
  let offeredDib, remoteDib, bitmapPaste = false, supportsDib = false;
  let holdCopyReply = false, delayedCopyReply;
  const imageNotify = (1 << 27) | 8, imageRequest = (1 << 25) | 8, imageProvide = (1 << 28) | 8;
  const server = createServer(socket => {
    connections++; sockets.add(socket);
    socket.on('error', () => {});
    socket.on('close', () => sockets.delete(socket));
    socket.write('RFB 003.008\n');
    let ctrl = false, shift = false, clipboardText = '';
    let buffer = Buffer.alloc(0), step = 0, painted = false;
    socket.on('data', chunk => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length) {
        let size = [12, 1, 16, 1][step];
        const type = buffer[0];
        if (step >= 4) {
          if (type === 2 && buffer.length < 4 || type === 6 && buffer.length < 8) return;
          size = { 0: 20, 2: type === 2 ? 4 + 4 * buffer.readUInt16BE(2) : 0, 3: 10, 4: 8, 5: 6, 6: type === 6 ? 8 + Math.abs(buffer.readInt32BE(4)) : 0 }[type];
        }
        if (!size || buffer.length < size) return;
        const data = buffer.subarray(0, size);
        buffer = buffer.subarray(size);
        if (step === 0) socket.write(Buffer.from([1, 2]));
        else if (step === 1) socket.write(Buffer.alloc(16, 42));
        else if (step === 2 && rejectPassword) {
          rejectPassword = false;
          const reason = Buffer.from('Password changed');
          const error = Buffer.alloc(8);
          error.writeUInt32BE(1); error.writeUInt32BE(reason.length, 4);
          socket.end(Buffer.concat([error, reason]));
          return;
        } else if (step === 2) socket.write(Buffer.alloc(4));
        else if (step === 3) {
          const init = Buffer.alloc(24);
          init.writeUInt16BE(64); init.writeUInt16BE(48, 2);
          Buffer.from([32, 24, 0, 1, 0, 255, 0, 255, 0, 255, 0, 8, 16]).copy(init, 4);
          socket.write(init);
        } else if (type === 3 && !painted) {
          painted = true;
          socket.write(Buffer.from([0,0,0,1, 0,0,0,0, 0,1,0,1, 0,0,0,0, 220,80,50,255]));
          socket.write(Buffer.concat([Buffer.from([3,0,0,0,0,0,0,6]), Buffer.from('remote')]));
        } else if (type === 4) {
          const symbol = data.readUInt32BE(4), down = data[1] === 1;
          keys.push(down ? symbol : -symbol);
          if (symbol === 0xffe3) ctrl = down;
          if (symbol === 0xffe1) shift = down;
          if (ctrl && shift && down && [67, 86].includes(symbol)) terminalChords.push(symbol);
          if (ctrl && down && symbol === 118) {
            if (supportsDib) bitmapPaste = true;
            else applications.push(clipboardText);
          }
          if (ctrl && down && symbol === 99 && remoteDib) socket.write(extendedCut(imageNotify));
          else if (ctrl && down && symbol === 99) {
            const selected = Buffer.from(selection), header = Buffer.alloc(8);
            header[0] = 3; header.writeUInt32BE(selected.length, 4);
            const reply = Buffer.concat([header, selected]);
            if (holdCopyReply) delayedCopyReply = reply;
            else socket.write(reply);
          }
        } else if (type === 6 && data.readInt32BE(4) < 0) {
          const flags = data.readUInt32BE(8);
          if (flags & (1 << 24)) supportsDib = !!(flags & 8);
          else if (flags === imageNotify) socket.write(extendedCut(imageRequest));
          else if (flags === imageProvide) offeredDib = inflateSync(data.subarray(12), { finishFlush: constants.Z_SYNC_FLUSH });
          else if (flags === imageRequest && remoteDib) socket.write(extendedCut(imageProvide, deflateSync(remoteDib)));
        } else if (type === 6) { clipboardText = data.subarray(8).toString(); pasted.push(clipboardText); }
        step++;
      }
    });
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const js = code => window.webContents.executeJavaScript(code, true);
  const button = (root, label) => `[...document.querySelectorAll(${JSON.stringify(root + ' button')})].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
  async function click(root, label) {
    const target = button(root, label);
    await wait(target + ' && !' + target + '.disabled');
    await js(target + '.click()');
  }
  async function showDirectory() {
    if (await js('!document.querySelector(".lan-connections")?.checkVisibility()')) {
      await js('document.querySelector(".lan-session-controls [aria-label=主机与会话]").click()');
    }
    await wait('document.querySelector(".lan-search input")?.checkVisibility()');
  }
  async function closeFirstSession() {
    await showDirectory();
    const count = await js('document.querySelectorAll(".lan-child-close").length');
    await js('document.querySelector(".lan-child-close").click()');
    const closed = 'document.querySelectorAll(".lan-child-close").length < ' + count;
    await wait('document.querySelector(".confirm-dialog[open]") || ' + closed);
    if (await js('!!document.querySelector(".confirm-dialog[open]")')) {
      await js('document.querySelector(".confirm-dialog[open] .confirm-discard").click()');
    }
    await wait('!document.querySelector(".confirm-dialog[open]") && ' + closed);
  }
  const key = (keyCode, modifiers = []) => {
    window.webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
    if (keyCode === 'Enter') window.webContents.sendInputEvent({ type: 'char', keyCode: '\r' });
    window.webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
  };
  const search = 'document.querySelector(".lan-search input")';
  const fixture = 'document.querySelector(".lan-connection-select[aria-current=true]")';
  const fixtureFocused = fixture + '?.checkVisibility() && document.activeElement===' + fixture
    + ' && ' + fixture + '.querySelector("strong").textContent==="VNC fixture"';
  const waitConnected = async () => {
    await wait('document.querySelector(".lan-vnc-session [role=status]")?.textContent === "VNC 已连接"');
    await wait('document.querySelector(".lan-vnc-screen canvas")?.getContext("2d").getImageData(0,0,1,1).data[0] === 220');
  };
  const submitPassword = async (remember = false) => {
    await wait('document.querySelector(".lan-vnc-login input[name=password]")');
    if (remember) await js('document.querySelector(".lan-vnc-login input[name=remember]").click()');
    await js('document.querySelector(".lan-vnc-login input").value = "fixture"; document.querySelector(".lan-vnc-login").requestSubmit()');
    await waitConnected();
  };
  try {
    const port = server.address().port;
    const { openWorkspace } = navigation(window);
    await openWorkspace('远程主机与终端');
    await click('.lan-heading-actions', '添加主机');
    await js('document.querySelector(".lan-protocol input[value=vnc]").click()');
    assert.equal(await js('document.querySelector(".lan-port input").value'), '5900');
    await js(`for (const [selector,value] of Object.entries({".lan-address input":"127.0.0.1",".lan-port input":"${port}",".lan-host-name input":"VNC fixture"})) {
      const field = document.querySelector(selector);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,value);
      field.dispatchEvent(new Event("input",{bubbles:true}));
    }`);
    await click('.lan-host-form', '保存并连接');
    await wait('!document.querySelector(".lan-host-dialog[open]") && document.querySelector(".lan-connection-select")');
    await submitPassword();
    const cursor = `(() => {
      const display = document.querySelector('.lan-vnc-screen canvas');
      const style = getComputedStyle(display).cursor;
      if (style.startsWith('url(')) return style;
      const root = document.fullscreenElement || document.body;
      const layer = [...root.querySelectorAll('canvas')].find(c => c.style.position === 'fixed' && c.style.pointerEvents === 'none');
      return layer?.width && layer.checkVisibility({visibilityProperty:true}) ? layer.toDataURL() : '';
    })()`;
    async function pointAtDisplay() {
      const point = await js(`(() => {
        const r = document.querySelector('.lan-vnc-screen canvas').getBoundingClientRect();
        return {x:r.x+r.width/2, y:r.y+r.height/2};
      })()`);
      const zoom = window.webContents.getZoomFactor();
      window.webContents.sendInputEvent({type:'mouseMove', x:Math.round(point.x*zoom), y:Math.round(point.y*zoom)});
      await wait(cursor);
    }
    await pointAtDisplay();
    const dot = await js(cursor);
    window.show();
    window.focus();
    window.webContents.focus();
    await wait('document.hasFocus()');
    const full = process.platform === 'darwin' && !window.isFullScreen()
      ? new Promise(resolve => window.once('enter-full-screen', resolve)) : null;
    await js('document.querySelector(".lan-session-controls [aria-label=会话全屏]").click()');
    await wait('document.fullscreenElement && document.querySelector(".lan-dock-tools [role=status]")?.textContent === "VNC 已连接"');
    // Native window resizing and the HTML fullscreen change are asynchronous.
    if (full) await Promise.race([full, new Promise(resolve => setTimeout(resolve, 1800))]);
    await wait('document.hasFocus()');
    assert.ok(await js('document.querySelector(".lan-vnc-screen").clientHeight >= innerHeight - 1'));
    await pointAtDisplay();
    assert.equal(await js(cursor), dot);
    const socket = [...sockets][0];
    // RFB Cursor rectangle: one white pixel followed by its visibility mask.
    const shape = Buffer.alloc(21);
    shape.writeUInt16BE(1, 2);
    shape.writeUInt16BE(1, 8);
    shape.writeUInt16BE(1, 10);
    shape.writeInt32BE(-239, 12);
    shape.fill(255, 16, 19);
    shape[20] = 0x80;
    socket.write(shape);
    await wait(cursor + ' && ' + cursor + ' !== ' + JSON.stringify(dot));
    const transparent = Buffer.from(shape);
    transparent[20] = 0;
    socket.write(transparent);
    await wait(cursor + ' === ' + JSON.stringify(dot));
    const dockHidden = 'document.querySelector(".lan-dock-panel").inert && Number(getComputedStyle(document.querySelector(".lan-dock-handle")).opacity) > 0';
    await wait(dockHidden);
    const topCenter = await js('Math.round(innerWidth/2)');
    const zoom = window.webContents.getZoomFactor();
    const move = y => window.webContents.sendInputEvent({type:'mouseMove', x:Math.round(topCenter*zoom), y:Math.round(y*zoom)});
    if (!await js("matchMedia('(any-pointer: coarse)').matches")) {
      assert.ok(await js('!!document.elementFromPoint(innerWidth/2, 2)?.closest(".lan-vnc-session")'), 'The visible mouse handle passes the top edge through to VNC');
    }
    move(2); move(60);
    await new Promise(resolve => setTimeout(resolve, 240));
    assert.ok(await js(dockHidden), 'Crossing the edge briefly keeps the dock hidden');
    move(2);
    await wait('!document.querySelector(".lan-dock-panel").inert');
    move(220);
    await wait(dockHidden);
    const debug = window.webContents.debugger;
    debug.attach('1.3');
    try {
      await debug.sendCommand('Emulation.setTouchEmulationEnabled', {enabled:true});
      const tap = async y => {
        await debug.sendCommand('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:topCenter, y}]});
        await debug.sendCommand('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
      };
      await tap(6);
      await wait('!document.querySelector(".lan-dock-panel").inert');
      await tap(220);
      await wait(dockHidden);
    } finally {
      await debug.sendCommand('Emulation.setTouchEmulationEnabled', {enabled:false});
      debug.detach();
    }
    move(2);
    await wait('!document.querySelector(".lan-dock-panel").inert');
    await js('document.querySelector(".lan-dock-exits [aria-label=退出全屏]").click()');
    await waitConnected();
    await remote.checkClipboard(window, '.lan-vnc-screen canvas', {
      text: longText, selection,
      pasted: () => applications.length === 1 && applications[0] === longText,
    });
    assert.equal(await js('!!document.querySelector(".lan-session-clipboard")'), false);
    assert.deepEqual(pasted, [longText]);
    // Clipboard errors must leave the screen usable.
    const truncatedCaps = extendedCut(0x1f000001);
    socket.write(truncatedCaps.subarray(0, 6));
    await new Promise(resolve => setTimeout(resolve, 30));
    socket.write(truncatedCaps.subarray(6));
    await wait('document.querySelector(".lan-vnc-session [role=status]")?.textContent.includes("能力消息不完整")');
    const oversized = 40 * 1024 * 1024, header = Buffer.alloc(8), chunk = Buffer.alloc(1024 * 1024);
    header[0] = 3; header.writeUInt32BE(oversized, 4);
    socket.write(header);
    for (let sent = 0; sent < oversized; sent += chunk.length) {
      if (!socket.write(chunk)) await once(socket, 'drain');
    }
    await wait('document.querySelector(".lan-vnc-session [role=status]")?.textContent.includes("超过 4 MiB")');
    // The warning is emitted on the header. Verify that the decoder drained
    // all 40 MiB and rendered the next raw rectangle before timing Ctrl+C.
    socket.write(Buffer.from([0,0,0,1, 0,1,0,0, 0,1,0,1, 0,0,0,0, 99,88,77,255]));
    await wait('document.querySelector(".lan-vnc-screen canvas").getContext("2d").getImageData(1,0,1,1).data[0] === 99');
    await remote.checkClipboard(window, '.lan-vnc-screen canvas', {
      text: 'after oversized clipboard', selection, pasted: () => applications.at(-1) === 'after oversized clipboard',
    });
    const terminalMode = 'document.querySelector(".lan-vnc-menu input[type=checkbox]")';
    const openTools = async () => {
      await js('document.querySelector(".lan-vnc-menu summary").click()');
      await wait('document.querySelector(".lan-vnc-menu .floating-details-panel")?.matches(":popover-open")');
    };
    await openTools();
    await js(terminalMode + '.click()');
    const restoreTerminalClipboard = await preserveClipboard();
    try {
      await clipboard.writeText('terminal paste');
      pressClipboardKey(window, 'C');
      pressClipboardKey(window, 'V');
      for (let i = 0; i < 100 && terminalChords.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 25));
      assert.deepEqual(terminalChords, [67, 86]);
      assert.equal(connections, 1);
    } finally { await restoreTerminalClipboard(); }
    await openTools();
    await js(terminalMode + '.click()');
    // Switching focus with a classic clipboard reply in flight must not drop the selection.
    const restoreUtf8 = await preserveClipboard();
    try {
      await js('document.querySelector(".lan-vnc-screen canvas").focus()');
      await clipboard.writeText('before-remote-copy');
      // sendInputEvent is asynchronous. Hold the peer's reply until the actual
      // Ctrl+C reached the server and the browser has moved focus off the canvas.
      holdCopyReply = true;
      try {
        pressClipboardKey(window, 'C');
        for (let i = 0; i < 100 && !delayedCopyReply; i++) await new Promise(resolve => setTimeout(resolve, 20));
        assert.ok(delayedCopyReply, 'VNC peer should receive Ctrl+C before focus leaves the session');
        // Move focus off the canvas without hiding the live session.
        const back = 'document.querySelector(".lan-session-controls [aria-label=会话全屏]")';
        await wait(back + '?.checkVisibility() && !' + back + '.disabled');
        await js(back + '.focus()');
        assert.ok(await js('document.activeElement===' + back + ' && document.querySelector(".lan-vnc-screen canvas").checkVisibility()'));
        assert.equal(await clipboard.readText(), 'before-remote-copy');
        socket.write(delayedCopyReply);
        for (let i = 0; i < 80 && await clipboard.readText() !== selection; i++) await new Promise(resolve => setTimeout(resolve, 25));
        assert.ok(await clipboard.readText() === selection, 'in-flight VNC Ctrl+C should still reach OS clipboard after focus moves');
      } finally { holdCopyReply = false; delayedCopyReply = undefined; }
      // The active connection stays mounted while focus moves in the tree.
      await showDirectory();
      await js(search + '.focus()');
      await wait('document.activeElement===' + search);
      await window.webContents.insertText('VNC fixture');
      await wait(search + '.value==="VNC fixture" && document.querySelectorAll(".lan-connection-select").length===1');
      key('Tab'); await wait('document.activeElement.getAttribute("aria-label")==="协议筛选"');
      key('Tab'); await wait('document.activeElement.getAttribute("aria-label")==="重置主机筛选"');
      key('Tab'); await wait('document.activeElement.matches(".lan-child-toggle")');
      key('Tab'); await wait(fixtureFocused);
      key('Down');
      await wait('document.activeElement.matches(".lan-child-select[aria-current=true]")');
      key('Enter');
      await wait('document.querySelector(".lan-vnc-screen canvas")?.checkVisibility()');
      // This is the same live session. The status can still contain the
      // oversized-clipboard warning tested above, so verify its frame and controls.
      await wait('document.querySelector(".lan-vnc-screen canvas").getContext("2d").getImageData(0,0,1,1).data[0] === 220');
      await wait(button('.lan-vnc-session', '发送 Ctrl+Alt+Del') + '?.disabled === false');
      assert.equal(connections, 1);
      // Verify text-only server CAPS receives text-only client CAPS (no DIB bit).
      supportsDib = true;
      socket.write(extendedCut(0x1f000001, Buffer.alloc(4)));
      for (let i = 0; i < 80 && supportsDib; i++) await new Promise(resolve => setTimeout(resolve, 20));
      assert.equal(supportsDib, false, 'text-only server should receive text-only client CAPS');
    } finally { await restoreUtf8(); }
    // Real OS PNG -> negotiated DIBv5 -> a different remote selection -> OS PNG.
    const restoreImage = await preserveClipboard();
    try {
      [...sockets][0].write(extendedCut(0x1f000009, Buffer.alloc(8)));
      for (let i = 0; i < 80 && !supportsDib; i++) await new Promise(resolve => setTimeout(resolve, 20));
      assert.ok(supportsDib, 'peer should receive DIB capabilities');
      const png = nativeImage.createFromBitmap(Buffer.from([11,22,33,255]), { width: 1, height: 1 }).toPNG();
      await clipboard.write([new ClipboardItem({ 'image/png': new Blob([png], { type: 'image/png' }) })]);
      await js('document.querySelector(".lan-vnc-screen canvas").focus()');
      pressClipboardKey(window, 'V');
      for (let i = 0; i < 100 && !(offeredDib && bitmapPaste); i++) await new Promise(resolve => setTimeout(resolve, 25));
      assert.ok(bitmapPaste && offeredDib, 'paste should transmit the PNG as DIB and deliver Ctrl+V');
      assert.equal(offeredDib.readUInt32BE(), 128);
      assert.deepEqual([...offeredDib.subarray(-4)], [11,22,33,255]);
      remoteDib = Buffer.from(offeredDib);
      Buffer.from([77,66,55,255]).copy(remoteDib, remoteDib.length - 4);
      pressClipboardKey(window, 'C');
      let pixel;
      for (let i = 0; i < 100 && pixel?.[0] !== 77; i++) {
        await new Promise(resolve => setTimeout(resolve, 25));
        const image = (await clipboard.read()).find(item => item.types.includes('image/png'));
        if (image) pixel = nativeImage.createFromBuffer(Buffer.from(await (await image.getType('image/png')).arrayBuffer())).toBitmap();
      }
      assert.deepEqual([...pixel], [77,66,55,255]);
    } finally { await restoreImage(); }
    const prior = keys.length;
    await click('.lan-vnc-session', '发送 Ctrl+Alt+Del');
    // Drain the complete chord, including modifier releases, before measuring read-only traffic.
    const chord = [0xffe3,0xffe9,0xffff,-0xffff,-0xffe9,-0xffe3];
    const received = () => keys.length >= prior + chord.length && chord.every((value,i)=>keys.at(i-chord.length)===value);
    for (let attempt = 0; attempt < 40 && !received(); attempt++) await new Promise(resolve => setTimeout(resolve, 25));
    assert.ok(keys.includes(0xffff));
    assert.deepEqual(keys.slice(-chord.length),chord);
    await click('.lan-vnc-session', '仅查看');
    await openTools();
    assert.ok(await js(terminalMode + '.disabled'));
    assert.ok(await js(button('.lan-vnc-menu', '发送 Ctrl+Alt+Del') + '.disabled'));
    key('Escape');
    await wait('!document.querySelector(".lan-vnc-menu").open && document.activeElement.matches(".lan-vnc-screen canvas")');
    assert.ok(await js(button('.lan-vnc-session', '发送 Ctrl+Alt+Del') + '.disabled'));
    await js('document.querySelector(".lan-vnc-screen canvas").focus()');
    const readOnlyKeys = keys.length;
    for (const keyCode of ['C','V']) for (const type of ['keyDown','keyUp']) {
      window.webContents.sendInputEvent({ type, keyCode, modifiers: ['control'] });
    }
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.equal(keys.length, readOnlyKeys);
    assert.deepEqual(pasted, [longText, 'after oversized clipboard', 'terminal paste']);
    await click('.lan-vnc-session', '断开连接');
    await click('.lan-vnc-session', '重新连接');
    await submitPassword(true);
    assert.equal(connections, 2);
    await closeFirstSession();
    try { await wait('document.activeElement.matches(".lan-connection-select")'); }
    catch (error) { throw new Error(error.message + ': ' + await js('JSON.stringify({ focused: document.activeElement.outerHTML.slice(0, 240), rows: document.querySelectorAll(".lan-connection-select").length, tabs: document.querySelectorAll(".lan-child-select").length })')); }
    assert.ok(await js(fixtureFocused));
    assert.equal(await js(search + '.value'), 'VNC fixture');
    // Leave the directory unfiltered for the subsequent Telnet/FTP profiles.
    await js('(() => {const el=' + search + ';Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,"");el.dispatchEvent(new Event("input",{bubbles:true}));})()');
    await wait(search + '.value==="" && ' + fixtureFocused);
    key('Enter');
    await waitConnected();
    assert.equal(connections, 3);
    rejectPassword = true;
    await click('.lan-vnc-session', '断开连接');
    await click('.lan-vnc-session', '重新连接');
    await wait('document.querySelector(".lan-vnc-session [role=status]")?.textContent.includes("Password changed")');
    await click('.lan-vnc-session', '重新连接');
    await submitPassword(true);
    assert.equal(connections, 5);
    await closeFirstSession();
    const records = await js('window.devkitDesktop.lanHosts("list")');
    const record = records.data.find(host => host.name === 'VNC fixture');
    assert.equal(record.hasPassword, true);
    await js(`window.devkitDesktop.lanHosts("remove", ${JSON.stringify(record.id)})`);
    const ftp = await (await import('../plugins/file-transfer/fixture.mjs')).ftpFixture();
    ftp.directories.add('/incoming/图纸 归档');
    ftp.files.set('/incoming/图纸 归档/目录中的说明.txt', Buffer.from('nested'));
    ftp.files.set('/incoming/' + '长文件名'.repeat(30) + '.txt', Buffer.alloc(1));
    for (let i = 0; i < 1001; i++) ftp.files.set('/incoming/item-' + i, Buffer.alloc(1));
    const consoleServer = createServer(socket => {
      sockets.add(socket); socket.on('close', () => sockets.delete(socket));
      socket.write('Telnet session ready\r\nLocal sample 03'); socket.pipe(socket);
    }).listen(0, '127.0.0.1');
    await once(consoleServer, 'listening');
    try {
      for (const [mode, address, port] of [['telnet','127.0.0.1',consoleServer.address().port], ['ftp','127.0.0.1',ftp.port], ['serial','COM99999',0]]) {
        await click('.lan-heading-actions', '添加主机');
        await js('document.querySelector(".lan-protocol input[value=' + mode + ']").click()');
        const fields = { '.lan-address input': address, '.lan-host-name input': 'fixture-' + mode };
        if (port) fields['.lan-port input'] = String(port);
        await js('for (const [selector,value] of Object.entries(' + JSON.stringify(fields) + ')) { const field=document.querySelector(selector); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(field,value);field.dispatchEvent(new Event("input",{bubbles:true})); }');
        if (mode === 'serial') assert.equal(await js('!!document.querySelector(".lan-port input")'), false);
        await click('.lan-host-form', mode === 'ftp' ? '保存并连接' : '保存并打开终端');
        await wait('document.querySelector(".lan-child-select[aria-current=true]")?.closest("[data-host-id]")?.textContent.includes("fixture-' + mode + '")');
        if (mode === 'telnet') await wait('document.querySelector(".xterm-rows")?.textContent.includes("Telnet session ready")');
        if (mode === 'telnet') {
          const field='document.querySelector(\".lan-terminal-message input[aria-label=查找终端输出]\")';
          await wait(field+'?.checkVisibility()');
          const fill=query=>js('(()=>{const el='+field+'; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,'+JSON.stringify(query)+'); el.dispatchEvent(new Event("input",{bubbles:true}))})()');
          await fill('SESSION READY');
          await click('.lan-terminal-message','下一行');
          await wait('document.querySelector(".lan-terminal-message output").textContent.includes("终端第 1 行")');
          await wait('document.querySelector(".lan-terminal-message output")?.textContent.includes(" / ")');
          await fill('missing value');
          await click('.lan-terminal-message','上一行');
          await wait('document.querySelector(".lan-terminal-message output")?.textContent === "没有匹配的行"');
          await click('.lan-terminal-message', '关闭查找');
          await wait('!' + field);
          await wait('document.activeElement?.matches(".xterm-helper-textarea")');
          await click('.lan-terminal-message', '查找终端输出');
          await wait(field + '.value === ""');
          await wait('document.activeElement === ' + field);
          assert.equal(await js(`(async () => {
            const input = ${field};
            const next = document.querySelector('.lan-terminal-message .terminal-export');
            input.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }));
            await Promise.resolve();
            next.focus();
            await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
            return !input.isConnected && document.activeElement === next;
          })()`), true, 'closing search must not redirect typing after focus moved');
          await click('.lan-terminal-message', '查找终端输出');
          await wait('document.activeElement === ' + field);
          const folder = await mkdtemp(path.join(tmpdir(), 'devkit-terminal-'));
          const filePath = path.join(folder, 'output.txt');
          const showSaveDialog = electron.dialog.showSaveDialog;
          try {
            let opened = 0;
            electron.dialog.showSaveDialog = async (_owner, { defaultPath }) => {
              assert.match(defaultPath, /^terminal-\d{4}(-\d{2}){5}\.txt$/);
              assert.ok(await js('document.querySelector(".terminal-save .buffer-summary").textContent.includes(' + JSON.stringify(defaultPath) + ')'));
              return { canceled: ++opened === 1, filePath };
            };
            const status = 'document.querySelector(".lan-terminal-message [role=status]")?.textContent';
            for (const cancel of [true, false]) {
              await fill('SESSION READY');
              await click('.lan-terminal-message', '另存终端输出为 TXT');
              await wait('document.querySelector(".terminal-save[open]")');
              assert.ok(!await js('document.querySelector(".terminal-save").textContent.includes("Local sample")'));
              await click('.terminal-save', '选择保存位置');
              if (cancel) {
                await wait(status + '==="已取消保存"');
                await assert.rejects(readFile(filePath), {code:'ENOENT'});
              } else {
                await wait(status + '?.includes("已保存 output.txt")');
                const saved = await readFile(filePath, 'utf8');
                assert.match(saved, /Telnet session ready\nLocal sample 03/);
                assert.equal(await js(status), '已保存 output.txt · ' + saved.split('\n').length + ' 行');
              }
            }
            assert.equal(opened, 2);
            console.log('Terminal TXT cancellation, private confirmation, full buffer and output line count passed.');
          } finally {
            electron.dialog.showSaveDialog = showSaveDialog;
            await rm(folder, { recursive: true, force: true });
          }
          await js('window.devkitPlugins.request("disable","terminal-tools")');
          await wait('!'+field);
          assert.ok(await js('document.querySelector(".xterm-rows").textContent.includes("Telnet session ready")'));
          await js('window.devkitPlugins.request("enable","terminal-tools")');
          await wait(field);
          await wait(field+'.value===""');
          console.log('Terminal lookup, live removal and clean remount passed.');
        }
        if (mode === 'ftp') {
          const local = await mkdtemp(path.join(tmpdir(), 'devkit-dual-'));
          const size = window.getSize(), minimum = window.getMinimumSize();
          const pane = side => '.lan-file-session .sftp-site[aria-label=' + side + ']';
          const entry = (side, name) => 'document.querySelector(' + JSON.stringify(pane(side) + ' .sftp-entry[title="' + name + '"]') + ')';
          const field = name => 'document.querySelector(".lan-file-session [aria-label=' + name + ']")';
          const fill = (name, text, submit = false) => js(`{
            const input = ${field(name)};
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(text)});
            input.dispatchEvent(new Event("input", { bubbles:true }));
            if (${submit}) input.form.requestSubmit();
          }`);
          try {
            await mkdir(path.join(local, '上传目录', '空文件夹'), { recursive: true });
            await writeFile(path.join(local, '上传目录', '测试.txt'), 'uploaded');
            await wait(entry('目标','incoming'));
            assert.ok(await js('document.querySelector(".lan-file-session .sftp-workbench").ariaLabel.includes("明文")'));
            assert.ok(!await js('document.querySelector(".lan-file-session").textContent.includes("预演差异")'));
            await fill('本机路径', local, true);
            await wait(entry('本机','上传目录'));
            await js(entry('目标','incoming') + '.focus()');
            key('F10', ['shift']);
            await wait('document.querySelector(".sftp-menu") && ' + entry('目标', 'incoming') + '.ariaSelected==="true"');
            key('Escape');
            await wait('document.activeElement === '+entry('目标','incoming'));
            await wait('!' + field('目标打开目录') + '.disabled');
            await js(field('目标打开目录') + '.click()');
            await wait('document.querySelector(".lan-file-session").textContent.includes("匹配 1004 项")');
            window.setMinimumSize(360, 600);
            for (const width of [390, 900, 1340]) {
              window.setContentSize(width, 780);
              await wait('Math.abs(innerWidth - ' + width + ') < 2');
              await js('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
              const overflow = await js(`[...document.querySelectorAll('.lan-file-session :is(.sftp-site, .sftp-filter, .sftp-site header, .sftp-queue, .sftp-entry, .sftp-sites)')]
                .filter(el => el.scrollWidth > el.clientWidth + 2).map(el => el.className)`);
              assert.deepEqual(overflow, [], 'File panels at ' + width + 'px: ' + overflow.join(','));
            }
            await fill('目标筛选文件名', '图纸');
            const folder = entry('目标','图纸 归档');
            await js(folder + '.dispatchEvent(new MouseEvent("dblclick", {bubbles:true}))');
            await wait(entry('目标','目录中的说明.txt'));
            await js(field('目标上级目录') + '.click()');
            await wait('document.activeElement === ' + folder + ' && ' + field('目标筛选文件名') + '.value === "图纸"');
            await js(field('目标操作') + '.click()');
            await click('[aria-label=目标文件操作]', '加入传输队列');
            await wait('document.querySelector(".sftp-jobs")?.textContent.includes("图纸 归档")');
            await wait('document.querySelector(".sftp-queue header").textContent.includes("上传 0 · 下载 1")');
            await wait('document.querySelectorAll(".sftp-jobs [data-state=held]").length === 1');
            await click('.sftp-queue', '开始暂存 1 项');
            await wait('document.querySelector(".sftp-queue")?.textContent.includes("成功 (1)")');
            assert.equal(await readFile(path.join(local, '图纸 归档', '目录中的说明.txt'), 'utf8'), 'nested');
            await js(entry('本机','上传目录') + '.click()');
            await click(pane('本机'), '上传');
            await wait('document.querySelector(".sftp-queue")?.textContent.includes("成功 (2)")');
            assert.equal(ftp.files.get('/incoming/上传目录/测试.txt').toString(), 'uploaded');
            assert.ok(ftp.directories.has('/incoming/上传目录/空文件夹'));
            console.log('FTP dual-pane navigation, filtering, large listing, queue, folder download and upload passed.');
          } finally {
            window.setSize(...size);
            window.setMinimumSize(...minimum);
            await rm(local, { recursive:true, force:true, maxRetries:3 });
          }
        }
        if (mode === 'serial') await wait('document.querySelector("[data-session-panel]:not([hidden]) [role=status]")?.textContent.includes("串口")');
      }
      assert.equal(await js('document.querySelectorAll(".lan-child-select").length'), 3);
      await js('document.querySelector(".lan-child-select").click()');
      await wait('document.querySelector("[data-session-panel]:not([hidden]) .xterm-rows")?.textContent.includes("Telnet session ready")');
      while (await js('!!document.querySelector(".lan-child-close")')) await closeFirstSession();
    } finally {
      for (const socket of sockets) socket.destroy();
      await new Promise(resolve => consoleServer.close(resolve)); await ftp.close();
    }
    console.log('Telnet, FTP and serial settings, save-and-connect and simultaneous tabs passed.');
    console.log('VNC session passed: saved profile, RFB authentication, framebuffer, input, view-only, reconnect and focus.');
  } finally {
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => server.close(resolve));
  }
};
