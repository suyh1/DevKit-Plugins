import { objectName, snapshotRefs, verifyCatalog } from '../sdk/plugin-catalog-v3.mjs';
import { repository } from './catalog-release.mjs';
import { packageUrl } from './descriptors.mjs';

const [owner, name] = repository.split('/');
const groupSize = 40;

// Only query the exact names still referenced by a signed catalog. A batch
// can contain 800 old files, or there may be a different batch for each
// package. Neither requires walking release history or paging through extra
// assets. Ask for two matches so an ambiguous result cannot pass as one.
export function verifyHistoricalAssets(gh, groups) {
  let assets = 0, queries = 0;
  const pending = [];
  function flush() {
    if (!pending.length) return;
    const fields = pending.map(({tag,item},i) =>
      'r'+i+':release(tagName:'+JSON.stringify(tag)+'){tagName isDraft isPrerelease '+
      'releaseAssets(first:2,name:'+JSON.stringify(item.filename)+'){totalCount nodes{name size digest}}}');
    const query = 'query { repository(owner:"'+owner+'",name:"'+name+'"){'+fields.join('\n')+'} }';
    const result = JSON.parse(gh('api','graphql','-f','query='+query));
    if (result?.errors?.length || !result?.data?.repository) throw Error('Incomplete historical release query');
    for (const [i,{tag,item}] of pending.entries()) {
      const release = result.data.repository['r'+i];
      if (release?.tagName!==tag || release.isDraft!==false || release.isPrerelease!==false)
        throw Error('Missing or unexpected historical release: '+tag);
      const list = release.releaseAssets;
      if (list?.totalCount!==1 || !Array.isArray(list.nodes) || list.nodes.length!==1 ||
          list.nodes[0]?.name!==item.filename)
        throw Error('Missing or ambiguous historical asset: '+tag+'/'+item.filename);
      const asset = list.nodes[0];
      if (asset.size!==item.size || (asset.digest!==item.sha256 && asset.digest!=='sha256:'+item.sha256))
        throw Error('Published digest or size mismatch: '+tag+'/'+item.filename);
    }
    queries++;
    assets+=pending.length;
    pending.length=0;
  }
  for (const [tag,items] of groups) {
    for (const item of items) {
      if (!item.filename || !Number.isSafeInteger(item.size) || item.size<=0 ||
          !/^[a-f0-9]{64}$/.test(item.sha256)) throw Error('Invalid historical asset: '+tag);
      pending.push({tag,item});
      if (pending.length===groupSize) flush();
    }
  }
  flush();
  return {assets,batches:groups.size,queries};
}

// The read-only inventory check uses the same API path as production.
export function verifySnapshotAssets(gh, snapshot, publicKey) {
  const {plugins} = verifyCatalog(snapshot,publicKey);
  const groups = new Map();
  function add(tag,item) {
    if (!groups.has(tag)) groups.set(tag,[]);
    groups.get(tag).push(item);
  }
  for (const item of plugins) {
    const tag = new URL(item.url).pathname.split('/').at(-2);
    if (item.url!==packageUrl(tag,item.filename)) throw Error('Unexpected package URL: '+item.filename);
    add(tag,item);
  }
  for (const ref of snapshotRefs(snapshot))
    add(ref.release,{filename:objectName(ref),size:ref.size,sha256:ref.sha256});
  return verifyHistoricalAssets(gh,groups);
}
