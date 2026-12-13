import path from 'node:path';
import { lstat, mkdir, readdir, rename } from 'node:fs/promises';

const legacy = new Set(['todo-lists.json', 'project-todos.json']);

export async function configGroup(root, name) {
  const directory = path.join(root, name);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (!(await lstat(directory)).isDirectory()) throw new Error('配置分组必须是目录：' + directory);
  return directory;
}

// Only this package owns the old flat files. Never migrate a sibling's data.
// Preflight the entire batch so a conflict never silently selects an older copy.
export async function organizeConfigs(root) {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const moves = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!legacy.has(entry.name)) continue;
    const group = 'planning';
    if (!entry.isFile()) throw new Error('旧配置必须是普通文件：' + entry.name);
    const target = path.join(await configGroup(root, group), entry.name);
    const existing = await lstat(target).catch(error => { if (error.code !== 'ENOENT') throw error; });
    if (existing) throw new Error('新旧配置同名，请核对并保留所需版本：' + target);
    moves.push([path.join(root, entry.name), target]);
  }
  for (const [source, target] of moves) await rename(source, target);
}
