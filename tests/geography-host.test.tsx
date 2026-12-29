import './search-provider';
import { expect, it, vi } from 'vitest';
import catalog from '../dist/catalog-candidate.json';
import { createPluginRegistry } from '@host/shared/workspace-plugins.mjs';
import { createTask, workspaceSnapshot, importWorkspace } from '@host/src/workbench';
import { setToolClients } from '@host/src/tool-clients';
import { activeCatalog } from '@host/src/active-catalog';
import { toolWorkerUrl } from '@host/src/tool-plugins';

it('shows only registered tools and keeps core tools available', () => {
  const core = activeCatalog(createPluginRegistry([]));
  const registry = createPluginRegistry(catalog.plugins);
  const enabled = activeCatalog(registry);
  for (const [id, ids] of Object.entries({
    excel:['excel-inspect'], parquet:['parquet-view'], 'sqlite-viewer':['sqlite-inspect'], 'font-inspector':['font-inspect'],
    'image-tools':['image-compress','pixel-diff','favicon-kit'], geography:['geojson-map','geo-coordinates','coord-convert'],
    'svg-optimizer':['svg-optimize'], 'code-format':['code-format'],
  })) for (const tool of ids) {
    expect(core.hasTool(tool), tool).toBe(false);
    expect(registry.tools[tool], tool).toBe(id);
    expect(enabled.tools.some(t => t.id === tool), tool).toBe(true);
  }
  for (const id of ['vision-sim','qr-code','zip-inventory','csv-json','text','json','json-path','json-schema','type-json','json-code']) {
    expect(core.hasTool(id), id).toBe(true);
    expect(registry.tools[id]).toBeUndefined();
  }
  expect(enabled.hasTool('db-workbench')).toBe(false);
});

it('resolves worker assets from the host registration and excludes renderers', ({ onTestFinished }) => {
  vi.stubGlobal('document', { baseURI: 'https://test.invalid/' });
  onTestFinished(() => { vi.unstubAllGlobals(); });
  const registry = createPluginRegistry([]);
  const state = { registry, plugins: [
    { id: 'coordinate-provider', capability: 'tool-worker-v1' },
    { id: 'renderer', capability: 'mermaid-v1' },
  ] };
  expect(toolWorkerUrl('geo-coordinates', state)).toBeUndefined();
  registry.tools['geo-coordinates'] = 'coordinate-provider';
  expect(toolWorkerUrl('geo-coordinates', state)).toContain('/official-plugins/assets/coordinate-provider/tool.js?');
  registry.tools['mermaid-diagram'] = 'renderer';
  expect(toolWorkerUrl('mermaid-diagram', state)).toBeUndefined();
  delete registry.tools['geo-coordinates'];
  expect(toolWorkerUrl('geo-coordinates', state)).toBeUndefined();
});
