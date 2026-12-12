import { releaseNotes } from './downloads.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const repo = 'suyh1/DevKit-Plugins';
const tag = 'official-plugins';
const { GITHUB_REPOSITORY, GITHUB_REF, GITHUB_EVENT_NAME, GITHUB_SHA } = process.env;
if (GITHUB_REPOSITORY !== repo || GITHUB_REF !== 'refs/heads/main' ||
    !['push', 'workflow_dispatch'].includes(GITHUB_EVENT_NAME)) throw new Error('Publish from main in GitHub Actions');
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
const api = endpoint => JSON.parse(gh('api', 'repos/' + repo + '/' + endpoint));
if (api('commits/main').sha !== GITHUB_SHA) throw new Error('A newer commit is on main');
const catalog = 'dist/official-plugins.json';
const bytes = await readFile(catalog);
const { plugins } = JSON.parse(bytes);
const pins = JSON.parse(await readFile('registry/versions.json'));
const digest = data => createHash('sha256').update(data).digest('hex');
const files = [];
for (const item of plugins) {
  const pin = pins[item.id];
  if (item.version !== pin?.version || item.sha256 !== pin?.sha256 ||
      item.filename !== item.id + '-' + item.version + '.devkit-plugin' ||
      !/^[a-z0-9-]+-\d+\.\d+\.\d+\.devkit-plugin$/.test(item.filename)) throw new Error('Unexpected file');
  const source = path.join('dist', item.filename);
  if (digest(await readFile(source)) !== item.sha256) throw new Error('Checksum mismatch: ' + source);
  files.push({ source, name: item.filename, hash: 'sha256:' + item.sha256 });
}
const endpoint = 'releases/tags/' + tag;
let release;
try { release = api(endpoint); }
catch (error) {
  if (!/HTTP 404/.test(String(error.stderr))) throw error;
  gh('release', 'create', tag, '--prerelease', '--latest=false', '--target', GITHUB_SHA,
    '--title', 'DevKit official plugins / DevKit 官方插件',
    '--notes', 'Choose the filename shown by devkit plugin list --json. The SSH platform is the target machine.\n\n请按 DevKit 官方插件页显示的文件名下载。远程托管运行时按目标机平台选择。');
  release = api(endpoint);
}
if (!release.prerelease || release.draft) throw new Error('Expected a public prerelease');
const assets = JSON.parse(gh('api', '--paginate', '--slurp',
  'repos/' + repo + '/releases/' + release.id + '/assets?per_page=100')).flat();
const missing = files.filter(file => {
  const asset = assets.find(entry => entry.name === file.name);
  if (!asset) return true;
  if (asset.digest !== file.hash) throw new Error('Published package changed. Bump the plugin version: ' + file.name);
  return false;
});
if (missing.length) gh('release', 'upload', tag, ...missing.map(file => file.source));
if (!assets.some(asset => asset.name === 'official-plugins.json' && asset.digest === 'sha256:' + digest(bytes)))
  gh('release', 'upload', tag, '--clobber', catalog);
console.log('Published', missing.length, 'new plugin packages');

gh('release', 'edit', tag, '--notes', releaseNotes(plugins));
