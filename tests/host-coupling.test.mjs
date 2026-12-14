import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditRules, newBindings } from '../scripts/check-host-coupling.mjs';
import { verifyAdapter } from '../scripts/catalog.mjs';

const check = auditRules([{id:'acme-kit',contributes:{protocols:['demo-link'],tools:['git'],workspaces:['board']},
  permissions:[{id:'purge-own'}]}]);
test('candidate extensions cannot add host routing, imports, CSS or permission checks',()=>{
  for(const [file,line] of [
    ['src/a.ts',"if (id === 'acme-kit') open()"],
    ['server/route.mjs','case "demo-link":'],
    ['scripts/run.mjs',"import './DevKit-Plugins/plugins/other/index.js'"],
    ['src/client.ts',"if (services.board.enabled) open()"],
    ['shared/types.d.mts',"'demo-link' | 'demo-other'"],
    ['shared/config.ts',"const fields = { board: ['write'] }"],
    ['shared/session.ts',"access['purge-own']"],
    ['src/a.css','.board-editor {display:block}'],
    ['.github/workflows/a.yml','run: node test "acme-kit"'],
  ]) assert.ok(check(file,line).length,line);
  assert.deepEqual(check('docs/guide.md','Use git to retrieve ZIP archives via HTTP.'),[]);
  assert.deepEqual(check('scripts/ci.mjs',"spawn('git', ['status'])"),[]);
});
test('duplicate and moved violations cannot consume a historic fingerprint twice',()=>{
  assert.deepEqual(newBindings([{hash:'a'},{hash:'b'},{hash:'a'}],['a']),[{hash:'b'},{hash:'a'}]);
});

import { publicAdapterDeclarations } from '../scripts/check-host-coupling.mjs';
import { adapterTypes, matchesAdapter } from '../sdk/plugin-contract-v2.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
test('wire IDs and package APIs stay exact and literal routing remains detectable', () => {
  const contracts = {
    worker: { kind: 'tool', apiVersion: 3, capability: 'tool-worker-v1' },
    panel: { kind: 'workspace', apiVersion: 4, capability: 'workspace-ui-v1' },
    search: { kind: 'enhancement', apiVersion: 2, capability: 'task-search-v1' },
    nodeRuntime: { kind: 'runtime', apiVersion: 1, capability: 'ssh-node-v1' },
  };
  assert.ok(Object.isFrozen(adapterTypes));
  assert.deepEqual(Object.keys(adapterTypes), Object.keys(contracts));
  const detect = auditRules(Object.values(contracts));
  for (const [name, spec] of Object.entries(contracts)) {
    assert.equal(adapterTypes[name], spec.capability);
    assert.ok(matchesAdapter(spec, name));
    assert.doesNotThrow(() => verifyAdapter(spec));
    assert.throws(() => verifyAdapter({...spec, apiVersion: spec.apiVersion + 1}), /Invalid adapter contract/);
    assert.ok(!matchesAdapter(spec, 'constructor'));
    for (const change of [{kind: 'other'}, {kind: [spec.kind]}, {capability: [spec.capability]}, {apiVersion: String(spec.apiVersion)},
      {apiVersion: spec.apiVersion + 1}, {capability: spec.capability.replace('-v1', '-v2')}])
      assert.ok(!matchesAdapter({...spec, ...change}, name));
    assert.deepEqual(detect('server/route.mjs', `if (capability === '${spec.capability}')`), ['binding:' + spec.capability]);
  }
  assert.doesNotThrow(() => verifyAdapter({kind:'runtime', capability:'other-runtime-v1', apiVersion:1}));
});

test('only a literal SDK block qualifies, never a provider, permission, branch or another file', t=>{
  const host=mkdtempSync(path.join(tmpdir(),'contract-audit-'));
  t.after(()=>rmSync(host,{recursive:true,force:true}));
  mkdirSync(path.join(host,'shared'));
  const file='shared/plugin-contract-v2.mjs';
  const source=['export const adapterTypes = Object.freeze({',...Object.entries(adapterTypes)
    .map(([k,v])=>"  "+k+": '"+v+"',"),'});'].join('\n');
  writeFileSync(path.join(host,file), source);
  const hit={file,line:2,codes:['binding:'+adapterTypes.worker]};
  const declaration=publicAdapterDeclarations(host,[]);
  assert.ok(declaration(hit));
  assert.ok(!declaration({...hit,file:'src/provider.ts'}));
  assert.ok(!declaration({...hit,line:3}));
  assert.ok(!publicAdapterDeclarations(host,[{id:adapterTypes.worker}])(hit));
  assert.ok(!publicAdapterDeclarations(host,[{permissions:[{id:adapterTypes.worker}]}])(hit));
  writeFileSync(path.join(host,file),source.replace('worker:',"worker: id ==="));
  assert.ok(!publicAdapterDeclarations(host,[])(hit));
});
