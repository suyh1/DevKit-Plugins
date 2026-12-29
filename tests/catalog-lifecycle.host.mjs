// Run against a locked build and a matching host. Only the public input files
// are reused. Signing, GitHub Releases, media and all profiles are isolated.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {generateKeyPairSync} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {pack} from '../sdk/package.mjs';
import {buildSnapshot,libraryName,objectName,snapshotRefs,verifyCatalog} from '../sdk/plugin-catalog-v3.mjs';
import {catalogTag,packageUrl,root,targets} from '../scripts/descriptors.mjs';
import {prepareVersions,planReleases,sha256} from '../scripts/release-plan.mjs';
import {prepareHistory} from '../scripts/catalog-history.mjs';
import {loadPlan,releaseLock,releaseScope,repository} from '../scripts/catalog-release.mjs';
import {validateHostCandidate} from '../scripts/validate-host-candidate.mjs';
import {encode,headName,signedRelease,stage} from '../scripts/sign-catalog.mjs';
import {publish} from '../scripts/publish.mjs';
import {releaseRepository} from './fixtures/release-repository.mjs';

const host=resolve(process.env.DEVKIT_HOST_REPO || join(root,'../DevKit'));
const hostModule=name=>import(pathToFileURL(join(host,'server',name+'.mjs')));
const {createOfficialPluginStore}=await hostModule('official-plugins');
const {runPluginCommand}=await hostModule('plugin-commands');
const {catalogUrl}=await hostModule('plugin-catalog');
const target='orbit-sample', extra='lumen-sample';
const state=client=>client.list().find(p=>p.id===target);

async function output(client) {
  const js=readFileSync(client.file(target,'tool.js'));
  const tool=await import('data:text/javascript;base64,'+js.toString('base64'));
  return tool.default('demo');
}

