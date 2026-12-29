import { generateKeyPairSync } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { buildSnapshot, sealCatalog, snapshotFiles, objectUrl } from '../sdk/plugin-catalog-v3.mjs';
import { loadPlan, packageDigest } from './catalog-release.mjs';
import { root, targets } from './descriptors.mjs';

// Exercise the actual published reader before the workflow receives any signing
// secret. Business snapshots and the host's own fixtures are deliberately absent.
export async function validateHostCandidate(plugins, sequence, checkout = process.env.DEVKIT_HOST_REPO || path.join(root,'../DevKit')) {
  const { validateCatalog, fetchCatalogInventory, supportedPluginFor } =
    await import(pathToFileURL(path.resolve(checkout,'server/plugin-catalog.mjs')));
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const snapshot = buildSnapshot(plugins, privateKey, sequence);
  const files = snapshotFiles(snapshot);
  const online = await fetchCatalogInventory(snapshot.head, publicKey, ref => files.get(objectUrl(ref)));
  const offline = validateCatalog(sealCatalog(plugins,privateKey),publicKey);
  const digest = packageDigest(plugins);
  if (packageDigest(online.plugins) !== digest || packageDigest(offline) !== digest)
    throw Error('Host and candidate inventories differ');
  for (const item of online.plugins) {
    for (const platform of Object.keys(targets)) {
      if ((item.platforms.includes('all') || item.platforms.includes(platform)) && !supportedPluginFor(item,platform))
        throw Error('Unsupported by the release host: ' + item.id + ' on ' + platform);
    }
  }
  return digest;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const {plugins, lock} = await loadPlan();
  const digest = await validateHostCandidate(plugins,lock.sequence);
  if (digest !== lock.candidateSha256) throw Error('Host check does not match the release lock');
  console.log('DevKit verified online and offline candidates:', plugins.length, Object.keys(targets),digest);
}
