import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from 'yaml';
import { root } from '../scripts/descriptors.mjs';
import { packageDigest } from '../scripts/catalog-release.mjs';

const workflow = parse(await readFile(join(root,'.github/workflows/plugins.yml'),'utf8'));
const {build,sign,attest,publish} = workflow.jobs;
const step = (job,id) => job.steps.filter(row=>row.uses?.startsWith('actions/'+id+'@v4'));
const paths = job => step(job,'upload-artifact')[0].with.path.trim().split('\n');
const hostGate = build.steps.find(s=>s.id==='host_candidate');
const byteCheck = sign.steps.find(s=>s.env?.VALIDATED_CANDIDATE_SHA256);

test('the release lock gates the only signing step and publication requires all provenance jobs',()=>{
  assert.match(sign.if,/outputs\.release == 'true'/);
  assert.match(sign.if,/event_name == 'push'/);
  assert.deepEqual(workflow.permissions,{contents:'read'});
  assert.deepEqual(sign.permissions,{contents:'read',actions:'read'});
  assert.deepEqual(attest.permissions,{contents:'read','id-token':'write',attestations:'write'});
  assert.deepEqual(publish.permissions,{contents:'write'});
  assert.equal(sign.needs,'build');
  assert.equal(attest.needs,'sign');
  assert.deepEqual(publish.needs,['sign','attest']);
  assert.equal(publish.concurrency,'official-plugins');
  const secretSteps = Object.values(workflow.jobs).flatMap(job=>job.steps)
    .filter(step=>step.env?.DEVKIT_CATALOG_SIGNING_KEY);
  assert.equal(secretSteps.length,1);
  assert.ok(sign.steps.includes(secretSteps[0]));
  assert.equal(secretSteps[0].run,'node scripts/sign-catalog.mjs');
  assert.deepEqual(paths(build),['dist/*.devkit-plugin','dist/catalog-candidate.json']);
  assert.deepEqual(paths(sign),['dist/release/','dist/signed-snapshot.json','dist/previous-snapshot.json']);
  for (const [job,names] of [[sign,['official-plugins']],[attest,['signed-v3']],[publish,['official-plugins','signed-v3']]]) {
    const local = step(job,'download-artifact').filter(s=>!s.with['run-id']);
    assert.deepEqual(local.map(s=>s.with.name),names);
    assert.ok(local.every(s=>s.with.path==='dist'));
  }
  const proof = attest.steps.find(s=>s.uses?.startsWith('actions/attest@'));
  assert.equal(proof.with['subject-path'],'dist/subjects/*');
  assert.equal(proof.with['create-storage-record'],false);
});

test('an explicit retry validates the original build before signing, without a signing key',()=>{
  const check=sign.steps.find(s=>s.run==='node scripts/recover-release.mjs --check-retry');
  assert.equal(build.outputs.retry_run,'${{ steps.scope.outputs.retry_run }}');
  assert.equal(check.env.RETRY_RUN,'${{ needs.build.outputs.retry_run }}');
  assert.equal(check.env.BEFORE,'${{ github.event.before }}');
  assert.equal(check.if,"github.event_name == 'push' && needs.build.outputs.retry_run != ''");
  assert.ok(sign.steps.indexOf(byteCheck)<sign.steps.indexOf(check));
  assert.ok(sign.steps.indexOf(check)<sign.steps.findIndex(s=>s.run?.includes('publish.mjs --baseline')));
  assert.equal(check.env.DEVKIT_CATALOG_SIGNING_KEY,undefined);
});

test('manual recovery keeps signing secrets out of artifact restore and requires fresh attestations',()=>{
  const {inputs}=workflow.on.workflow_dispatch;
  assert.equal(inputs.restart_unsigned.default,false);
  for (const name of ['recover_run_id','recover_sequence']) {
    assert.equal(inputs[name].required,false);
    assert.equal(inputs[name].default,undefined);
    assert.ok(sign.if.includes("inputs."+name+" != ''"));
  }
  const authorize=sign.steps.find(s=>s.id==='recovery');
  assert.equal(authorize.run,'node scripts/recover-release.mjs --authorize');
  assert.equal(authorize.if,"github.event_name == 'workflow_dispatch'");
  assert.equal(step(sign,'checkout')[0].with['fetch-depth'],0);
  const archives=step(sign,'download-artifact').filter(s=>s.with['run-id']);
  assert.deepEqual(archives.map(s=>s.with.name),['official-plugins','signed-v3']);
  const restore=sign.steps.find(s=>s.run==='node scripts/recover-release.mjs --restore');
  const signer=sign.steps.find(s=>s.env?.DEVKIT_CATALOG_SIGNING_KEY);
  for (const archive of archives) {
    assert.equal(archive.with['run-id'],'${{ inputs.recover_run_id }}');
    assert.ok(archive.with.path.startsWith('.original/'));
    assert.ok(sign.steps.indexOf(authorize)<sign.steps.indexOf(archive));
    assert.ok(sign.steps.indexOf(archive)<sign.steps.indexOf(restore));
  }
  for (const s of [...archives,restore])
    assert.equal(s.if,"github.event_name == 'workflow_dispatch' && !inputs.restart_unsigned");
  assert.equal(signer.if,"github.event_name == 'push' || (inputs.restart_unsigned && steps.recovery.outputs.release_commit != '')");
  assert.equal(signer.env.RELEASE_COMMIT,sign.outputs.release_commit);
  assert.equal(publish.steps.at(-1).env.RELEASE_COMMIT,'${{ needs.sign.outputs.release_commit }}');
  assert.match(attest.if,/needs.sign.result == 'success'/);
  for (const job of [build,sign,attest,publish]) {
    assert.equal(job['continue-on-error'],undefined);
    assert.ok(job.steps.every(s=>!s['continue-on-error']));
  }
});

