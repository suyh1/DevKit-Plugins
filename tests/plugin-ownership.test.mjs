import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { buildTool } from '../scripts/build-tool.mjs';
import { buildWorkspace } from '../scripts/build-workspace.mjs';
import { descriptors, root } from '../scripts/descriptors.mjs';
import { selectedSuite } from '../scripts/desktop/plan.mjs';
import { buildPlugin as buildInventory } from '../plugins/fleet-radar/build.mjs';
import { digest } from '../sdk/package.mjs';
import { execFileSync } from 'node:child_process';

test('one package owns both the workspace and its content-addressed private helper', async () => {
  const assets = await buildInventory();
  const modules = Object.keys(assets).filter(name => name.startsWith('server/ssh-'));
  assert.equal(modules.length,1);
  assert.ok(assets['ui.js']);
  const code = assets[modules[0]];
  assert.equal(modules[0], 'server/ssh-inventory-' + digest(code) + '.mjs');
  const input = Buffer.from(JSON.stringify({envKeys:['DEVKIT_TEST_VARIABLE']})).toString('base64url');
  const value = 'fixture-sample';
  const stdout = execFileSync(process.execPath,['--input-type=module','-',input],{
    input:code, windowsHide:true, timeout:15000, encoding:'utf8',
    env:{...process.env,DEVKIT_TEST_VARIABLE:value},
  });
  assert.ok(!stdout.includes(value));
  const result = JSON.parse(stdout);
  assert.equal(result.envHashes.DEVKIT_TEST_VARIABLE,'SET#'+digest(value).slice(0,8));
  assert.equal(result.metrics.arch,process.arch);
});

test('independent packages include the corresponding notices and attribution', async () => {
  const specs = await descriptors();
  const spec = id => specs.find(p => p.id === id);
  const notice = async file => (await readFile(new URL('../' + file, import.meta.url),'utf8')).replaceAll('\r\n','\n');
  const remote = await buildWorkspace(spec('remote-desktop'));
  assert.equal(remote['licenses/guacamole.txt'], await notice('plugins/remote-desktop/guacamole-LICENSE.md'));
  assert.equal(remote['licenses/novnc.txt'], await notice('plugins/remote-desktop/novnc-LICENSE.txt'));
  assert.ok(remote['licenses/novnc.txt'].includes(remote['licenses/@novnc/novnc.txt'].trim()));
  const geo = await buildTool(root, spec('geography'));
  const aggregate = await notice('docs/guides/geographiclib-license.txt');
  for (const name of ['geographiclib-geodesic', 'geographiclib-dms']) {
    assert.ok(aggregate.includes(geo['licenses/' + name + '.txt'].trim()));
  }
  const sample = await buildTool(root, spec('mock-data'));
  assert.equal(sample['licenses/@faker-js/faker.txt'], await notice('docs/guides/faker-license.txt'));
});

test('the plugin repository selects each specialized desktop suite', () => {
  for (const mode of ['mermaid', 'todo-plugin', 'geography', 'archive', 'workspace-pages']) {
    assert.equal(selectedSuite(mode).DEVKIT_TEST_CATALOG_MODE, mode);
    assert.equal(selectedSuite(mode).DEVKIT_TEST_CATALOG_ONLY, '1');
  }
  assert.equal(selectedSuite('vnc').DEVKIT_TEST_SESSIONS_ONLY,'1');
  assert.equal(selectedSuite('mermaid').DEVKIT_TEST_DIAGRAM_ONLY,'1');
  assert.equal(selectedSuite('unknown'),undefined);
});
