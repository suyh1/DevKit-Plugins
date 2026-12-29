import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { buildSnapshot } from '../sdk/plugin-catalog-v3.mjs';
import { packageUrl } from '../scripts/descriptors.mjs';
import { fingerprint, packageDigest, releaseLock } from '../scripts/catalog-release.mjs';
import { prepareVersions, planReleases, sha256 } from '../scripts/release-plan.mjs';
import { verifyBaseline } from '../scripts/published-baseline.mjs';

const keys=generateKeyPairSync('ed25519');
const item=(id,version='1.0.0')=>{
  const filename=id+'-'+version+'.devkit-plugin';
  return {id,logicalId:id,publisher:'example',filename,version,sha256:sha256(filename)};
};
const released=item('sample');
const tag='plugins-20261201-000000000001';
released.url=packageUrl(tag,released.filename);
const pins={sample:{version:released.version,release:tag,sha256:released.sha256}};
const lock={schema:3,sequence:2,predecessor:'a'.repeat(64),candidateSha256:packageDigest([released]),versionsSha256:fingerprint(pins)};
const snapshot=buildSnapshot([released],keys.privateKey,2);

test('the verified public inventory must match both locks exactly',()=>{
  assert.deepEqual(verifyBaseline(lock,snapshot,keys.publicKey).pins,pins);
  assert.throws(()=>verifyBaseline({...lock,sequence:3},snapshot,keys.publicKey),/sequence/);
  for (const field of ['versionsSha256','candidateSha256'])
    assert.throws(()=>verifyBaseline({...lock,[field]:'f'.repeat(64)},snapshot,keys.publicKey),/incomplete/);
  assert.throws(()=>verifyBaseline(lock,snapshot,generateKeyPairSync('ed25519').publicKey),/签名/);
});

test('changing one of two pending packages replaces the draft, preserving the public batch',()=>{
  const baseline=verifyBaseline(lock,snapshot,keys.publicKey);
  const first=[released,item('orbit'),item('lumen')];
  const second=[released,item('orbit','1.1.0'),item('lumen')];
  const attach=(plugins,pins)=>plugins.map(p=>({...p,url:packageUrl(pins[p.id].release,p.filename)}));
  const draft=prepareVersions(baseline.pins,first).pins;
  const stale=prepareVersions(draft,second).pins;
  assert.throws(()=>planReleases(attach(second,stale),stale,baseline.plugins),/Incomplete unpublished batch/);
  const revised=prepareVersions(baseline.pins,second).pins;
  assert.equal(revised.orbit.release,revised.lumen.release);
  assert.deepEqual(revised.sample,pins.sample);
  const prepared=[first,second].map((plugins,i)=>{
    const versions=i?revised:draft;
    const candidate=attach(plugins,versions);
    assert.equal(planReleases(candidate,versions,baseline.plugins).size,2);
    return releaseLock(baseline.lock,versions,candidate);
  });
  assert.deepEqual(prepared.map(l=>l.sequence),[3,3]);
  assert.notEqual(prepared[0].candidateSha256,prepared[1].candidateSha256);
});
