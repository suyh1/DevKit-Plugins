import { clientStyles } from './client-styles.mjs';
import { declaration } from './taxonomy.mjs';
import { matchesAdapter, serviceActions, validateVariants, themePreview, validateLayout } from '../sdk/plugin-contract-v2.mjs';
import { buildClient } from './build-client.mjs';
import { buildService } from './build-service.mjs';
import { buildWorkspace } from './build-workspace.mjs';
import { buildTool } from './build-tool.mjs';
import { isDeepStrictEqual } from 'node:util';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pack, digest as checksum, json, writeOutput } from '../sdk/package.mjs';
import { out, verify, verifyAdapter, previewCatalog, orderCatalogPlugins } from './catalog.mjs';
import { buildDevOutput } from './dev-output.mjs';
import { packageUrl, descriptors, readJson, root, targets } from './descriptors.mjs';
import { updateGuides } from './downloads.mjs';
import { prepareVersions, planReleases } from './release-plan.mjs';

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
      if (spec.styles) files['ui.css'] = await clientStyles(root, spec.id, files['ui.css']);
    }
    if (spec.service) {
      const { source, digest } = await buildService(spec.id);
      const policy = await readJson(path.join(root, 'plugins', spec.id, 'service/actions.json'));
      const actions = JSON.stringify(policy);
      if (Buffer.byteLength(actions) > 128 * 1024) throw Error(spec.id + ': oversized service policy');
      files = { ...files, 'server/service.mjs': source, 'server/actions.json': actions };
      metadata.service = { ...spec.service, version: 1, digest, actionsDigest: checksum(actions) };
      serviceActions(metadata, policy);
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
    verifyAdapter(spec);
    const { version, name } = spec;
    if (['theme','ui'].includes(spec.kind)) {
      const files = {};
      const assets = spec.kind === 'theme' ? spec.contributes.themes.flatMap(v=>[v.light,v.dark]) : spec.contributes.ui.map(v=>v.layout);
      for (const file of assets) files[file] = json(await readJson(path.join(root,'plugins',id,file)));
      const themePreviews=spec.contributes.themes?.map(v=>({id:v.id,
        light:themePreview(JSON.parse(files[v.light])),dark:themePreview(JSON.parse(files[v.dark]))}));
      for(const v of spec.contributes.ui ?? []) validateLayout(v,JSON.parse(files[v.layout]));
      await add(spec,id,version,name,files,themePreviews ? {themePreviews} : {});
    } else if (existsSync(path.join(root, 'plugins', id, 'build.mjs'))) {
      const builder = await import('../plugins/' + id + '/build.mjs');
      await builder.prepare?.();
      for (const target of spec.targets || [null]) {
        const label = targets[target];
        if (target && !label) throw new Error('Unknown target: ' + target);
        const extra = target ? { platforms: [target], targetName: label } : {};
        if (spec.kind === 'runtime') {
          const { nodeVersion, nodeSha256 } = builder.runtimeInfo(target);
          Object.assign(extra, { nodeVersion, nodeSha256 });
        }
        await add(spec, target ? id + '-' + target : id, version, target ? name + '（' + label + '）' : name,
          await builder.buildPlugin(target), extra);
      }
    } else if (matchesAdapter(spec, 'panel')) {
      await add(spec, id, version, name, await buildWorkspace(spec));
    } else if (matchesAdapter(spec, 'worker')) {
      await add(spec, id, version, name, await buildTool(root,spec));
    } else throw new Error('Missing builder for ' + id);
  }
  validateVariants(plugins);
  return orderCatalogPlugins(plugins, { partial: selected.length > 0 });
}

if (development) {
  await buildDevOutput(process.argv[3], buildPackages);
} else {
  const plugins = await buildPackages(out);
  const candidate = {schema:3, type:'candidate', plugins};
  if (prepare) {
    const file = path.join(root, 'registry/versions.json');
    const { publishedBaseline } = await import('./published-baseline.mjs');
    const baseline = await publishedBaseline();
    const {draftChanges}=await import('./catalog-release.mjs');
    const changes=await draftChanges(baseline.lock);
    const { pins, batches } = prepareVersions(baseline.pins,plugins,new Date(),changes.requests);
    for (const item of plugins) item.url = packageUrl(pins[item.id].release, item.filename);
    await verify({ candidate, versions: pins });
    const {prepareHistory}=await import('./catalog-history.mjs');
    const sequence=baseline.lock.sequence+1;
    const history=prepareHistory(changes.history,sequence,baseline.plugins,plugins,changes.requests);
    planReleases(plugins,pins,baseline.plugins,{history,sequence});
    if (!isDeepStrictEqual(pins,await readJson(file))) {
      await writeOutput(file, json(pins));
      console.log('Prepared', batches.join(', '), '— review registry/versions.json and the generated guides before committing.');
    } else console.log('No new package versions.');
    // Both locks are derived from the same authenticated predecessor. A
    // failed handoff is rejected by --check and is safe to prepare again.
    const { prepareDraft,lockPath } = await import('./catalog-release.mjs');
    await prepareDraft({baseline,current:await readJson(lockPath),plugins,pins,changes});
  } else if (!selected.length) previewCatalog(plugins);
  if (!prepare) await updateGuides();
  if (!selected.length) await writeOutput(path.join(out, 'catalog-candidate.json'), JSON.stringify(candidate));
}
