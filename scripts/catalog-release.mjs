import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { readJson } from './descriptors.mjs';
import { planReleases, sha256 } from './release-plan.mjs';

export const repository = 'suyh1/DevKit-Plugins';
export const lockPath = 'registry/catalog-release.json';
export const versionPath = 'registry/versions.json';
export const candidatePath = 'dist/catalog-candidate.json';
// No prior catalog is trusted at bootstrap. This is the canonical digest of
// the reviewed 77-package versions lock at ad46831, including historical URLs.
const initialVersions = '6f2ff644846f981667389e81d585397e9a366ba3ead417abf0d63c17c696c02a';

function normalized(value) {
  if (Array.isArray(value)) return value.map(normalized);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key,normalized(value[key])]));
}
export const fingerprint = value => sha256(JSON.stringify(normalized(value)));
export const packageDigest = plugins => fingerprint([...plugins].sort((a,b)=>a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

export function checkLock(lock) {
  const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  if (lock?.schema !== 3 || Object.keys(lock).length !== 5 ||
      !Number.isSafeInteger(lock.sequence) || lock.sequence < 1 ||
      !(lock.sequence === 1 ? lock.predecessor === null : hash(lock.predecessor)) ||
      !hash(lock.versionsSha256) || !hash(lock.candidateSha256)) throw Error('Invalid catalog release lock');
  if (lock.sequence === 1 && lock.versionsSha256 !== initialVersions)
    throw Error('Initial release must use the reviewed package versions');
}

export function releaseLock(previous, pins, plugins) {
  if (previous) checkLock(previous);
  planReleases(plugins, pins, []);
  const lock = {schema:3, sequence:(previous?.sequence ?? 0) + 1,
    predecessor:previous ? fingerprint(previous) : null,
    versionsSha256:fingerprint(pins), candidateSha256:packageDigest(plugins)};
  checkLock(lock);
  return lock;
}

export function validatePlan(lock, pins, candidate) {
  checkLock(lock);
  if (candidate?.schema !== 3 || candidate.type !== 'candidate' || Object.keys(candidate).length !== 3 ||
      !Array.isArray(candidate.plugins) || !candidate.plugins.length ||
      fingerprint(pins) !== lock.versionsSha256 || packageDigest(candidate.plugins) !== lock.candidateSha256)
    throw Error('Stale or incomplete catalog release plan');
  planReleases(candidate.plugins, pins, []);
}

export function releaseScope({ event, repositoryName, ref, previous, next, versionsChanged }) {
  if (event !== 'push' || repositoryName !== repository || ref !== 'refs/heads/main') return false;
  if (isDeepStrictEqual(previous,next)) {
    if (versionsChanged) throw Error('Prepare the catalog release lock with the package versions');
    return false;
  }
  checkLock(next);
  if (previous) checkLock(previous);
  if (next.sequence !== (previous?.sequence ?? 0) + 1 ||
      next.predecessor !== (previous ? fingerprint(previous) : null))
    throw Error('Unexpected catalog sequence or predecessor');
  return true;
}

export async function loadPlan() {
  const lock = await readJson(lockPath), pins = await readJson(versionPath), candidate = await readJson(candidatePath);
  validatePlan(lock, pins, candidate);
  return { lock, pins, plugins:candidate.plugins };
}

function inspectPush() {
  const {GITHUB_REPOSITORY:repositoryName,GITHUB_REF:ref,GITHUB_EVENT_NAME:event,GITHUB_SHA:sha,BEFORE:before} = process.env;
  if (event !== 'push' || repositoryName !== repository || ref !== 'refs/heads/main') return false;
  for (const commit of [before,sha])
    if (!/^[a-f0-9]{40}$/.test(commit)) throw Error('Expected a main push with a valid predecessor');
  const git = (...args) => execFileSync('git',args,{encoding:'utf8'}).trim();
  const previous = git('ls-tree','--name-only',before,'--',lockPath) ? JSON.parse(git('show',before+':'+lockPath)) : null;
  const next = git('ls-tree','--name-only',sha,'--',lockPath) ? JSON.parse(git('show',sha+':'+lockPath)) : null;
  const versionsChanged = Boolean(git('diff','--name-only',before,sha,'--',versionPath));
  return releaseScope({ event, repositoryName, ref, previous, next, versionsChanged });
}

async function prepare(advance) {
  const { verify } = await import('./catalog.mjs');
  const { json, writeOutput } = await import('../sdk/package.mjs');
  const { updateGuides } = await import('./downloads.mjs');
  const plugins = await verify();
  const pins = await readJson(versionPath);
  const previous = await readJson(lockPath).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  const lock = releaseLock(previous,pins,plugins);
  if (!advance && previous?.candidateSha256 === lock.candidateSha256 &&
      previous.versionsSha256 === lock.versionsSha256) {
    console.log('Release plan unchanged at sequence', previous.sequence);
    return;
  }
  await updateGuides(false, lock.sequence);
  await writeOutput(lockPath, json(lock));
  console.log('Review the V3 release lock, package pins and guides before pushing to main.', lock);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const mode = process.argv.slice(2).join(' ');
  if (mode === '--scope') console.log('release=' + inspectPush());
  else if (mode === '--check') await loadPlan();
  else if (mode === '--prepare' || mode === '--prepare --advance') await prepare(mode.endsWith('--advance'));
  else throw Error('Expected --scope, --check or --prepare [--advance]');
}
