import { buildSearch } from '../plugins/task-search/build.mjs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { pack, json, writeOutput } from '../sdk/package.mjs';
import { buildTodoPlugin } from '../plugins/project-todos/build.mjs';
import { mermaidFiles } from '../plugins/mermaid/build.mjs';
import { stageSshNode, runtimeFiles, sshNodeVersion } from '../plugins/ssh-node/build.mjs';
import { sshNodeRuntimes } from '../plugins/ssh-node/runtimes.mjs';
import { base, out, readJson, root, targets } from './catalog.mjs';

const selected = process.argv.slice(2);
const categories = await readJson(path.join(root, 'registry/categories.json'));
const ids = (await readdir(path.join(root, 'plugins'), { withFileTypes: true })).filter(dir => dir.isDirectory()).map(dir => dir.name).sort();
if (selected.some(id => !ids.includes(id))) throw new Error('Choose one or more of ' + ids.join(', '));
const plugins = [];
async function add(spec, id, version, name, description, files, extra = {}) {
  const item = await pack(out, { id, version }, files);
  const { apiVersion, kind, category, icon, nameEn, capability } = spec;
  const [categoryName, categoryEn] = categories[category];
  plugins.push({ ...item, apiVersion, kind, category, categoryName, categoryEn, icon, capability, nameEn,
    name, description, platforms: ['all'], ...extra, url: base + item.filename });
  console.log(path.join(out, item.filename), item.sha256);
}
for (const id of ids) {
  if (selected.length && !selected.includes(id)) continue;
  const spec = await readJson(path.join(root, 'plugins', id, 'plugin.json'));
  if (spec.id !== id || ![1,2].includes(spec.apiVersion)) throw new Error('Invalid plugin descriptor: ' + id);
  const { version, name } = spec;
  if (id === 'task-search') {
    await add(spec, id, version, name, '在本机理解任务描述，增强总览和命令面板的匹配。普通搜索无需安装。', await buildSearch());
  } else if (id === 'mermaid') {
    const mermaid = await mermaidFiles();
    await add(spec, id, version, name, '使用 Mermaid ' + mermaid.version + ' 在工作台本地把源码渲染为图形。', mermaid.files);
  } else if (id === 'project-todos') {
    const scratch = await mkdtemp(path.join(tmpdir(), 'devkit-todo-plugin-'));
    try {
      await buildTodoPlugin(scratch);
      const files = {};
      for (const file of await readdir(scratch, { recursive: true, withFileTypes: true })) {
        if (file.isDirectory()) continue;
        if (!file.isFile()) throw new Error('Unexpected build output: ' + file.name);
        const source = path.join(file.parentPath, file.name);
        const key = path.relative(scratch, source).split(path.sep).join('/');
        files[key] = (await readFile(source, 'utf8')).replaceAll('\r\n', '\n');
      }
      await add(spec, id, version, name, '在桌面编辑待办，按权限共享给浏览器访客。', files);
    } finally { await rm(scratch, { recursive: true, force: true, maxRetries: 2 }); }
  } else if (id === 'ssh-node') {
    await stageSshNode();
    for (const target of spec.targets) {
      const label = targets[target];
      await add(spec, id + '-' + target, version, name + '（' + label + '）',
        '为 ' + label + ' SSH 目标提供便携 Node.js ' + sshNodeVersion + '，用于托管远程服务。',
        await runtimeFiles(target), { platforms: [target], targetName: label, nodeVersion: sshNodeVersion, nodeSha256: sshNodeRuntimes[target].sha256 });
    }
  } else throw new Error('Missing builder for ' + id);
}
plugins.sort((a,b) => Object.keys(categories).indexOf(a.category) - Object.keys(categories).indexOf(b.category));
if (!selected.length) await writeOutput(path.join(out, 'official-plugins.json'), json({ schema: 1, plugins }));
