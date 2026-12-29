import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { adapterTypes } from '../sdk/plugin-contract-v2.mjs';
import { root, readJson } from '../scripts/descriptors.mjs';

const run = promisify(execFile);

// Build outside both repositories using only the public scripts, vocabulary,
// SDK and installed dependencies. The fixture has its own empty release index.
export async function buildExamples(t, adapters = false) {
  const temp = await mkdtemp(path.join(tmpdir(), 'sdk-examples-'));
  t.after(() => rm(temp, { recursive: true, force: true, maxRetries: 4 }));
  const cwd = path.join(temp, 'source'), out = path.join(temp, 'output');
  const file = (...parts) => path.join(cwd, ...parts);
  const packageFile = (id, name) => file('plugins', id, name);
  await mkdir(file('registry'), { recursive: true });
  for (const name of ['scripts', 'sdk', 'package.json', ...['categories','domains','tags','entry-groups'].map(key => 'registry/' + key + '.json')])
    await cp(path.join(root, name), file(name), { recursive: true });
  await writeFile(file('registry', 'versions.json'), '{}');
  await symlink(path.join(root, 'node_modules'), file('node_modules'), 'junction');
  const names = ['demo-upper','demo-panel','demo-wire'];
  for (const id of names) await cp(path.join(root, 'examples', id), file('plugins',id), { recursive: true });
  const duplicate = 'another-transform';
  await cp(file('plugins','demo-upper'), file('plugins',duplicate), { recursive: true });
  const spec = await readJson(packageFile(duplicate,'plugin.json'));
  await writeFile(packageFile(duplicate,'plugin.json'), JSON.stringify({ ...spec, id: duplicate, logicalId: duplicate }));
  const tool = packageFile(duplicate, 'tool.ts');
  await writeFile(tool, (await readFile(tool, 'utf8')).replace('toUpperCase', 'toLowerCase'));
  names.push(duplicate);
  if (adapters) {
    // Exercise two deployment interfaces under package IDs with no connection
    // to any business package. Use this process's actual Node binary locally.
    for (const [id, kind, capability, apiVersion] of [
      ['letter-index', 'enhancement', adapterTypes.search, 2],
      ['local-engine', 'runtime', adapterTypes.nodeRuntime, 1],
    ]) {
      names.push(id);
      const { tools, desktop, ...guide } = spec;
      await mkdir(packageFile(id, 'client'), { recursive: true });
      await writeFile(packageFile(id, 'plugin.json'), JSON.stringify({
        ...guide, kind, capability, apiVersion, id, logicalId: id, primaryEntry: 'features/' + capability,
        ...(kind === 'runtime' ? { targets: [process.platform + '-' + process.arch] } : { client: true, webAssets: ['worker.js'] }),
      }));
      if (kind === 'runtime') {
        await writeFile(packageFile(id, 'build.mjs'), `
          import { gzipSync } from 'node:zlib';
          import { readFile } from 'node:fs/promises';
          import { digest } from '../../sdk/package.mjs';
          const bytes = await readFile(process.execPath);
          export const runtimeInfo = () => ({ nodeVersion: process.versions.node, nodeSha256: digest(bytes) });
          export const buildPlugin = () => ({ 'runtime.gz': gzipSync(bytes, {level: 1}), LICENSE: 'Isolated test fixture, local Node binary only' });`);
      } else {
        await writeFile(packageFile(id, 'build.mjs'), "export const buildPlugin = () => ({ 'worker.js': 'self.onmessage = event => postMessage(event.data)' });");
        await writeFile(packageFile(id, 'client/index.ts'), `
          let items: { name: string }[] = [];
          export function setDesktopActions(entries: { name: string }[]) { items = entries; }
          export const inspectContent = (query: string) => ({ suggestions: items.filter(x => x.name.includes(query)) });`);
      }
    }
  }
  const env = { ...process.env, DEVKIT_HOST_REPO: file('missing-host') };
  await run(process.execPath, ['scripts/build.mjs', '--dev-output', out, ...names], { cwd, env });
  const data = await readJson(path.join(out, 'dev-plugins.json'));
  assert.equal(data.plugins.length, names.length);
  await cp(out, file('dist'), { recursive: true });
  assert.equal(data.schema, 3);
  assert.equal(data.type, 'development');
  // This isolated checkout has no release locks or signing key. Exercise the
  // development verifier against the complete set of local example adapters.
  await writeFile(file('dist','catalog-candidate.json'), JSON.stringify({
    schema: 3, type: 'candidate', plugins: data.plugins,
  }));
  const verified = await run(process.execPath, ['scripts/verify.mjs','--development'], { cwd, env });
  for (const item of data.plugins) assert.ok(verified.stdout.includes(item.filename));
  return { temp, cwd, out, data, env };
}
