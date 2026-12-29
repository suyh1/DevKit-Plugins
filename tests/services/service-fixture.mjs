import { fromHost } from './host.mjs';
// Only integration tests load the trusted local plugin source. Application and
// packaging entry points never import this helper.
import test, { after } from 'node:test';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
const { buildPlugins }=await fromHost("scripts/dev-plugins.mjs");
const { serviceBindings, servePluginRequest }=await fromHost("server/plugin-services.mjs");
const installed=await fromHost("server/official-plugins.mjs");
const { createOpsHub: createNetworkHub }=await fromHost("server/ops-hub.mjs");

const repo = path.resolve(import.meta.dirname,'../..');
export const serviceTest = test;
const modules = new Map();
let folder;
export async function fixture(id) {
  if (modules.has(id)) return modules.get(id);
  const { buildService } = await import(pathToFileURL(path.join(repo, 'scripts/build-service.mjs')).href);
  if (!folder) {
    folder = await mkdtemp(path.join(tmpdir(), 'devkit-service-test-'));
    after(() => rm(folder, { recursive: true, force: true, maxRetries: 3 }));
  }
  const file = path.join(folder, id + '.mjs');
  await writeFile(file, (await buildService(id)).source);
  const mod = await import(pathToFileURL(file).href);
  const api = mod.register({ ...serviceBindings(), get officialPlugins() { return installed.officialPlugins; } });
  modules.set(id, api);
  return api;
}

const { createPluginRegistry }=await fromHost("shared/workspace-plugins.mjs");
const { sharingDeclarations }=await fromHost("shared/sharing.mjs");
export const fixtureSharing = sharingDeclarations(createPluginRegistry(
  await (await import(pathToFileURL(path.join(repo,'scripts/descriptors.mjs')))).descriptors()
));

export function guestFixtures(entries) {
  return {
    declarations: () => fixtureSharing,
    supports: section => Object.hasOwn(entries, section),
    async guest(ctx) {
      const [id, manager] = entries[ctx.section];
      return servePluginRequest(await fixture(id), manager, ctx);
    },
  };
}

export async function createOpsHub(directory, options) {
  const instances = new Map([['net-diag', await createNetworkHub(directory, options)]]);
  for (const id of ['env-vault', 'runbooks', 'audit-release'])
    instances.set(id, await (await fixture(id)).createOpsHub(directory));
  return {
    request: (name, ...args) => instances.get(name).request(name, ...args),
    close: () => Promise.all([...instances.values()].map(m => m.close())),
  };
}

export async function stageServiceTests(directory, catalogFile, ids) {
  const { catalogKey } = await fromHost("server/plugin-catalog.mjs");
  const { signedCatalog, publicKey } = await fromHost("scripts/plugin-fixture.mjs");
  const build = path.join(directory, 'fixtures');
  await buildPlugins(repo, build, ids);
  const { plugins } = JSON.parse(await readFile(path.join(build, 'dev-plugins.json')));
  const { validateCatalog } = await fromHost("server/plugin-catalog.mjs");
  validateCatalog(JSON.parse(await readFile(catalogFile)), publicKey);
  // Keep the baseline and offline V3 receipts separate, as in a real import.
  // Only change the isolated test copy. Production never reads a key from the environment.
  const verifier = path.join(directory, 'server/plugin-catalog.mjs');
  const source = (await readFile(verifier, 'utf8')).replaceAll('\r\n', '\n');
  await writeFile(verifier, source.replace(catalogKey, publicKey));
  await writeFile(path.join(build,'plugin-catalog-v3.json'), signedCatalog(...plugins));
  const { onlineFixture } = await fromHost("scripts/sign-fixture.mjs");
  await writeFile(path.join(build, 'catalog-v3.json'), JSON.stringify(onlineFixture(plugins).snapshot));
  return { publicKey, packages: Object.fromEntries(plugins.map(pkg => [pkg.id, path.join(build, pkg.filename)])) };
}
export const localServices = true;

export async function mockFixture(directory, plugins) {
  const api = await fixture('mock-data');
  const mock = await api.open({ directory, section: 'mock', plugins });
  return {
    request: (_section, ...args) => mock.request(...args),
    serveMock: (...args) => mock.serve(...args),
    close: () => mock.close(),
    mock,
  };
}
