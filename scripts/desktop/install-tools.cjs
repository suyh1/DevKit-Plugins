const assert = require('node:assert/strict');
module.exports = async ({window,tools,install,waitFor}) => {
        const diagram = '.tool-card[data-motion-key=mermaid-diagram]';
        for (const plugin of tools) {
          if (plugin.id === 'mermaid') {
            assert.equal(await window.webContents.executeJavaScript(`!!document.querySelector("${diagram}")`), false);
            await install(plugin, process.env.DEVKIT_TEST_DIAGRAM_ONLY === '1');
            await waitFor(`!!document.querySelector("${diagram}")`);
          } else await install(plugin);
        }
};
