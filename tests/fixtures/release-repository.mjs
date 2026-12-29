import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Local model of the commands used by publish(). There is no gh subprocess.
export function releaseRepository(load) {
  const releases = new Map();
  const files = new Map();
  const writes = [];
  const reads = [];
  const commit = 'a'.repeat(40);
  let nextId = 1;
  function asset(tag, name, sha256, size) {
    const id = nextId++;
    if (!releases.has(tag)) releases.set(tag, { assets: new Map() });
    releases.get(tag).assets.set(name, { id, name, size, digest: 'sha256:' + sha256 });
    return id;
  }
  function add(tag, name, bytes) {
    const id = asset(tag, name, createHash('sha256').update(bytes).digest('hex'), bytes.length);
    files.set(id, bytes);
  }
  // Signed historical metadata satisfies the releases API. A public GET
  // still needs actual uploaded bytes, so no new download can be faked.
  function addHistorical(tag, {filename, sha256, size}) {
    assert.ok(!releases.get(tag)?.assets.has(filename));
    asset(tag, filename, sha256, size);
  }
  function download(tag, name) {
    const asset = releases.get(tag)?.assets.get(name);
    return asset && files.get(asset.id);
  }
  function gh(command, action, tag, ...args) {
    if (command === 'api') {
      if (action === 'graphql') {
        assert.equal(tag,'-f');
        const [query]=args;
        const prefix='query=query { repository(owner:"suyh1",name:"DevKit-Plugins"){';
        assert.ok(query.startsWith(prefix) && query.endsWith('} }'));
        const fields=query.slice(prefix.length,-3).split('\n');
        assert.ok(fields.length>=1 && fields.length<=40);
        const repository={};
        for (const field of fields) {
          const [,key,batch,file]=field.match(/^(r\d+):release\(tagName:"([^"]+)"\)\{tagName isDraft isPrerelease releaseAssets\(first:2,name:"([^"]+)"\)\{totalCount nodes\{name size digest\}\}\}$/);
          const info=releases.get(batch);
          const value=info?.assets.get(file);
          repository[key]=info ? {tagName:batch,isDraft:!!info.draft,isPrerelease:!!info.prerelease,
            releaseAssets:{totalCount:value?1:0,nodes:value?[value]:[]}} : null;
        }
        return JSON.stringify({data:{repository}});
      }
      if (action === '--paginate') {
        const id = args[0].split('/').at(-2);
        return JSON.stringify([[...releases.get(id).assets.values()]]);
      }
      if (action.endsWith('/commits/main')) return JSON.stringify({ sha: commit });
      const key = action.split('/').at(-1);
      if (action.includes('/assets/')) return files.get(Number(key));
      if (!releases.has(key)) throw Object.assign(new Error('Missing release'), { stderr: 'HTTP 404' });
      return JSON.stringify({ ...releases.get(key), tag_name: key, id: key });
    }
    assert.equal(command, 'release');
    assert.ok(['create', 'edit', 'upload'].includes(action), action);
    writes.push([action, tag]);
    if (action === 'create') {
      assert.equal(releases.has(tag), false);
      releases.set(tag, { assets: new Map() });
    }
    const current = releases.get(tag);
    if (args.includes('--notes')) current.body = args[args.indexOf('--notes') + 1];
    if (args.includes('--title')) current.name = args[args.indexOf('--title') + 1];
    for (const file of args.filter(arg => arg.startsWith('dist/') || path.isAbsolute(arg))) {
      const name = path.basename(file);
      if (current.assets.has(name)) assert.ok(args.includes('--clobber'), name);
      add(tag, name, path.isAbsolute(file) ? readFileSync(file) : load(file));
    }
  }
  async function get(url,max) {
    const [tag,name] = new URL(url).pathname.split('/').slice(-2);
    const bytes = download(tag,name);
    assert.ok(bytes?.length && bytes.length<=max,'Missing or oversized public file: '+name);
    reads.push(url);
    return bytes;
  }
  return { releases, writes, reads, add, addHistorical, download, get, gh, commit };
}
