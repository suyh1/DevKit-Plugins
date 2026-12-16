const catalogModes = ['archive', 'workspace-pages', 'mermaid', 'todo-plugin', 'geography'];
export function selectedSuite(mode) {
  if (mode === 'vnc') return { DEVKIT_TEST_SESSIONS_ONLY:'1' };
  if (!catalogModes.includes(mode)) return;
  const id = mode === 'mermaid' ? 'DIAGRAM' : mode.toUpperCase().replaceAll('-', '_');
  return { DEVKIT_TEST_CATALOG_ONLY:'1', DEVKIT_TEST_CATALOG_MODE:mode, ['DEVKIT_TEST_' + id + '_ONLY']:'1' };
}

export async function prepare(environment, packages, supportedPlugin) {
  for (const arg of process.argv.slice(2)) {
    const match = /^--([a-z-]+)-only$/.exec(arg);
    if (match) Object.assign(environment, selectedSuite(match[1]));
  }
  const full = !process.argv.some(arg => arg.endsWith('-only'));
  const toolTests = full || ['geography','analysis','features','basic-tools','tool-plugins','workbench','design'].some(scope => process.argv.includes('--' + scope + '-only'));
  const diagramTests = full || ['analysis','basic-tools','mermaid','workbench'].some(scope => process.argv.includes('--' + scope + '-only'));
  if (toolTests || diagramTests) {
    const { testPackage } = await packages();
    const { catalog:plugins }=await packages();
    const ids = plugins.filter(p => (toolTests && p.kind === 'tool') || (diagramTests && p.id === 'mermaid')).map(p => p.id);
    await Promise.all(ids.map(id => testPackage(id)));
    environment.DEVKIT_TEST_TOOL_PACKAGES = JSON.stringify(ids);
  }
  const workspaceScopes = ['workspace-plugins','dev-docs','logs','git','archive','workspace-pages','shared-flows','collaboration','sessions','vnc','inventory','design','sharing-settings','workbench','navigation','search','features'];
  environment.DEVKIT_TEST_WORKSPACE_PLUGINS_ONLY = process.argv.includes('--workspace-plugins-only') ? '1' : '';
  if (environment.DEVKIT_TEST_WORKSPACE_PLUGINS_ONLY) {
    const { testPackage } = await packages();
    await testPackage('task-search');
    environment.DEVKIT_TEST_TOOL_PACKAGES = JSON.stringify(['task-search']);
  }
  if (full || workspaceScopes.some(scope => process.argv.includes('--' + scope + '-only'))) {
    const { testPackage } = await packages();
    const {catalog}=await packages();
    const ids = catalog.filter(p => (p.apiVersion === 4 || p.contributes.workspaces?.length && p.kind === 'tool' ||
      environment.DEVKIT_TEST_SESSIONS_ONLY === '1' && (p.contributes.protocols?.length || p.featureViews?.length)) && supportedPlugin(p)).map(p => p.id);
    // The full run installs search during search-smoke. Focused design checks
    // need the same provider before pasting content on the home screen.
    if (process.argv.includes('--workbench-only') || process.argv.includes('--design-only')) {
      if (!ids.includes('task-search')) ids.push('task-search');
    }
    for (let start=0; start<ids.length; start+=5) await Promise.all(ids.slice(start,start+5).map(id => testPackage(id)));
    environment.DEVKIT_TEST_WORKSPACE_PACKAGES = JSON.stringify(ids);
  }
  const scopes = ['design','sharing-settings','todo-plugin','shared-flows','archive','workspace-pages','navigation','search','workbench'];
  if (full || scopes.some(scope => process.argv.includes('--' + scope + '-only'))) {
    const { testPackage } = await packages();
    await testPackage('project-todos');
    if (full || process.argv.includes('--search-only')) await testPackage('task-search');
  }
}
