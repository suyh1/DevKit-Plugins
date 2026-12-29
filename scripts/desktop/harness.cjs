const fixtureItems = require('../fixture-items.cjs');
// Loaded only by the trusted checkout's Electron test runner.
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const hostRequire = createRequire(process.env.DEVKIT_TEST_HARNESS);
module.exports = {
  hostRequire,
  harnessDirectory: require('node:path').dirname(process.env.DEVKIT_TEST_HARNESS),
  hostImport: file => import(pathToFileURL(hostRequire.resolve(file)).href),
};

// The staged host verifies the signature with this run's isolated test key.
module.exports.testPackage = async id => {
  const directory = process.env.DEVKIT_TEST_PACKAGES;
  if (!directory) return (await module.exports.hostImport('../scripts/test-plugins.mjs')).testPackage(id);
  const path = require('node:path');
  const proof = process.env.DEVKIT_DEV_CATALOG || path.join(directory, 'plugin-catalog-v3.json');
  const catalog = JSON.parse(await require('node:fs/promises').readFile(proof, 'utf8'));
  const item = fixtureItems(catalog).find(plugin => plugin.id === id);
  if (!item || path.basename(item.filename) !== item.filename) throw Error('Missing test package ' + id);
  return path.join(directory, item.filename);
};
