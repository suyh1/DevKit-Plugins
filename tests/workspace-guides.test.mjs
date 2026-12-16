import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {descriptors} from '../scripts/descriptors.mjs';
const specs=await descriptors();
const sharedWorkspaceGuides=Object.fromEntries(specs.flatMap(p=>(p.contributes.workspaces??[]).map(id=>[id,p.desktop?.find(e=>e.id===id)?.guide])));
test('Every installed workspace carries its complete guide, and every tool owns its description and sample',()=>{
  for (const p of specs) {
    for(const id of p.contributes.tools??[]) {
      const entry=p.desktop.find(e=>e.id===id);
      assert.ok(entry.name && entry.description && entry.action && typeof entry.sample==='string',id);
    }
  }
  for(const [id,guide] of Object.entries(sharedWorkspaceGuides)){
    assert.equal(guide.id,id);
    assert.ok(guide.tagline.trim().length>5 && guide.summary.trim().length>20 && guide.storage.trim().length>5,id);
    for (const [key,n] of Object.entries({scenarios:2,prerequisites:1,steps:3,playbooks:1,permissions:1,tips:1,keywords:2}))
      assert.ok(guide[key].length>=n,id+' / '+key);
    for(const rel of guide.related) assert.notEqual(rel,id);
  }
});
  test('documents both generalized proxy integration schemes and all five fault modes for traffic-proxy', () => {
    const proxy = sharedWorkspaceGuides['traffic-proxy'];
    const allText = JSON.stringify(proxy);
    assert.ok(allText.includes('方案一'));
    assert.ok(allText.includes('方案二'));
    assert.ok(allText.includes('Vite'));
    assert.ok(allText.includes('Webpack'));
    assert.ok(allText.includes('Nginx'));
    assert.ok(allText.includes('HMR'));
    for (const fault of ['延迟抖动', '指定状态码', '弱网限速', 'TCP Reset', '热改写 JSON']) {
      assert.ok(allText.includes(fault));
    }
  });

test('the catalog omits duplicate tool hints while retaining custom guidance', async()=>{
  let omitted=0, custom=0;
  for(const spec of specs){
    const raw=JSON.parse(await readFile(new URL('../plugins/'+spec.id+'/plugin.json',import.meta.url)));
    for(const entry of spec.desktop??[]){
      if(entry.group!=='tools')continue;
      const original=raw.desktop.find(e=>e.group===entry.group && e.id===entry.id);
      assert.equal(entry.hint??entry.description, original.hint??original.description);
      if(original.hint && original.hint===original.description){assert.equal(entry.hint,undefined);omitted++;}
      if(original.hint && original.hint!==original.description)custom++;
    }
  }
  assert.ok(omitted>0 && custom>0);
});