test('the released host must accept the locked candidate before the signing job receives it',()=>{
  const checkout=step(build,'checkout').find(s=>s.with.repository==='suyh1/DevKit');
  assert.deepEqual(checkout.with,{
    repository:'suyh1/DevKit',ref:'1f357eeb98191bdbbbe1485367522de0a77fd70a',
    path:'.devkit-host','persist-credentials':false,
  });
  const install=build.steps.find(s=>s.run==='npm ci --prefix .devkit-host --ignore-scripts --no-audit');
  const intent=build.steps.find(s=>s.run?.includes('node scripts/catalog-release.mjs --check'));
  const upload=step(build,'upload-artifact')[0];
  const chain=[intent,checkout,install,hostGate,upload];
  for (const [i,s] of chain.entries()) {
    assert.equal(s.if,"steps.scope.outputs.release == 'true'");
    assert.equal(s['continue-on-error'],undefined);
    if (i) assert.ok(build.steps.indexOf(chain[i-1])<build.steps.indexOf(s));
  }
  assert.equal(hostGate.env.DEVKIT_HOST_REPO,'${{ github.workspace }}/.devkit-host');
  assert.match(hostGate.run,/^node scripts\/validate-host-candidate\.mjs$/m);
  assert.equal(build.outputs.candidate_sha256,'${{ steps.host_candidate.outputs.sha256 }}');
  assert.equal(byteCheck.env.VALIDATED_CANDIDATE_SHA256,'${{ needs.build.outputs.candidate_sha256 }}');
  assert.equal(byteCheck.if,undefined);
  assert.equal(byteCheck['continue-on-error'],undefined);
  const checkIndex=sign.steps.indexOf(byteCheck);
  assert.ok(sign.steps.indexOf(step(sign,'download-artifact')[0])<checkIndex);
  assert.ok(checkIndex<sign.steps.findIndex(s=>s.env?.DEVKIT_CATALOG_SIGNING_KEY));
});

test('failed host validation, missing digests and reordered artifacts cannot pass the Ubuntu handoff',
  {skip:process.platform==='win32'},async t=>{
  const cwd=await mkdtemp(join(tmpdir(),'catalog-handoff-'));
  t.after(()=>rm(cwd,{recursive:true,force:true}));
  const output=join(cwd,'output'), file=join(cwd,'dist/catalog-candidate.json');
  await mkdir(join(cwd,'dist'));
  await mkdir(join(cwd,'scripts'));
  await writeFile(join(cwd,'scripts/validate-host-candidate.mjs'),
    "if (process.env.DEVKIT_HOST_REPO !== 'accepted') process.exit(1);");
  const run=(s,env)=>execFileSync('bash',['-e','-c',s.run],{
    cwd,env:{PATH:process.env.PATH,GITHUB_OUTPUT:output,...env},stdio:'pipe',
  });
  const plugins=[{id:'sample-a'},{id:'sample-b'}];
  const contents=JSON.stringify({schema:3,type:'candidate',plugins});
  await writeFile(file,contents);
  assert.throws(()=>run(hostGate,{}));
  await assert.rejects(readFile(output),{code:'ENOENT'});
  run(hostGate,{DEVKIT_HOST_REPO:'accepted'});
  const digest=createHash('sha256').update(contents).digest('hex');
  assert.equal((await readFile(output,'utf8')).trim(),'sha256='+digest);
  assert.throws(()=>run(byteCheck,{}));
  const env={VALIDATED_CANDIDATE_SHA256:digest};
  run(byteCheck,env);
  const reordered=plugins.toReversed();
  assert.equal(packageDigest(plugins),packageDigest(reordered));
  await writeFile(file,JSON.stringify({schema:3,type:'candidate',plugins:reordered}));
  assert.throws(()=>run(byteCheck,env));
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
