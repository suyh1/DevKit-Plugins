const fixtureItems = require('./fixture-items.cjs');
// The same signed bytes and assertions run through desktop IPC and the extracted server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function lifecycle(root, {snapshot, change, install}, record) {
  const catalog = dir => fixtureItems(JSON.parse(fs.readFileSync(path.join(root,dir,'plugin-catalog-v3.json'))));
  const originals = catalog('original'), patches = catalog('patch');
  const ids = new Set(originals.map(item=>item.logicalId));
  assert.equal(ids.size, originals.length);
  if (process.platform === 'win32' && process.arch === 'x64') assert.equal(ids.size,38);
  assert.equal(patches.length, originals.length);
  assert.deepEqual((await snapshot()).revisions,{});
  for (const item of originals) {
    const id = item.id;
    const patch = patches.find(p=>p.id===id);
    const check = async expected => {
      const state = await snapshot();
      assert.equal(state.revisions[id],expected?.sha256,id+' activation');
      for (const [group,entries] of Object.entries(item.contributes)) {
        for (const entry of entries) {
          const slot = entry.id ?? entry;
          assert.equal(state.registry[group]?.[slot], expected ? id : undefined, id+' '+group+'/'+slot);
        }
      }
      return state.plugins.find(p=>p.id===id);
    };
    try {
      await install(path.join(root,'original',item.filename),id);
      await check(item);
      await install(path.join(root,'patch',patch.filename),id);
      await check(patch);
      await change('disable',id);
      assert.equal((await check()).status,'disabled');
      await change('enable',id);
      const current=await check(patch);
      assert.equal(current.rollbackVersion,item.version);
      await change('rollback',current);
      await check(item);
      await change('uninstall',id);
      await check();
      assert.deepEqual((await snapshot()).revisions,{});
      record({logicalId:item.logicalId,id,version:item.version,sha256:item.sha256,
        patch:patch.version,patchSha256:patch.sha256,steps:['install','upgrade','disable','enable','rollback','uninstall']});
    } catch (error) {
      throw Error(id+': '+error.message,{cause:error});
    }
  }
};
