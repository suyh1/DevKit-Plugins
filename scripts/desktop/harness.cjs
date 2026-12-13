// Loaded only by the trusted checkout's Electron test runner.
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const hostRequire = createRequire(process.env.DEVKIT_TEST_HARNESS);
module.exports = {
  hostRequire,
  harnessDirectory: require('node:path').dirname(process.env.DEVKIT_TEST_HARNESS),
  hostImport: file => import(pathToFileURL(hostRequire.resolve(file)).href),
};
