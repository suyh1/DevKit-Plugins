import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {serviceActions} from '../sdk/plugin-contract-v2.mjs';

const expected={
  'audit-release':{enabled:'get', edit:'upsert remove submit release rollback manage-member', 'review-release':'approve reject'},
  'env-vault':{enabled:'get revisions export',edit:'upsert remove restore-revision'},
  runbooks:{enabled:'get',edit:'upsert remove',run:'run cancel-run'},
  containers:{enabled:'get logs read-compose',edit:'browse-host-path pick-directory save-project remove-project save-compose restore-compose',control:'container-action compose-action'},
  'cron-jobs':{enabled:'get preview snippet',edit:'browse-host-path pick-cwd upsert remove',control:'retry-history toggle run-now stop-run'},
  'db-workbench':{enabled:'get',edit:'browse-host-path pick-sqlite save-connection remove-connection save-query remove-query',query:'test schema table-details redis-get prepare-query query'},
};
for(const [id,grants] of Object.entries(expected))test(id+' exposes exactly its approved operations',async()=>{
  const load=async path=>JSON.parse(await readFile(new URL('../plugins/'+id+'/'+path,import.meta.url)));
  const descriptor=await load('plugin.json');
  const item={...descriptor,contributes:{workspaces:[id]}};
  const policy=await load('service/actions.json');
  const actions=serviceActions(item,policy);
  const pluginReads=['audit-release','containers','env-vault'].includes(id);
  assert.equal(actions.size,Object.values(grants).join(' ').split(' ').length);
  for(const [permission,names] of Object.entries(grants))for(const name of names.split(' ')){
    const rule=actions.get('workspaces/'+id+'/'+name);
    assert.ok(rule,name);
    assert.deepEqual(rule.permission,[permission]);
    assert.deepEqual(rule.methods,['POST']);
    const browse=name==='browse-host-path';
    assert.equal(rule.scope,browse?'own':'shared');
    assert.ok(rule.maxBytes<=4_100_000);
    const picker=name.startsWith('pick-');
    const desktopOnly = picker || (id === 'audit-release' && name === 'manage-member');
    const surfaces=browse?['portal']:desktopOnly?['desktop']:pluginReads&&name==='get'?['desktop','portal','plugin']:['desktop','portal'];
    assert.deepEqual([...rule.surfaces].sort(),surfaces.sort());
    assert.equal(rule.write,!browse && !picker && permission!=='enabled' && (permission!=='query'||name==='query'),name);
  }
  const entry=policy['workspaces/'+id];
  entry.forbidden={...Object.values(entry)[0],permission:'enabled',write:true,surfaces:['portal']};
  assert.throws(()=>serviceActions(item,policy),/service.actions/);
});
