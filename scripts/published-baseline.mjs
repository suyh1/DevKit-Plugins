import { catalogUrl, libraryUrl, lockPath, readJson } from './descriptors.mjs';
import { verifyCatalog, libraryName } from '../sdk/plugin-catalog-v3.mjs';
import { checkLock, fingerprint, validatePlan } from './catalog-release.mjs';
import { readSnapshot } from './publish.mjs';

export const predecessorPath = 'registry/catalog-predecessor.json';

// The V3 publication remains the authority. Local files only identify which
// reviewed release lock the signed snapshot must match.
export function verifyBaseline(lock, snapshot, publicKey) {
  checkLock(lock);
  if (snapshot?.type !== 'snapshot' || lock.sequence !== snapshot.head?.sequence)
    throw Error('Unexpected signed baseline sequence');
  const {plugins} = verifyCatalog(snapshot,publicKey);
  const pins = Object.fromEntries(plugins.map(p => [p.id, {
    version:p.version,sha256:p.sha256,release:new URL(p.url).pathname.split('/').at(-2),
  }]));
  validatePlan(lock,pins,{schema:3,type:'candidate',plugins});
  return {plugins,pins,lock,snapshot};
}

async function readBaseline(url) {
  const {publicKey} = await readJson('registry/catalog-key.json');
  // Rehearsals can mount a previously verified production snapshot. This
  // input never replaces the key, release lock or the publish-time remote check.
  const mounted = process.env.DEVKIT_BASELINE_FILE && await readJson(process.env.DEVKIT_BASELINE_FILE);
  const snapshot = mounted ? mounted.snapshot : await readSnapshot(url,publicKey);
  return {publicKey,snapshot,mounted};
}

function checked(lock,{publicKey,snapshot,mounted}) {
  if (mounted && fingerprint(mounted.lock)!==fingerprint(lock)) throw Error('Wrong mounted release lock');
  return verifyBaseline(lock,snapshot,publicKey);
}

export async function previousRelease(next) {
  checkLock(next);
  const previous = await readJson(predecessorPath);
  if (next.sequence !== previous.sequence+1 || next.predecessor !== fingerprint(previous))
    throw Error('Unexpected catalog predecessor');
  return checked(previous,await readBaseline(libraryUrl(previous.sequence).replace(libraryName,'catalog-head.json')));
}

export async function publishedBaseline(current) {
  current ??= await readJson(lockPath);
  checkLock(current);
  const source = await readBaseline(catalogUrl);
  if (source.snapshot.head.sequence === current.sequence) return checked(current,source);
  // Replacing an unpublished draft must never consume an extra sequence.
  const previous = await readJson(predecessorPath);
  if (current.sequence!==previous.sequence+1 || current.predecessor!==fingerprint(previous))
    throw Error('Local and published releases diverged. Recover the pending release first.');
  return checked(previous,source);
}
