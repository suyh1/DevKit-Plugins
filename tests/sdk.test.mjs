import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { buildTool, createTool, readTool, runTool } from '../sdk/index.mjs';
import { pack } from '../sdk/package.mjs';
import { readFile } from 'node:fs/promises';

test('create, validate, run and package trusted text tools without bundling private files', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'devkit plugin '));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const tool = await createTool('my-tool', dir);
  await assert.rejects(createTool('my-tool', dir), {code: 'EEXIST'});
  assert.equal(await runTool(tool, '  你好  '), '你好');
  assert.equal(await runTool('examples/unique-lines', '一\r\n二\n一\n'), '一\n二');
  await writeFile(path.join(tool, '.env'), 'private');
  const first = await buildTool(tool);
  assert.deepEqual(await buildTool(tool), first);
  assert.equal(first.filename, 'my-tool-1.0.0.devkit-plugin');
  const zip = await JSZip.loadAsync(await readFile(path.join(tool, 'dist', first.filename)));
  assert.deepEqual(Object.keys(zip.files).sort(), ['index.mjs', 'plugin.json']);
  const {manifest} = await readTool(tool);
  for (const change of [{version:'1'}, {entry:'../index.mjs'}, {apiVersion:2}, {permissions:['shell']}]) {
    await writeFile(path.join(tool, 'plugin.json'), JSON.stringify({...manifest, ...change}));
    await assert.rejects(buildTool(tool));
  }
  for (const name of ['../file','C:/name','plugin.json','NUL.js','unsafe\\name'])
    await assert.rejects(pack(dir, manifest, {[name]:'x'}), /Unsafe/);
  for (const id of ['mermaid', 'ssh-node-linux-x64', 'code-format', '../bad', 'aux'])
    await assert.rejects(createTool(id,dir));
});
