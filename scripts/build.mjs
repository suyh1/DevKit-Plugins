import { declaration } from './taxonomy.mjs';
import { validateVariants, validateTokens, validateLayout } from '../sdk/plugin-contract-v2.mjs';
import { buildClient } from './build-client.mjs';
import { buildService } from './build-service.mjs';
import { buildWorkspace } from './build-workspace.mjs';
import { buildTool } from './build-tool.mjs';
import { buildSearch } from '../plugins/task-search/build.mjs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { pack, json, writeOutput } from '../sdk/package.mjs';
import { buildTodoPlugin } from '../plugins/project-todos/build.mjs';
import { mermaidFiles } from '../plugins/mermaid/build.mjs';
import { stageSshNode, runtimeFiles, sshNodeVersion } from '../plugins/ssh-node/build.mjs';
import { sshNodeRuntimes } from '../plugins/ssh-node/runtimes.mjs';
import { out } from './catalog.mjs';
import { buildDevOutput } from './dev-output.mjs';
import { packageUrl, descriptors, readJson, root, targets } from './descriptors.mjs';
import { updateGuides } from './downloads.mjs';
import { prepareVersions } from './release-plan.mjs';

const prepare = process.argv[2] === '--prepare-release';
const development = process.argv[2] === '--dev-output';
if (prepare && process.argv.length !== 3) throw new Error('Prepare releases from a full build');
const selected = prepare ? [] : process.argv.slice(development ? 4 : 2);
if (development && (!selected.length || new Set(selected).size !== selected.length))
  throw new Error('Usage: node scripts/build.mjs --dev-output <absolute directory> <plugin ID> [more distinct IDs]');
const specs = await descriptors();
const ids = specs.map(s => s.id);
if (selected.some(id => !ids.includes(id))) throw new Error('Choose one or more of ' + ids.join(', '));

async function buildPackages(directory) {
  const plugins = [];
  async function add(spec, id, version, name, files, extra = {}) {
    const { apiVersion, kind, category, icon, nameEn, capability, description, descriptionEn, tools } = spec;
    const { categoryName, categoryEn } = spec;
    const metadata = { ...declaration(spec), id, version, apiVersion, kind, category, categoryName, categoryEn, icon, capability,
      name, nameEn, description, descriptionEn, tools, contributes: spec.contributes, ...(spec.desktop && { desktop: spec.desktop }), platforms: ['all'], ...extra };
    const { entry, entryEn, input, inputEn, output, outputEn } = spec;
    if (spec.collaboration) metadata.collaboration = true;
    for(const view of spec.featureViews ?? []) {
      if(!spec.components?.includes(view.component))throw Error(spec.id+' featureViews.component '+view.component);
    }
    if (spec.components && spec.kind === 'tool') {
      files = { ...files, ...await buildWorkspace(spec) };
      metadata.panels = true;
    }
    if (spec.client) {
      files = { ...files, 'client.js': await buildClient(spec.id) };
      metadata.client = true;
      if (spec.styles) files['ui.css'] = (await readFile(path.join(root, 'plugins', spec.id, 'client/ui.css'), 'utf8')).replaceAll('\r\n', '\n');
    }
    if (spec.service) {
      const { source, digest } = await buildService(spec.id);
      files = { ...files, 'server/service.mjs': source };
      metadata.service = { version: 1, digest, ...spec.service };
    }
    if (!['theme','ui'].includes(spec.kind)) {
      metadata.assets = {files:Object.keys(files).sort(), web:spec.webAssets ?? []};
    }
    const item = await pack(directory, { ...metadata, entry, entryEn, input, inputEn, output, outputEn }, files);
    plugins.push({ ...item, ...metadata, url: packageUrl(spec.release, item.filename) });
    if (!development) console.log(path.join(directory, item.filename), item.sha256);
  }
  for (const spec of specs) {
    const { id } = spec;
    if (selected.length && !selected.includes(id)) continue;
    const { version, name } = spec;
    if (['theme','ui'].includes(spec.kind)) {
      const files = {};
      const assets = spec.kind === 'theme' ? spec.contributes.themes.flatMap(v=>[v.light,v.dark]) : spec.contributes.ui.map(v=>v.layout);
      for (const file of assets) files[file] = json(await readJson(path.join(root,'plugins',id,file)));
      for(const v of spec.contributes.themes ?? []) for(const mode of ['light','dark']) validateTokens(JSON.parse(files[v[mode]]));
      for(const v of spec.contributes.ui ?? []) validateLayout(v,JSON.parse(files[v.layout]));
      await add(spec,id,version,name,files);
    } else if (spec.capability === 'workspace-ui-v1') {
      await add(spec, id, version, name, await buildWorkspace(spec));
    } else if (spec.apiVersion === 4 || ['protobuf', 'mock-data'].includes(id)) {
      const { buildPlugin } = await import('../plugins/' + id + '/build.mjs');
      for (const target of spec.targets || [null]) {
        const label = targets[target];
        if (target && !label) throw new Error('Unknown target: ' + target);
        await add(spec, target ? id + '-' + target : id, version, target ? name + '（' + label + '）' : name,
          await buildPlugin(target), target ? {platforms:[target], targetName:label} : {});
      }
    } else if (spec.kind === 'tool' && spec.apiVersion === 3 && spec.capability === 'tool-worker-v1') {
      await add(spec, id, version, name, await buildTool(root,spec));
    } else if (id === 'task-search') {
      await add(spec, id, version, name, await buildSearch());
    } else if (id === 'mermaid') {
      const mermaid = await mermaidFiles();
      await add(spec, id, version, name, mermaid.files);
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
        await add(spec, id, version, name, files);
      } finally { await rm(scratch, { recursive: true, force: true, maxRetries: 2 }); }
    } else if (id === 'ssh-node') {
      await stageSshNode();
      for (const target of spec.targets) {
        const label = targets[target];
        await add(spec, id + '-' + target, version, name + '（' + label + '）',
          await runtimeFiles(target), { platforms: [target], targetName: label, nodeVersion: sshNodeVersion, nodeSha256: sshNodeRuntimes[target].sha256 });
      }
    } else throw new Error('Missing builder for ' + id);
  }
  validateVariants(plugins);
  if (Buffer.byteLength(JSON.stringify({schema:2,plugins,signature:'x'.repeat(88)})) > 256*1024) throw Error('Catalog exceeds 256 KiB');
  return plugins;
}

if (development) {
  await buildDevOutput(process.argv[3], buildPackages);
} else {
  const plugins = await buildPackages(out);
  if (prepare) {
    const file = path.join(root, 'registry/versions.json');
    const { pins, batch } = prepareVersions(await readJson(file), plugins);
    if (batch) {
      await writeOutput(file, json(pins));
      for (const item of plugins) item.url = packageUrl(pins[item.id].release, item.filename);
      console.log('Prepared', batch, '— review registry/versions.json and the generated guides before committing.');
    } else console.log('No new package versions.');
  }
  await updateGuides();
  if (!selected.length) await writeOutput(path.join(out, 'official-plugins.json'), JSON.stringify({ schema: 2, plugins }));
}
