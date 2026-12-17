import assert from 'node:assert/strict';
import test from 'node:test';
import contract from '../scripts/workspace-exports.json' with { type: 'json' };
import * as react from 'react';
import * as jsx from 'react/jsx-runtime';
import { descriptors } from '../scripts/descriptors.mjs';
import { bindings, buildWorkspace } from '../scripts/build-workspace.mjs';

const allowed = new Set([...bindings,'react','react-dom','react/jsx-runtime','@codemirror/view']);
for (const spec of (await descriptors()).filter(p => p.capability === 'workspace-ui-v1')) {
  test(spec.id + ' exports a self-contained workspace with explicit host imports', async () => {
    assert.equal(spec.kind, 'workspace');
    assert.equal(spec.apiVersion, 4);
    const files = spec.components ? await buildWorkspace(spec) : await (await import('../plugins/' + spec.id + '/build.mjs')).buildPlugin();
    assert.equal(Object.hasOwn(files,'ui.css'), spec.styles === true || ['project-todos','project-archive','git-remote-batch','git','documents','relay','whiteboard','remote-desktop','db-workbench','incident-blackbox','audit-release','protocol-lab','terminal-tools'].includes(spec.id));
    if(spec.id==='remote-desktop'){
      for(const selector of ['.lan-rdp-viewport','.lan-vnc-screen','.lan-session-clipboard'])assert.ok(files['ui.css'].includes(selector),selector);
    }
    const module = await import('data:text/javascript;base64,' + Buffer.from(files['ui.js']).toString('base64'));
    for (const key of module.bindings) assert.ok(allowed.has(key), key);
    assert.ok(module.bindings.includes('react/jsx-runtime'));
    // noVNC needs the browser feature probes also used by the clipboard tests.
    const globals = {
      window: { location: {href:'http://127.0.0.1/'}, isSecureContext:true, addEventListener(){}, removeEventListener(){} },
      document: {documentElement:{style:{}}, createElement:()=>({style:{},getContext:()=>null}), addEventListener(){}, removeEventListener(){}},
      MutationObserver: class { observe(){} disconnect(){} },
    };
    if (spec.id === 'remote-desktop') Object.assign(globalThis, globals);
    try {
      const reads = new Set();
      const host = Object.fromEntries(module.bindings.map(name => [name,
        new Proxy({}, { get(_, key) {
          assert.ok(contract[name].includes(key), name + ' unexpected export ' + String(key));
          reads.add(name + ':' + key);
        } }),
      ]));
      const exported = await module.createWorkspace({ ...host, react, 'react/jsx-runtime':jsx });
      if (spec.id === 'documents') assert.ok(reads.has('devkit:v1/Skeleton:default'), 'React defaults must resolve to the component, not the namespace');
      if (spec.components) assert.deepEqual(Object.keys(exported).sort(), [...spec.components].sort());
      else assert.equal(Object.keys(exported).length, 1);
      for (const component of Object.values(exported)) assert.equal(typeof component, 'function');
    } finally {
      if (spec.id === 'remote-desktop') for (const key of Object.keys(globals)) delete globalThis[key];
    }
  });
}

test('unused screen capture leaves the signed bytes of file-saving workspaces unchanged', async () => {
  const spec = (await descriptors()).find(p => p.id === 'fleet-radar');
  const current = await buildWorkspace(spec);
  const names = contract['devkit:v1/files'];
  assert.ok(names.includes('captureRegion'));
  assert.match(current['ui.js'], /devkit:v1\/files/);
  try {
    contract['devkit:v1/files'] = names.filter(name => name !== 'captureRegion');
    assert.equal((await buildWorkspace(spec))['ui.js'] === current['ui.js'], true);
  } finally {
    contract['devkit:v1/files'] = names;
  }
});

test('collaboration renderers carry their own styles without host asset paths',async()=>{
  const plugins=await descriptors();
  for(const [id,marker] of [['mock-data','.mock-layout'],['relay','.relay-modes'],['whiteboard','.board-layout'],
    ['whiteboard','.board-comparison'],['git','.git-heading'],['documents','.kb-document-actions'],
    ['db-workbench','.redis-inline-value'],['db-workbench','.redis-value-toggle']]){
    const files=await buildWorkspace(plugins.find(p=>p.id===id));
    assert.ok(files['ui.css'].includes(marker),id);
    assert.doesNotMatch(files['ui.css'],/url\(\s*['"]?\.\.?\//);
  }
});
