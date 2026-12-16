import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {readFile, mkdtemp, mkdir, rm, writeFile} from 'node:fs/promises';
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

const offlineTools = ["openapi-check","table-cluster","json-query","ipv6-range","quartz-preview","graphql-check","xml-json","log-patterns","trace-view","rename-preview","xsd-check","pdf-pages","file-join","screenshot-ocr"];
test('C01 baseline counts and targets',()=>{
  validateVariants(packages);
  for (const id of offlineTools) assert.deepEqual(packages.find(p=>p.id===id)?.tools,[id],id);
  assert.equal(packages.length,44+offlineTools.length);
  const additionalTools = ['excel-compare','lighthouse-compare','mysql-plan','jpeg-privacy'];
  for (const id of additionalTools) assert.ok(packages.some(p=>p.tools?.includes(id)),id);
  assert.equal(packages.flatMap(entries).length,59+offlineTools.length+additionalTools.length);
  assert.equal(filterCatalog(packages).length,39+offlineTools.length);
  assert.equal(filterCatalog(packages).flatMap(r=>r.matches).length,54+offlineTools.length+additionalTools.length);
  for (const platform of Object.keys(targets)) {
    const applicable=packages.filter(p=>p.kind!=='driver'||p.platforms.includes(platform));
    assert.equal(filterCatalog(applicable).length,39+offlineTools.length);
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
test('C06 descriptor build rejects invalid sources with actionable paths before producing packages',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'devkit-taxonomy-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const put=(file,obj)=>writeFile(path.join(dir,file),JSON.stringify(obj));
  await mkdir(path.join(dir,'registry'));
  await mkdir(path.join(dir,'plugins','mock-data'),{recursive:true});
  for(const [name,table] of Object.entries(vocabulary)) await put('registry/'+name+'.json',table);
  await put('registry/versions.json',{});
  const filename='plugins/mock-data/plugin.json';
  const original=JSON.parse(await readFile(new URL('../'+filename,import.meta.url)));
  await put(filename,original);
  assert.equal((await descriptors(dir))[0].id,original.id);
  for (const [partial,diagnostic] of [
    [{domains:['unknown']},/mock-data: .*domains[.]unknown/],
    [{category:'task.unknown'},/mock-data: category: .*task[.]unknown/],
    [{targets:['win32-x64','win32-x64']},/mock-data: targets.1.: duplicate platform win32-x64/],
    [{primaryEntry:'tools/missing'},/mock-data: invalid primaryEntry: tools[/]missing/],
    [{entryOverrides:{'tools/missing':{category:'task.lookup'}}},/mock-data: invalid entryOverrides[.]tools[/]missing/],
  ]) {
    await put(filename,{...original,...partial});
    await assert.rejects(descriptors(dir),diagnostic);
  }
  const copy=structuredClone(vocabulary.domains);
  copy.data.replacements=['code'];copy.code.replacements=['data'];
  await put(filename,original);
  await put('registry/domains.json',copy);
  await assert.rejects(descriptors(dir),/Cyclic replacement: domains[.].*replacements.*(?:data|code)/);
});

test('C08 filters must match one visible entry, never different slots',()=>{
  const item={...mock,domains:['data'],entryOverrides:{'workspaces/mock':{category:'task.verify',domains:['api']}}};
  assert.deepEqual(filterCatalog([item],{domains:['api'],categories:['task.create']}),[]);
  assert.deepEqual(filterCatalog([item],{categories:['task.verify'],visible:k=>!k.includes('/workspaces/')}),[]);
});

const sample=(id,category,group='tools',outcome=id)=>({
  format:2, publisher:'testing',id,logicalId:id,category,taxonomyVersion:'1.1',
  domains:['audio'],primaryEntry:group+'/'+id,contributes:{[group]:[id]},outcome
});
function checkExamples(cases, expected) {
  const updated=structuredClone(vocabulary);
  updated.domains.audio={id:'audio',zh:'音频',en:'Audio',definition:'语音及声音',boundary:' sound ',status:'active',order:100};
  checkVocabulary(updated.domains);
  const rows=cases.map(([id,category,group,outcome])=>{
    const spec=sample(id,category,group,outcome);
    const labels=classify(spec,updated);
    assert.deepEqual(labels.domains.audio,['音频','Audio']);
    return spec;
  });
  for(const [category,ids] of Object.entries(expected)) {
    const results=filterCatalog(rows,{categories:[category],domains:['audio']});
    assert.deepEqual(results.map(r=>r.packages[0].id),ids);
  }
}
test('C03 transcription outcome is independent of algorithm, a callable engine is a provider',()=>{
  checkExamples([['ai-transcription','task.transform'],['classical-transcription','task.transform'],
    ['recognition-engine','support.provider','providers']],{'task.transform':['ai-transcription','classical-transcription'],'support.provider':['recognition-engine']});
});
test('C04 interaction, transformation, driver and resource are distinct',()=>{
  checkExamples([['reader','experience.interaction','features'],['transcriber','task.transform'],
    ['device-driver','support.runtime','protocols'],['dictionary','support.resource','resources']],
    {'experience.interaction':['reader'],'task.transform':['transcriber'],'support.runtime':['device-driver'],'support.resource':['dictionary']});
});
test('C05 creation, visual customization, layout and business calculations',()=>{
  const items=['theme-nord','ui-side-navigation'].map(id=>specs.find(p=>p.id===id));
  const examples=[...items,sample('drawing','task.create'),sample('metrics','task.analyze')];
  for(const [category,id] of Object.entries({'experience.theme':'theme-nord','experience.layout':'ui-side-navigation','task.create':'drawing','task.analyze':'metrics'}))
    assert.deepEqual(filterCatalog(examples,{categories:[category]}).map(r=>r.packages[0].id),[id]);
});
test('C09 same source record, different results',()=>{
  checkExamples([['inspect','task.lookup'],['diagnose','task.analyze'],['compliance','task.verify'],['restore','task.protect']],
    {'task.lookup':['inspect'],'task.analyze':['diagnose'],'task.verify':['compliance'],'task.protect':['restore']});
});

test('C07 a rename, merge and split resolve only the affected entries without reassigning stable keys',()=>{
  const v=structuredClone(vocabulary);
  const before=entries(mock).map(e=>e.key);
  const [a,b]=entries(mock).map(e=>e.category);
  for (const [id,replacements] of [['task.split',[a,b]],['task.renamed',['task.split']],['task.merged',[a]]])
    v.categories[id]={...v.categories[a],id,status:'deprecated',replacements};
  checkVocabulary(v.categories,true);
  const item={...mock,translations:classify(mock,v)};
  assert.deepEqual(entries(item).map(e=>e.key),before);
  for(const previous of ['task.split','task.renamed']) assert.deepEqual(filterCatalog([item],{categories:[previous]})[0].matches.map(e=>e.key),before);
  assert.deepEqual(filterCatalog([item],{categories:['task.merged']})[0].matches.map(e=>e.key),before.slice(0,1));
  assert.deepEqual(filterCatalog([mock],{categories:['task.renamed']}),[]);
});
