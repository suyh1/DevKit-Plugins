import { mkdir, copyFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { buildSnapshot, verifyCatalog, libraryName, objectName, snapshotRefs } from '../sdk/plugin-catalog-v3.mjs';
import { capacityReport, catalogCapacity, checkCatalogCapacity } from './catalog-capacity.mjs';
import { loadPlan, packageDigest, verifyHistoryLock, repository, validatePlan } from './catalog-release.mjs';
import { readJson } from './descriptors.mjs';
import { planReleases } from './release-plan.mjs';
import { recoveryRequest } from './recovery-request.mjs';

export const headName = 'catalog-head.json';
export const stage = 'dist/release';
export const encode = value => Buffer.from(JSON.stringify(value));

export function signedRelease({ plugins, pins, lock, history=[], previous, privateKey, publicKey }) {
  checkCatalogCapacity(plugins);
  verifyHistoryLock(lock,history);
  validatePlan(lock,pins,{schema:3,type:'candidate',plugins});
  if ((previous?.head?.sequence ?? 0) !== lock.sequence - 1) throw Error('Missing previous signed snapshot');
  const prior = previous ? verifyCatalog(previous, publicKey).plugins : [];
  planReleases(plugins,pins,prior,{history,sequence:lock.sequence});
  const snapshot = buildSnapshot(plugins,privateKey,lock.sequence,previous);
  const {plugins:verified, receipts} = verifyCatalog(snapshot, publicKey);
  if (packageDigest(verified) !== lock.candidateSha256) throw Error('Signed snapshot does not match the lock');
  // The offline file contains one signed receipt per logical plugin. Keep
  // providers before consumers even though the network tree uses hash order.
  const rank = new Map(plugins.map((p,i)=>[p.id,i]));
  receipts.sort((a,b)=>rank.get(a.plugins[0].id)-rank.get(b.plugins[0].id));
  const library = {schema:3,type:'library',receipts};
  verifyCatalog(library,publicKey);
  return { snapshot, library };
}

export function officialPush({publication=false,env=process.env}={}) {
  if (env.GITHUB_ACTIONS === 'true' && env.GITHUB_REPOSITORY === repository &&
      env.GITHUB_REF === 'refs/heads/main' && env.GITHUB_EVENT_NAME === 'push') return;
  const request = recoveryRequest(env,repository);
  // RELEASE_COMMIT is emitted only after independently checking the source
  // run and immutable state. Resuming signed files never invokes the signer.
  if (request && (publication || request.restart) && /^[a-f0-9]{40}$/.test(env.RELEASE_COMMIT)) return;
  throw Error('Release from the official main push or an authorized recovery only');
}

async function sign() {
  officialPush();
  const privateKey = process.env.DEVKIT_CATALOG_SIGNING_KEY;
  if (!privateKey) throw Error('Missing catalog signing key');
  const {publicKey} = await readJson('registry/catalog-key.json');
  const plan = await loadPlan();
  const previous = plan.lock.sequence > 1 ? await readJson('dist/previous-snapshot.json') : null;
  const { snapshot, library } = signedRelease({...plan, previous, publicKey, privateKey});
  await mkdir(stage);
  const write = (filename,data) => writeFile(stage+'/'+filename,encode(data),{flag:'wx'});
  await write(headName,snapshot.head);
  await write(libraryName,library);
  const refs = snapshotRefs(snapshot);
  for (const ref of refs) if (ref.release.startsWith('catalog-v3-'+plan.lock.sequence+'-'))
    await write(objectName(ref),snapshot.objects[ref.sha256]);
  // Bootstrap references already published packages. Only changes after the
  // first sequence need new package attestations.
  if (previous) {
    const before = new Map(verifyCatalog(previous,publicKey).plugins.map(p=>[p.id,p.sha256]));
    for (const item of plan.plugins) {
      if (before.get(item.id) !== item.sha256)
        await copyFile('dist/'+item.filename,stage+'/'+item.filename);
    }
  }
  // Local handoff only. The snapshot contains repeated historical objects
  // and is never globbed into the public release or its attestation.
  const bytes = encode(snapshot);
  await writeFile('dist/signed-snapshot.json',bytes,{flag:'wx'});
  console.log('V3 signed and verified', {sequence:snapshot.head.sequence,count:snapshot.head.count,
    bytes:bytes.length,objects:refs.length,headBytes:encode(snapshot.head).length,root:snapshot.head.root.sha256});
  const {summary,warnings} = capacityReport(catalogCapacity(snapshot,library));
  console.log(summary);
  for (const warning of warnings) console.warn('::warning::'+warning);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) await sign();
