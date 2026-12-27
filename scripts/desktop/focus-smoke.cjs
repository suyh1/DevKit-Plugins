const { hostRequire } = require('./harness.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

module.exports = async function focusSmoke(wc, wait, output, narrow) {
  const run = (code) => wc.executeJavaScript(code, true);
  const previous = await run(
    '({theme:document.documentElement.dataset.theme, style:document.documentElement.dataset.themeStyle})',
  );
  const search = '.kb-search input',
    select = 'select[aria-label=筛选目录]';
  const focus = (selector) => run('document.querySelector(' + JSON.stringify(selector) + ').focus()');
  const key = (keyCode) => {
    wc.sendInputEvent({ type: 'keyDown', keyCode });
    wc.sendInputEvent({ type: 'keyUp', keyCode });
  };
  async function click(selector) {
    const point = await run(`(async () => {
      const field = document.querySelector(${JSON.stringify(selector)});
      field.scrollIntoView({ block: 'center', behavior: 'instant' });
      // Escape can finish closing the native select after :open is cleared.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const r = field.getBoundingClientRect();
      const x = Math.round(r.x + r.width/2), y = Math.round(r.y + r.height/2);
      return { x, y, reachable: field.contains(document.elementFromPoint(x, y)) };
    })()`);
    assert.ok(point.reachable, 'Pointer must reach ' + selector);
    wc.sendInputEvent({ type: 'mouseMove', x: point.x, y: point.y });
    wc.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, x: point.x, y: point.y });
    wc.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, x: point.x, y: point.y });
  }
  function setTheme(theme, style) {
    return run(
      `Object.assign(document.documentElement.dataset, ${JSON.stringify({ theme, themeStyle: style })}) && true`,
    );
  }
  async function checkOutline(selector, highContrast = false) {
    // Older hosts and the default theme use 1px. Installed themes may use 2px.
    const { width, style, token } = await run(`(() => {
      const outline = getComputedStyle(document.querySelector(${JSON.stringify(selector)}));
      const root = getComputedStyle(document.documentElement);
      return {
        width: outline.outlineWidth,
        style: outline.outlineStyle,
        token: root.getPropertyValue('--focus-outline').trim().split(' ')[0],
      };
    })()`);
    assert.ok(token === '2px' || (!highContrast && token === '1px'), selector + ': ' + token);
    assert.equal(style, 'solid', selector);
    assert.equal(width, token, selector);
  }
  const renderedColors = new Set();
  try {
    if (narrow) {
      await run("document.querySelector('.kb-reader-switch[aria-expanded=false]')?.click()");
      await wait(wc, 'document.querySelector(".kb-search input")?.getClientRects().length > 0');
    }
    await click(search);
    await wait(wc, 'document.activeElement.matches(".kb-search input")');
    await run('new Promise(resolve => requestAnimationFrame(() => resolve(true)))');
    assert.ok(await run('document.activeElement.matches(".kb-search input")'), '目录切换后搜索框应保留焦点');
    assert.equal(await run('getComputedStyle(document.activeElement).outlineStyle'), 'none');
    assert.equal(await run('getComputedStyle(document.activeElement).boxShadow'), 'none');
    await click(select);
    await wait(wc, 'document.querySelector("select[aria-label=筛选目录]").matches(":open")');
    key('Escape');
    await wait(
      wc,
      'document.activeElement.matches("select[aria-label=筛选目录]") && !document.activeElement.matches(":open")',
    );
    assert.equal(await run('getComputedStyle(document.activeElement).outlineStyle'), 'none');
    await click('button[aria-label=刷新文档]');
    await wait(wc, 'document.activeElement.matches("button[aria-label=刷新文档]")');
    assert.equal(await run('getComputedStyle(document.activeElement).outlineStyle'), 'none');
    for (const style of hostRequire('./theme-fixtures.cjs').styles) {
      for (const theme of ['light', 'dark']) {
        await setTheme(theme, style);
        await focus(search);
        const edge = await run(`(() => {
          const s=getComputedStyle(document.querySelector('.kb-search'));
          return { color:s.borderBottomColor, rest:s.borderTopColor, width:s.borderBottomWidth, outline:s.outlineStyle };
        })()`);
        assert.equal(edge.outline, 'none');
        assert.ok(parseFloat(edge.width) > 0 && parseFloat(edge.width) <= 1, edge.width);
        assert.notEqual(edge.color, edge.rest, style + ' ' + theme);
        renderedColors.add(edge.color);
        await focus(select);
        const focusState = await run(`(() => {
          const target = document.querySelector("select[aria-label=筛选目录]");
          const css = getComputedStyle(target);
          return { active: document.activeElement === target, focused: target.matches(':focus'),
            mark: css.boxShadow, field: css.getPropertyValue('--field-mark'), transition: css.transition,
            element: document.activeElement?.tagName, windowFocused: document.hasFocus() };
        })()`);
        const { mark } = focusState;
        assert.ok(focusState.active && focusState.focused && mark.includes(edge.color) && mark.includes('inset') && mark.includes('-1px'),
          JSON.stringify({ style, theme, narrow, edge, ...focusState }));
        assert.equal(await run('getComputedStyle(document.activeElement).outlineStyle'), 'none');
        if (style === (narrow ? hostRequire('./theme-fixtures.cjs').styles[2] : 'default') && theme === (narrow ? 'dark' : 'light')) {
          const filename = 'focus-' + (narrow ? 'narrow-dark' : 'desktop-light') + '.png';
          // Wait for theme transitions and Chromium's compositor before capturing the field.
          await run('new Promise(resolve => setTimeout(() => requestAnimationFrame(resolve), 400))');
          await fs.writeFile(path.join(output, filename), (await wc.capturePage()).toPNG());
        }
      }
    }
    assert.equal(renderedColors.size, 24);
    // Tab from the template selector to the adjacent create action, without activating either.
    await focus('select[aria-label=从模板新建]');
    key('Tab');
    await wait(wc, 'document.activeElement.matches(".kb-header .run-button:focus-visible")');
    await checkOutline(':focus');
    wc.debugger.attach();
    try {
      await wc.debugger.sendCommand('Emulation.setEmulatedMedia', {
        features: [{ name: 'forced-colors', value: 'active' }],
      });
      assert.equal(await run('matchMedia("(forced-colors: active)").matches'), true);
      await checkOutline(':focus', true);
      await focus(select);
      await checkOutline(':focus', true);
      await focus(search);
      await checkOutline('.kb-search', true);
      assert.equal(await run('getComputedStyle(document.activeElement).outlineStyle'), 'none');
    } finally {
      await wc.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] });
      wc.debugger.detach();
    }
  } finally {
    await run(`{
      const root=document.documentElement.dataset, previous=${JSON.stringify(previous)};
      for (const [key,value] of [['theme',previous.theme],['themeStyle',previous.style]]) {
        if (value) root[key]=value; else delete root[key];
      }
    }`);
  }
  console.log(
    (narrow ? 'Narrow portal' : 'Desktop') +
      ' passed focus checks in 24 palettes, keyboard navigation and forced colors.',
  );
};
