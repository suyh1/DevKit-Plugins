// Use the visible control, including when a compact layout puts it in the input menu.
module.exports = async function selectExample(window, { optional = false } = {}) {
  const result = await window.webContents.executeJavaScript(`(() => {
    const pane = document.querySelector('.task-pane:not([hidden])');
    const visible = button => button.checkVisibility({ visibilityProperty: true }) && !button.closest('[inert]');
    const find = () => [...pane.querySelectorAll('.editor-footer button, .rp-commands button, .doc-edit-tools button, .rp-input-menu button')]
      .find(button => /^(填入示例|示例|载入示例数据)$/.test(button.textContent.trim()) && visible(button));
    const menu = pane.querySelector('.rp-input-menu > button');
    if (!find() && menu && visible(menu) && menu.getAttribute('aria-expanded') !== 'true') menu.click();
    const sample = find();
    if (!sample) return menu || pane.querySelector('.doc-edit-tools') ? 'missing' : 'none';
    if (sample.matches(':disabled')) return 'disabled';
    sample.scrollIntoView({ block: 'nearest' });
    sample.focus({ preventScroll: true });
    sample.click();
    return 'clicked';
  })()`, true);
  if (result !== 'clicked' && !(optional && result === 'none')) {
    throw Error('Example action in the active tool is ' + result);
  }
};
