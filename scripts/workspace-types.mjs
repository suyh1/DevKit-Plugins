// Only explicitly versioned public files are SDK inputs. Updating the snapshot
// must never walk host sources or transitively expose their private types.
import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { root } from './descriptors.mjs';

const host = path.resolve(process.env.DEVKIT_HOST_REPO || path.join(root, '../DevKit'));
const files = [
  ['plugin-catalog-v3.mjs', 'sdk/plugin-catalog-v3.mjs'],
  ['plugin-contract-v2.mjs', 'sdk/plugin-contract-v2.mjs'],
  ['sdk/workspace-v1.d.ts', 'sdk/host/workspace-v1.d.ts'],
  ['sdk/workspace-exports-v1.json', 'scripts/workspace-exports.json'],
];
const read = async file => (await readFile(file, 'utf8')).replaceAll('\r\n', '\n');
for (const [source, destination] of files) {
  const contract = await read(path.join(host, 'shared', source));
  const target = path.join(root, destination);
  if (process.argv.includes('--check')) {
    assert.ok(await read(target) === contract, 'Stale SDK file ' + destination + ', run npm run sdk:update');
  } else {
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contract);
  }
}
const declarations = await readdir(path.join(root, 'sdk/host'), { recursive: true });
assert.deepEqual(declarations.filter(file => /\.d\.[cm]?ts$/.test(file)), ['workspace-v1.d.ts']);
console.log('Checked workspace SDK v1, its export list, package contract v2 and signed catalog v3 against DevKit');
