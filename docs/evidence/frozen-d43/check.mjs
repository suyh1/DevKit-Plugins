// Offline consistency check for the archived evidence. Does not run the product.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const read=file=>readFileSync(new URL(file,import.meta.url));
const json=file=>JSON.parse(read(file));
const sha=file=>createHash('sha256').update(read(file)).digest('hex');
for(const [file,hash] of Object.entries(json('proof.json'))) assert.equal(sha(file),hash,file);
const files=json('before.json');
assert.deepEqual(files,json('after.json'));
assert.equal(sha('before.json'),sha('after.json'));
for(const repo of ['toolkit','DevKit-Plugins']){
  const state=when=>{
    const {checked,...record}=json('git-'+repo+'-'+when+'.json');
    assert.equal(record.commit,record.origin);
    assert.deepEqual(record.changes,[]);
    return record;
  };
  assert.deepEqual(state('before'),state('after'));
}
const report=file=>{
  const data=json(file);
  assert.ok(!data.error,file);
  assert.deepEqual(data.before,data.after,file);
  return data;
};
const ui=report('out1/desktop.json'),service=report('service.json');
assert.equal(ui.events[0].start,'empty');
assert.equal(ui.events.at(-1).end,'empty');
assert.equal(Object.keys(ui.before).length,4);
for(const [name,digest] of Object.entries(ui.before)){
  assert.ok(Object.entries(files).some(([file,hash])=>file.endsWith('/'+name)&&hash===digest),name);
  assert.ok(service.before.some(row=>row.name===name&&row.sha256===digest),name);
}
const inventory=json('inventory.json');
assert.equal(inventory.identicalArchives,62);
assert.deepEqual(inventory.counts,{packages:43,declarations:58,logical:38,entries:53});
const matrix=ui.events.flatMap(e=>e.matrix?[e.matrix]:[]);
assert.deepEqual(matrix,service.matrix);
assert.equal(matrix.length,38);
for(const {id,name,targets} of inventory.keys){
  const row=matrix.find(p=>p.logicalId===name);
  assert.ok(row && targets.includes(row.id),id);
  assert.notEqual(row.sha256,row.patchSha256);
  assert.equal(inventory.artifacts.find(x=>x.id===row.id).sha256,row.sha256);
  assert.deepEqual(row.steps,['install','upgrade','disable','enable','rollback','uninstall']);
}
const online=json('online.json');
assert.equal(ui.events.find(e=>e.probe).probe,online.probe);
assert.equal(online.failures.length,6);
assert.equal(online.rolledBack,matrix.find(p=>p.logicalId==='mock-data').sha256);
assert.notEqual(online.rolledBack,online.upgraded);
assert.ok(online.uninstalled);
assert.equal(report('evolution.json').unsupportedColdInstall,'rejected');
assert.equal(report('draft/draft.json').before,ui.before['app.asar']);
for(const dir of ['namesakes','layout-bundle','pair','access','themes','prompts','layout','recovery','search']){
  const data=report(dir+'/desktop.json');
  assert.deepEqual(data.before,ui.before,dir);
  if(dir==='layout-bundle'||dir==='pair'){
    const checkpoint=data.events.at(-1);
    assert.ok(checkpoint.restartPending);
    const second=report(dir+'/desktop-restart.json');
    assert.deepEqual(second.before,ui.before);
    const resumed=second.events.find(e=>e.restarted);
    assert.ok(resumed && resumed.pid!==checkpoint.pid);
  }
}
assert.deepEqual(report('biz/checks.json').before,ui.before);
const render=report('matrix/matrix.json');
assert.deepEqual(render.before,ui.before);
assert.equal(render.events.length,72);
assert.equal(render.hot.length,8);
assert.ok(render.terminal.reads>0);
assert.deepEqual(render.terminal,{reads:render.terminal.reads,closed:1,pending:0,rejected:0,connections:0});
assert.equal(service.browserThemes.cases,144);
assert.equal(service.browserThemes.live.length,11);
assert.equal(service.visual.length,19);
for(const row of service.visual){
  assert.ok(row.invalidRejected);
  assert.equal(row.rollback,inventory.artifacts.find(p=>p.id===row.id).sha256);
}
assert.equal(new Set(ui.events.flatMap(e=>e.combined??[])).size,8);
assert.equal(ui.events.filter(e=>e.theme&&e.mode).length,33);
assert.equal(json('themes/desktop.json').events.filter(e=>e.theme&&e.removed&&e.rollback).length,11);
const scale=report('scale/checks.json');
assert.equal(scale.before,ui.before['app.asar']);
assert.equal(scale.cases.length,7);
for(const check of scale.cases) {
  if(check.records) assert.equal(check.displayed,String(check.records));
  else assert.ok(check.path>=120 && check.choices===57 && check.pathOverflow<=1 && check.batch.focus && check.batch.hit);
}
const ci=json('platforms.json');
assert.equal(ci.platforms.length,4);
for(const {compatibility:job,host,shared} of ci.platforms){
  for(const step of [job,host,shared]){
    assert.equal(step.result,'success');
    assert.ok(step.host && step.plugins);
  }
  assert.equal(job.imports.length,59);
  const imported = new Set();
  for(const line of job.imports){
    const [id,...parts]=line.split(' ');
    assert.equal(inventory.artifacts.find(p=>p.id===id)?.sha256,parts.at(-1),id);
    imported.add(id);
  }
  assert.equal(imported.size,59);
  assert.equal(job.views.length,47);
  assert.equal(job.examples.length,26);
  assert.equal(job.pages.length,18);
  assert.equal(shared.recovery.length,6);
  assert.ok(!job.test.some(s=>/^ℹ fail [1-9]/.test(s)));
  if(job.runtime[0].startsWith('linux'))assert.equal(job.facts.filter(f=>f.peer==='Linux PTY'&&f.closed).length,2);
}
assert.equal(ci.live.services.length,2);
const tests=json('tests.json');
for(const [name,r] of Object.entries(tests.frozen)){
  if(r.exit!==0){
    assert.ok(['scale2','search'].includes(name));
    assert.equal(tests.frozen[r.repeat].exit,0);
  }else assert.ok(!r.errBytes&&!r.fatalBytes,name);
}
for(const name of ['raw-after-push','strict-after-push','live-catalog2','ind-p-lock'])assert.equal(tests.local[name].exit,1);
for(const name of ['ind-p-sim','ind-p-dev','ind-p-tests','ind-h-tests','increment-after-push'])assert.equal(tests.local[name].exit,0);
const tasks=json('coverage.json');
const ids=Object.entries({M:8,P:38,T:11,C:10,V:10}).flatMap(([k,n])=>Array.from({length:n},(_,i)=>k+String(i+Number(k!=='M')).padStart(2,'0')));
assert.deepEqual(Object.keys(tasks).sort(),ids.sort());
for(const [id,task] of Object.entries(tasks)){
  assert.ok(task.evidence.length,id);
  for(const file of task.evidence)read(file);
}
console.log('Matched',Object.keys(files).length,'frozen files, 38 desktop and service lifecycles, 19 visual packages and',ids.length,'evidence records.');
