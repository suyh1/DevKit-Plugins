import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkIdentity, json, pack } from './package.mjs';
import versions from '../registry/versions.json' with { type: 'json' };

const entry = 'index.mjs';
const reserved = new Set(['ssh-node', 'serial-driver', ...Object.keys(versions)]);

function checkTool(manifest) {
  checkIdentity(manifest);
  if (reserved.has(manifest.id) || /^(?:ssh-node|serial-driver)-/.test(manifest.id)) throw new Error('Reserved official ID');
  if (manifest.kind !== 'text-tool' || manifest.entry !== entry || manifest.apiVersion !== 1 ||
      typeof manifest.name !== 'string' || !manifest.name.trim() || manifest.name.length > 80 ||
      !Array.isArray(manifest.permissions) || manifest.permissions.length)
    throw new Error('Expected a named v1 text-tool with entry index.mjs and permissions []');
}

export async function createTool(id, parent = process.cwd()) {
  const manifest = { id, name: id, version: '1.0.0', kind: 'text-tool', apiVersion: 1, entry, permissions: [] };
  checkTool(manifest);
  const source = await readFile(new URL('../templates/text-tool/index.mjs', import.meta.url));
  const dir = path.resolve(parent, id);
  await mkdir(dir);
  await writeFile(path.join(dir, 'plugin.json'), json(manifest), {flag: 'wx'});
  await writeFile(path.join(dir, entry), source, {flag: 'wx'});
  return dir;
}

async function sourceFile(dir, name) {
  const filename = path.join(dir, name);
  const info = await lstat(filename);
  if (!info.isFile() || info.size > 1024 * 1024) throw new Error('Expected a regular file up to 1 MiB: ' + name);
  return (await readFile(filename, 'utf8')).replaceAll('\r\n', '\n');
}

export async function readTool(dir) {
  const manifest = JSON.parse(await sourceFile(dir, 'plugin.json'));
  checkTool(manifest);
  const source = await sourceFile(dir, entry);
  if (!source.trim()) throw new Error('Empty entry module');
  return { manifest, source };
}

export async function buildTool(dir, output = path.join(dir, 'dist')) {
  const {manifest, source} = await readTool(dir);
  return pack(output, manifest, { [entry]: source });
}

// Development runs trusted local source with the caller's Node permissions.
export async function runTool(dir, text) {
  await readTool(dir);
  const { transform } = await import(pathToFileURL(path.resolve(dir, entry)).href);
  if (typeof transform !== 'function') throw new Error('Export transform(text) from index.mjs');
  const result = await transform(text);
  if (typeof result !== 'string') throw new Error('transform must return text');
  return result;
}
