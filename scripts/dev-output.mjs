import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { json } from '../sdk/package.mjs';
import { root } from './descriptors.mjs';

// Resolve existing parents before creating any directories. A link to dist/
// must not let a development build write into the release tree.
async function resolveDestination(dir) {
  try { return await realpath(dir); }
  catch (error) {
    const parent = path.dirname(dir);
    if (error.code !== 'ENOENT' || parent === dir) throw error;
    return path.join(await resolveDestination(parent), path.basename(dir));
  }
}

function checkLocation(dir, repo) {
  const relative = path.relative(repo, dir);
  const outside = path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep);
  if (!outside || dir === path.parse(dir).root || dir.split(path.sep).some(name => /^(?:\.git|node_modules)$/i.test(name)))
    throw new Error('Choose an isolated development directory outside the plugin checkout.');
}

async function checkEmpty(dir) {
  if (!(await lstat(dir)).isDirectory() || (await readdir(dir)).length)
    throw new Error('Development output must be an empty directory, not a file or link.');
}

export async function buildDevOutput(destination, build) {
  if (!path.isAbsolute(destination)) throw new Error('Development output requires an absolute path.');
  const requested = path.resolve(destination);
  checkLocation(requested, root);
  const parent = await resolveDestination(path.dirname(requested));
  const out = path.join(parent, path.basename(requested));
  checkLocation(out, await realpath(root));
  await mkdir(out, { recursive: true, mode: 0o700 });
  await checkEmpty(out);

  // Keep incomplete builds out of the destination. Publish the catalog last
  // and never replace files that appeared while the adapters were running.
  const stage = await mkdtemp(path.join(tmpdir(), 'devkit-dev-packages-'));
  try {
    const plugins = await build(stage);
    await checkEmpty(out);
    for (const { filename, sha256 } of plugins) {
      const file = path.join(out, filename);
      await copyFile(path.join(stage, filename), file, constants.COPYFILE_EXCL);
      console.log(file, sha256);
    }
    const catalog = path.join(out, 'dev-plugins.json');
    await writeFile(catalog, JSON.stringify({ schema: 2, plugins }), { flag: 'wx' });
    console.log(catalog);
  } finally {
    await rm(stage, { recursive: true, force: true, maxRetries: 3 });
  }
}
