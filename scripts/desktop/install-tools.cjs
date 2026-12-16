const assert = require('node:assert/strict');
module.exports = async ({window,tools,install,waitFor}) => {
        const diagram = '.tool-card[data-motion-key=mermaid-diagram]';
        // Dual-purpose tools contribute workspaces too. The workspace suite
        // asserts absence before installing that entire set itself.
        const deferred = new Set(process.env.DEVKIT_TEST_WORKSPACE_PLUGINS_ONLY === '1'
          ? JSON.parse(process.env.DEVKIT_TEST_WORKSPACE_PACKAGES || '[]') : []);
        for (const plugin of tools) {
          if (deferred.has(plugin.id)) continue;
          if (plugin.id === 'mermaid') {
            assert.equal(await window.webContents.executeJavaScript(`!!document.querySelector("${diagram}")`), false);
            await install(plugin, process.env.DEVKIT_TEST_DIAGRAM_ONLY === '1');
            await waitFor(`!!document.querySelector("${diagram}")`);
          } else await install(plugin);
        }
};
