// Reconcile two independent builds with Appendix A using the extracted host
// and the signed, pre-freeze catalog. No signing or host checkout is needed.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {root,targets} from './descriptors.mjs';

const [host,packages,standalone]=process.argv.slice(2);
const load=file=>import(pathToFileURL(path.join(host,file)));
const {validateCatalog,supportedPluginFor}=await load('server/plugin-catalog.mjs');
const {filterCatalog,entries,validateVariants}=await load('shared/plugin-contract-v2.mjs');
const text=async file=>(await readFile(file,'utf8')).replaceAll('\r\n','\n');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const source=await text(path.join(host,'shared/plugin-contract-v2.mjs'));
assert.equal(source,await text(path.join(root,'sdk/plugin-contract-v2.mjs')));
const signed=JSON.parse(await text(path.join(packages,'candidate.json')));
const all=validateCatalog(signed);
const artifacts=[];
assert.equal(all.length,62);
for(const dir of [path.join(root,'dist'),standalone]){
  const candidate=JSON.parse(await text(path.join(dir,'official-plugins.json')));
  assert.deepEqual(candidate.plugins,signed.plugins,dir);
  for(const p of all){
    const bytes=await readFile(path.join(dir,p.filename));
    assert.equal(bytes.length,p.size,p.id);
    assert.equal(digest(bytes),p.sha256,p.id);
  }
}
for(const {id,version,filename,sha256,kind} of all) artifacts.push({id,version,filename,sha256,kind});
const baseline=all.filter(p=>!['theme','ui'].includes(p.kind));
validateVariants(baseline);
const rows=filterCatalog(baseline);
const counts={packages:baseline.length,declarations:baseline.flatMap(entries).length,logical:rows.length,entries:rows.flatMap(r=>r.matches).length};
assert.deepEqual(counts,{packages:43,declarations:58,logical:38,entries:53});
const platforms=[];
for(const platform of Object.keys(targets)){
  const supported=baseline.filter(p=>supportedPluginFor(p,platform));
  const applicable=filterCatalog(supported);
  assert.equal(applicable.length,38);
  assert.equal(applicable.flatMap(r=>r.matches).length,53);
  const [driver,...extra]=supported.filter(p=>p.kind==='driver');
  assert.deepEqual(extra,[]);
  assert.deepEqual(driver.platforms,[platform]);
  const remote=supported.filter(p=>p.kind==='runtime').flatMap(p=>p.platforms).sort();
  assert.deepEqual(remote,['linux-arm64','linux-x64','win32-x64']);
  platforms.push({platform,driver:driver.id,remote,logical:applicable.length,entries:53});
}
const plan=await text(path.join(root,'docs/architecture-v3.1.md'));
const keys=[];
for(const line of plan.split('\n').filter(s=>/^\| P\d\d \|/.test(s))){
  const [,id,name,primary,category]=line.split('|').map(field=>field.trim().replaceAll('`',''));
  const group=baseline.filter(p=>p.logicalId===name);
  assert.ok(group.length,id);
  for(const p of group){
    assert.equal(p.primaryEntry,primary,id);
    assert.equal(p.category,category,id);
  }
  const [row]=filterCatalog(group);
  assert.ok(row.matches.some(e=>e.path===primary));
  keys.push({id,name,primary,category,targets:group.map(p=>p.id),entries:row.matches.map(e=>e.key)});
}
assert.equal(new Set(keys.map(k=>k.name)).size,38);
assert.equal(new Set(keys.map(k=>k.id)).size,38);
assert.equal(new Set(keys.flatMap(k=>k.entries)).size,53);
const mock=baseline.filter(p=>p.logicalId==='mock-data');
const find=(...categories)=>filterCatalog(mock,{categories});
assert.equal(find('task.create')[0].matches[0].path,'tools/mock-data');
assert.equal(find('task.verify')[0].matches[0].path,'workspaces/mock');
assert.equal(find('task.create','task.verify').length,1);
console.log(JSON.stringify({contract:digest(source),identicalArchives:all.length,counts,platforms,keys,artifacts,
  mock:find('task.create','task.verify')[0].matches.map(e=>e.key)},null,2));
