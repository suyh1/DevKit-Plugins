import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import catalog from '../dist/catalog-candidate.json';
import { createPluginRegistry } from '@host/shared/workspace-plugins.mjs';
import { syncDesktopEntries } from '@host/src/desktop-entries';
import { activeCatalog } from '@host/src/active-catalog';
import { searchToolResults, searchWorkspaceResults } from '@host/src/discovery';

// Exercise the same registry diff as the renderer, without loading the smart search provider.
const packages = catalog.plugins.filter(p => !['theme','ui'].includes(p.kind));
const ids = [...new Set(packages.map(p => p.logicalId))];
const read = (file: string) => readFileSync(new URL('../' + file,import.meta.url));
function activate(plugins: typeof packages) {
  const registry = createPluginRegistry(plugins);
  const entries = plugins.flatMap(p => (p.desktop ?? []).map(e => ({
    ...e, name:e.name || p.name, description:e.description || p.description, provider:p.id, declared:true
  })));
  syncDesktopEntries(entries, registry, plugins);
  return activeCatalog(registry);
}

describe.each(ids)('%s standalone identity, guide and built-in search', id => {
  it('verifies the package and removes every desktop result when its owner is absent', () => {
    const own = packages.filter(p => p.logicalId === id);
    const guide = JSON.parse(read('plugins/'+id+'/plugin.json').toString());
    for (const field of ['name','description','entry','input','output']) {
      for (const lang of ['','En']) expect(guide[field+lang]?.trim(),field+lang).toBeTruthy();
    }
    for (const p of own) {
      expect(createHash('sha256').update(read('dist/'+p.filename)).digest('hex')).toBe(p.sha256);
      expect(p.permissions ?? []).toEqual(guide.permissions ?? []);
    }
    const entryOwner = own[0];
    const entries = entryOwner.desktop ?? [];
    const declared = [...(entryOwner.contributes.tools ?? []),...(entryOwner.contributes.workspaces ?? [])];
    expect(entries.map(e => e.id).sort()).toEqual(declared.sort());
    if (!entries.length) return;
    for (const enabled of [true,false,true]) {
      const active = activate(enabled ? [entryOwner] : []);
      for (const e of entries) {
        const query=e.name || entryOwner.name;
        const tool=e.group==='tools';
        expect(tool ? active.hasTool(e.id) : active.hasWorkspace(e.id),e.id).toBe(enabled);
        const results = tool ? searchToolResults(query,[],[],null) : searchWorkspaceResults(query,null);
        expect(results.some(r => r.item.id===e.id), e.id+' / '+query).toBe(enabled);
      }
    }
  });
});