test('V3 add, update, withdraw, relist, restore locally and ship a forward fix',async t=>{
  const original=await loadPlan();
  const work=mkdtempSync(join(tmpdir(),'devkit-lifecycle-'));
  const keys=generateKeyPairSync('ed25519');
  const {publicKey}=keys;
  const files=new Map();
  const load=name=>files.get(name) ?? readFileSync(join(root,name));
  const repo=releaseRepository(load);
  const initial=buildSnapshot(original.plugins,keys.privateKey,original.lock.sequence);
  let last={...original,snapshot:initial};
  repo.add(catalogTag,headName,encode(initial.head));
  for (const ref of snapshotRefs(initial)) repo.add(ref.release,objectName(ref),encode(initial.objects[ref.sha256]));
  const historical=new Map();
  for (const p of original.plugins) {
    repo.addHistorical(original.pins[p.id].release,p);
    historical.set(p.url,p);
  }
  const requests=[];
  async function fetchPackage(url) {
    requests.push(url);
    const prior=historical.get(url);
    const bytes=prior ? load('dist/'+prior.filename) : await repo.get(url,128*1024*1024);
    if (prior) assert.equal(sha256(bytes),prior.sha256);
    return new Response(bytes);
  }
  const store=profile=>createOfficialPluginStore({directory:join(work,profile),publicKey,fetchPackage});
  const online=store('online'),disabled=store('disabled'),cli=store('cli'),source=store('source');
  const receiver=store('receiver');
  t.after(async()=>{
    receiver.library.disconnect();
    await source.library.stop();
    rmSync(work,{recursive:true,force:true,maxRetries:5});
    assert.deepEqual(await loadPlan(),original);
  });

  async function sample(id,version,label) {
    const manifest={id,version,format:2,publisher:'suyh1',logicalId:id,kind:'tool',capability:'tool-worker-v1',apiVersion:3,
      tools:[id],assets:{files:['tool.js'],web:[]},platforms:['all'],name:'演练 '+id,nameEn:'Fixture '+id,
      description:'演练插件',descriptionEn:'Lifecycle fixture',icon:'code',category:'task.lookup',
      categoryName:'查询',categoryEn:'Lookup',taxonomyVersion:'3.1',domains:['sample'],outcome:'转换文本',
      contributes:{tools:[id]},primaryEntry:'tools/'+id,desktop:[{group:'tools',id,action:'转换',commands:['转为大写']}]};
    const item=await pack(work,manifest,{'tool.js':'export default text=>'+JSON.stringify(label+':')+'+text'});
    const bytes=readFileSync(join(work,item.filename));
    files.set('dist/'+item.filename,bytes);
    files.set(stage+'/'+item.filename,bytes);
    return {...manifest,...item};
  }
  const intent=action=>[{action,publisher:'suyh1',logicalId:target,reason:'Maintenance exercise',dependencies:'No required consumers'}];
  function plan(items,requests=[]) {
    const sequence=last.lock.sequence+1;
    const {pins}=prepareVersions(last.pins,[...original.plugins,...items],new Date(),requests);
    const plugins=[...original.plugins,...items.map(p=>({...p,url:packageUrl(pins[p.id].release,p.filename)}))];
    const history=prepareHistory(last.history,sequence,last.plugins,plugins,requests);
    planReleases(plugins,pins,last.plugins,{sequence,history});
    const lock=releaseLock(last.lock,pins,plugins,history);
    assert.ok(releaseScope({event:'push',repositoryName:repository,ref:'refs/heads/main',
      previous:last.lock,next:lock,versionsChanged:true}));
    return {plugins,pins,lock,history,previous:last.snapshot};
  }
  async function release(event,items,changes) {
    const next=plan(items,changes);
    const {plugins,lock}=next;
    assert.equal(await validateHostCandidate(plugins,lock.sequence,host),lock.candidateSha256);
    const {snapshot,library}=signedRelease({...next,...keys});
    files.set(stage+'/'+headName,encode(snapshot.head));
    files.set(stage+'/'+libraryName,encode(library));
    for (const ref of snapshotRefs(snapshot)) if (ref.release.startsWith('catalog-v3-'+lock.sequence+'-'))
      files.set(stage+'/'+objectName(ref),encode(snapshot.objects[ref.sha256]));
    const options={...next,snapshot,library,publicKey,load,gh:repo.gh,commit:repo.commit,get:repo.get};
    repo.writes.length=0;
    await publish(options);
    const writes=repo.writes.length;
    assert.ok(writes>0);
    await publish(options);
    assert.equal(repo.writes.length,writes);
    assert.deepEqual(repo.download(catalogTag,headName),encode(snapshot.head));
    assert.equal(verifyCatalog(library,publicKey).plugins.length,plugins.length);
    last={...next,snapshot};
    t.diagnostic(JSON.stringify({event,sequence:lock.sequence,packages:plugins.length,platforms:Object.keys(targets),
      digest:lock.candidateSha256,writes,retryWrites:0,version:next.pins[target]?.version??null}));
  }
  const first=await sample(target,'1.0.0','first');
  const second=await sample(target,'1.1.0','second');
  const relisted=await sample(target,'1.2.0','returned');
  const fixed=await sample(target,'1.2.1','first');
  const other=await sample(extra,'1.0.0','control');
  await online.check();
  assert.equal(state(online),undefined);
  await release('add',[first]);
  for (const client of [online,disabled,cli]) await runPluginCommand(client,['install',target]);
  await disabled.change(target,'disable');
  assert.equal(await output(online),'first:demo');
  const media=await source.downloadAll(work);
  assert.equal(media.errors.length,0);
  await source.setOfflineFolder(media.folder);
  const socket=createServer();
  socket.listen(0,'127.0.0.1');
  await once(socket,'listening');
  const {port}=socket.address();
  await new Promise(done=>socket.close(done));
  const share=await source.library.start({host:'127.0.0.1',port,folder:media.folder});
  const address=share.addresses[0];
  const scan=async()=> (await receiver.library.scan(address)).packages.find(row=>row.plugin?.id===target);
  assert.equal((await scan()).plugin.version,first.version);

  await release('upgrade',[second]);
  for (const client of [online,disabled,cli]) await runPluginCommand(client,['update',target]);
  assert.equal(await output(online),'second:demo');
  assert.equal(state(disabled).status,'disabled');
  assert.equal(state(disabled).installedVersion,second.version);
  const upgrade=await source.downloadAll(work);
  assert.equal(upgrade.downloaded,1);
  await source.library.refresh();
  const selected=(await scan()).plugin;
  assert.equal(selected.version,second.version);
  assert.throws(()=>plan([]),/Unreviewed/);
  await release('withdraw',[],intent('withdraw'));
  await online.check();
  assert.equal(state(online).listing,'withdrawn');
  assert.equal(state(online).online,false);
  assert.equal(await output(online),'second:demo');
  await online.change(target,'disable');
  await online.change(target,'enable');
  await disabled.check();
  assert.equal(state(disabled).status,'disabled');
  await cli.check();
  await runPluginCommand(cli,['uninstall',target]);
  assert.equal(state(cli),undefined);
  await assert.rejects(runPluginCommand(cli,['install',target]),/未收录/);
  assert.equal((await source.downloadAll(work)).errors.length,0);
  await assert.rejects(receiver.library.install({address,id:target,sha256:selected.sha256,expected:selected}));
  await source.library.refresh();
  assert.equal(await scan(),undefined);
  assert.equal((await source.scanOffline()).packages.some(row=>row.plugin?.id===target),false);
  assert.throws(()=>plan([second],intent('relist')),/version/);
  assert.throws(()=>plan([first],intent('relist')),/version/);
  assert.throws(()=>plan([relisted]),/Unreviewed/);
  assert.throws(()=>plan([{...relisted,logicalId:'borrowed'}],intent('relist')));
  await release('relist',[relisted],intent('relist'));
  for (const client of [online,disabled]) await runPluginCommand(client,['update',target]);
  assert.equal(state(disabled).status,'disabled');
  assert.equal(state(disabled).installedVersion,relisted.version);
  assert.equal(await output(online),'returned:demo');
  assert.equal((await source.downloadAll(work)).downloaded,1);
  await source.library.refresh();
  const lan=(await scan()).plugin;
  assert.equal(lan.version,relisted.version);
  await receiver.library.install({address,id:target,sha256:lan.sha256,expected:lan});
  assert.equal(await output(receiver),'returned:demo');
  await runPluginCommand(cli,['install',target]);
  assert.equal(await output(cli),'returned:demo');

  requests.length=0;
  await runPluginCommand(online,['rollback',target]);
  await disabled.change(target,'rollback',state(disabled));
  assert.equal(requests.length,0);
  const reopened=store('online');
  assert.equal(await output(reopened),'second:demo');
  assert.equal(state(disabled).status,'disabled');
  assert.equal(state(reopened).skipVersion,relisted.version);
  assert.match(await runPluginCommand(reopened,['update']),/跳过/);
  assert.equal(await output(reopened),'second:demo');
  t.diagnostic('Local rollback 1.2.0 → 1.1.0. No network. Disabled preference and exact skip survived reopening.');
  await release('forward-fix',[fixed,other]);
  for (const client of [reopened,disabled,cli]) await runPluginCommand(client,['update']);
  assert.equal(await output(reopened),'first:demo');
  assert.equal(await output(cli),'first:demo');
  assert.equal(state(reopened).skipVersion,undefined);
  assert.equal(state(disabled).status,'disabled');
  assert.equal(state(disabled).installedVersion,fixed.version);
  assert.equal(reopened.current(extra),undefined);
  requests.length=0;
  await store('online').check();
  assert.deepEqual(requests,[catalogUrl]);
  assert.deepEqual(repo.download(mediaTag(first),first.filename),files.get('dist/'+first.filename));
  t.diagnostic('Verified historical bytes, restored first:demo, unchanged check reads only the head.');
  function mediaTag(item) {
    const archived=repo.reads.find(url=>url.endsWith('/'+item.filename));
    return new URL(archived).pathname.split('/').at(-2);
  }
});
