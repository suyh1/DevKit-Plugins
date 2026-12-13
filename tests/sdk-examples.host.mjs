import assert from 'node:assert/strict';
import test from 'node:test';
import { generateKeyPairSync, sign } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { buffer } from 'node:stream/consumers';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import * as jsx from 'react/jsx-runtime';
import { buildExamples } from './sdk-examples.mjs';
import { fromHost } from './services/host.mjs';
import { digest } from '../sdk/package.mjs';
import { entryKey } from '../sdk/plugin-contract-v2.mjs';

test('isolated signatures admit new tools, UI, terminal, search and runtime providers through public interfaces', async t => {
  const { temp, out, data } = await buildExamples(t, true);
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const signature = sign(null, Buffer.from(JSON.stringify(data)), privateKey).toString('base64');
  await writeFile(path.join(out, 'official-plugins.json'), JSON.stringify({ ...data, signature }));
  const { configureOfficialPlugins } = await fromHost('server/official-plugins.mjs');
  const store = configureOfficialPlugins(path.join(temp, 'profile'), { publicKey, devPackages: undefined, fetchPackage: () => assert.fail() });
  for (const item of data.plugins) {
    await store.importFile(path.join(out, item.filename));
    assert.equal(store.current(item.id).sha256, item.sha256);
  }
  const { registry } = store.snapshot();
  const load = (id, asset) => import(pathToFileURL(store.file(id, asset)));
  assert.ok(registry.ambiguous.includes('tools/demo-upper'));
  for (const item of data.plugins.filter(p => p.kind === 'tool')) {
    const route = entryKey(item, 'tools', 'demo-upper');
    assert.equal(registry.entries[route].provider, item.id);
    let result;
    globalThis.self = { postMessage(value) { result = value; } };
    try {
      await load(item.id, 'tool.js');
      await self.onmessage({ data: { id: 'demo-upper', input: 'Hello', options: {} } });
      assert.deepEqual(result, { output: item.id === 'demo-upper' ? 'HELLO' : 'hello' });
    } finally { delete globalThis.self; }
  }
  const ui = await load('demo-panel', 'ui.js');
  const { DemoPanel } = await ui.createWorkspace({
    'react/jsx-runtime': jsx, 'devkit:v1/timestamp': await fromHost('shared/file-timestamp.mjs'),
  });
  const rendered = DemoPanel({ active: true });
  assert.match(rendered.props.title, /^\d{14}$/);
  assert.equal(rendered.props.children, 'Hello, DevKit!');
  const { openProtocol } = await fromHost('server/protocol-driver-host.mjs');
  const opened = await openProtocol({ mode: 'suyh1/demo-wire/protocols/echo', provider: 'suyh1/demo-wire', address: 'localhost', port: 7 }, { session: 'terminal' }, store);
  try {
    const received = once(opened.stream, 'data');
    opened.stream.write('hello');
    assert.equal((await received)[0].toString(), 'hello');
    await assert.rejects(store.change('demo-wire', 'disable'), /插件正在处理任务/);
  } finally { await opened.dispose(); }
  await store.change('demo-wire', 'disable');
  await assert.rejects(openProtocol({ mode: 'echo' }, {}, store));
  await store.change('demo-wire', 'enable');
  const search = store.searchProvider();
  assert.equal(search.id, 'letter-index');
  const index = (await load(search.id, 'client.js')).register({});
  index.setDesktopActions([{ name: 'red' }, { name: 'blue' }]);
  assert.deepEqual(index.inspectContent('blu').suggestions, [{ name: 'blue' }]);
  const { sshNodeAsset } = await fromHost('server/ssh-node-runtimes.mjs');
  const runtime = await sshNodeAsset(process.platform + '-' + process.arch);
  assert.equal(runtime.version, process.versions.node);
  const actual = await runtime.withPlugin(async () => digest(await buffer(runtime.stream())));
  assert.equal(actual, digest(await readFile(process.execPath)));
  assert.equal(actual, runtime.sha256);
});
