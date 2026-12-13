import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {descriptors,targets} from '../scripts/descriptors.mjs';
import {entries,filterCatalog,validateVariants} from '../sdk/plugin-contract-v2.mjs';
import {classify,checkVocabulary} from '../scripts/taxonomy.mjs';

const specs = await descriptors();
const vocabulary = {};
for (const name of ['domains','categories','tags','entry-groups'])
  vocabulary[name] = JSON.parse(await readFile(new URL('../registry/'+name+'.json',import.meta.url)));
const baseline = specs.filter(p=>!['theme','ui'].includes(p.kind));
const mock = baseline.find(p=>p.id==='mock-data');
const packages = baseline.flatMap(p=>(p.targets ?? ['all']).map(target=>({...p,platforms:[target]})));

test('C01 baseline counts and targets',()=>{
  validateVariants(packages);
  assert.equal(packages.length,43);
  assert.equal(packages.flatMap(entries).length,58);
  assert.equal(filterCatalog(packages).length,38);
  assert.equal(filterCatalog(packages).flatMap(r=>r.matches).length,53);
  for (const platform of Object.keys(targets)) {
    const applicable=packages.filter(p=>p.kind!=='driver'||p.platforms.includes(platform));
    assert.equal(filterCatalog(applicable).length,38);
    assert.equal(applicable.filter(p=>p.kind==='runtime').length,3);
  }
});
test('C02 Mock matches the correct entry and is counted once',()=>{
  const find=(...categories)=>filterCatalog([mock],{categories});
  assert.equal(find('task.create')[0].matches[0].path,'tools/mock-data');
  assert.equal(find('task.verify')[0].matches[0].path,'workspaces/mock');
  assert.equal(find('task.create','task.verify').length,1);
});
test('C06 invalid declarations report the offending field and plugin',()=>{
  for (const [key,value] of Object.entries({domains:['unknown'],category:'task.unknown',primaryEntry:'tools/missing',
      entryOverrides:{'tools/other':{category:'task.lookup'}},tags:['unknown']}))
    assert.throws(()=>classify({...mock,[key]:value},vocabulary),/mock-data:/);
  assert.throws(()=>validateVariants([packages[0],packages[0]]),/duplicate platform/);
  const copy=structuredClone(vocabulary.domains);
  copy.data.replacements=['code'];copy.code.replacements=['data'];
  assert.throws(()=>checkVocabulary(copy),/Cyclic/);
});
test('C08 filters must match one visible entry, never different slots',()=>{
  const item={...mock,domains:['data'],entryOverrides:{'workspaces/mock':{category:'task.verify',domains:['api']}}};
  assert.deepEqual(filterCatalog([item],{domains:['api'],categories:['task.create']}),[]);
  assert.deepEqual(filterCatalog([item],{categories:['task.verify'],visible:k=>!k.includes('/workspaces/')}),[]);
});
