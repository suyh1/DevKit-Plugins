import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';
import { root } from '../scripts/descriptors.mjs';

const workflow = parse(await readFile(join(root,'.github/workflows/plugins.yml'),'utf8'));
const {build,sign,attest,publish} = workflow.jobs;
const step = (job,id) => job.steps.filter(row=>row.uses?.startsWith('actions/'+id+'@v4'));
const paths = job => step(job,'upload-artifact')[0].with.path.trim().split('\n');

test('the release lock gates the only signing step and publication requires all provenance jobs',()=>{
  assert.match(sign.if,/outputs\.release == 'true'/);
  assert.match(sign.if,/event_name == 'push'/);
  assert.deepEqual(workflow.permissions,{contents:'read'});
  assert.equal(sign.permissions,undefined);
  assert.deepEqual(attest.permissions,{contents:'read','id-token':'write',attestations:'write'});
  assert.deepEqual(publish.permissions,{contents:'write'});
  assert.equal(sign.needs,'build');
  assert.equal(attest.needs,'sign');
  assert.equal(publish.needs,'attest');
  assert.equal(publish.concurrency,'official-plugins');
  const secretSteps = Object.values(workflow.jobs).flatMap(job=>job.steps)
    .filter(step=>step.env?.DEVKIT_CATALOG_SIGNING_KEY);
  assert.equal(secretSteps.length,1);
  assert.ok(sign.steps.includes(secretSteps[0]));
  assert.equal(secretSteps[0].run,'node scripts/sign-catalog.mjs');
  assert.deepEqual(paths(build),['dist/*.devkit-plugin','dist/catalog-candidate.json']);
  assert.deepEqual(paths(sign),['dist/release/','dist/signed-snapshot.json','dist/previous-snapshot.json']);
  for (const [job,names] of [[sign,['official-plugins']],[attest,['signed-v3']],[publish,['official-plugins','signed-v3']]]) {
    assert.deepEqual(step(job,'download-artifact').map(s=>s.with.name), names);
    assert.ok(step(job,'download-artifact').every(s=>s.with.path==='dist'));
  }
  const proof = attest.steps.find(s=>s.uses?.startsWith('actions/attest@'));
  assert.equal(proof.with['subject-path'],'dist/subjects/*');
  assert.equal(proof.with['create-storage-record'],false);
});

test('clean runners need no development dependencies for scope, sign, publish or bounded provenance groups', async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'catalog-workflow-'));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  for (const name of ['scripts','sdk','registry']) await cp(join(root,name),join(cwd,name),{recursive:true});
  const run = (...args) => execFileSync(process.execPath,args,{cwd,encoding:'utf8',
    env:{PATH:process.env.PATH,...(process.platform==='win32'?{SystemRoot:process.env.SystemRoot}:{})},
    stdio:['ignore','pipe','pipe']}).trim();
  assert.equal(run('scripts/catalog-release.mjs','--scope'),'release=false');
  for(const command of ['scripts/sign-catalog.mjs','scripts/publish.mjs'])
    assert.throws(()=>run(command),/official main push/);
  const stage=join(cwd,'dist','release'), subjects=join(cwd,'dist','subjects');
  await mkdir(stage,{recursive:true});
  await writeFile(join(cwd,'dist','catalog-candidate.json'),'internal');
  const names=Array.from({length:801},(_,i)=>i+'.json');
  for (const name of names) await writeFile(join(stage,name),name);
  assert.equal(run('scripts/attest-batch.mjs','--plan'),'groups=[0,1,2]');
  const verified=[];
  for (const index of [0,1,2]) {
    run('scripts/attest-batch.mjs',String(index));
    const batch=await readdir(subjects);
    assert.equal(batch.length,index===2?1:400);
    verified.push(...batch);
    await rm(subjects,{recursive:true});
  }
  assert.deepEqual(verified.sort(),names.sort());
  assert.throws(()=>run('scripts/attest-batch.mjs','3'),/Missing attestation group/);
});
