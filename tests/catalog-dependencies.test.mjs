import test from 'node:test';
import assert from 'node:assert/strict';
import { orderCatalogPlugins, verify } from '../scripts/catalog.mjs';
import { limits } from '../sdk/plugin-catalog-v3.mjs';

const platforms = ['win32-x64', 'linux-x64', 'linux-arm64', 'darwin-arm64'];
const needs = (id, min = 1, max = 2) => ({ id, min, max, optional: false });
const provider = (id, capability, platform = 'all', version = 1) =>
  ({ id, platforms: [platform], provides: [{ id: capability, version }] });
const consumer = { id: 'canvas', platforms: ['all'], requires: [needs('ink')] };
const variants = platforms.map(platform => provider('ink-' + platform, 'ink', platform));

test('universal consumers require exactly one compatible provider on each platform', () => {
  const other = { id: 'other', platforms: ['all'] };
  const source = [other, consumer, ...variants];
  assert.deepEqual(orderCatalogPlugins(source), [other, ...variants, consumer]);
  assert.equal(source[1], consumer);
  for (const platform of platforms) {
    const remaining = variants.filter(p => !p.platforms.includes(platform));
    const wrong = provider('old-' + platform, 'ink', platform, 3);
    const missing = new RegExp('canvas: missing dependency ink .*' + platform);
    assert.throws(() => orderCatalogPlugins([consumer, ...remaining]), missing);
    assert.throws(() => orderCatalogPlugins([consumer, ...remaining, wrong]), missing);
    const overlap = provider('extra-' + platform, 'ink', platform, 2);
    assert.throws(() => orderCatalogPlugins([consumer, provider('common', 'ink'), overlap]),
      new RegExp('canvas: ambiguous dependency ink .*' + platform));
  }
});

test('platform-specific edges do not create spurious cycles across platforms', () => {
  const a = { ...provider('a-win', 'ink', 'win32-x64'), requires: [needs('paper')] };
  const b = { ...provider('b-linux', 'paper', 'linux-arm64'), requires: [needs('ink')] };
  const c = provider('b-win', 'paper', 'win32-x64');
  const d = provider('a-linux', 'ink', 'linux-arm64');
  assert.deepEqual(orderCatalogPlugins([a, b, c, d]), [c, a, d, b]);
  assert.throws(() => orderCatalogPlugins([a, b, { ...c, requires: [needs('ink')] }, d]),
    /Circular plugin dependency.*win32-x64/);
});

test('only partial builds permit external providers and optional offers do not constrain order', () => {
  const partial = { partial: true };
  const first = variants[0];
  assert.deepEqual(orderCatalogPlugins([consumer], partial), [consumer]);
  assert.deepEqual(orderCatalogPlugins([consumer, first], partial), [first, consumer]);
  assert.throws(() => orderCatalogPlugins([consumer, first, provider('extra', 'ink')], partial), /ambiguous/);
  const cycle = { ...first, requires: [needs('paint')] };
  assert.throws(() => orderCatalogPlugins([{ ...consumer, provides: [{ id: 'paint', version: 1 }] }, cycle], partial),
    /Circular plugin dependency/);
  const optional = { ...consumer, requires: [{ ...needs('ink'), optional: true }] };
  assert.deepEqual(orderCatalogPlugins([optional, first]), [optional, first]);
});

test('verifying an unsigned candidate always checks the full graph, even with development digests', async () => {
  const row = { ...consumer, format: 2, publisher: 'example', logicalId: 'canvas', kind: 'tool',
    category: 'example.drawing', taxonomyVersion: '1.0', domains: ['sample'], outcome: 'Draw',
    contributes: { tools: ['draw'] }, primaryEntry: 'tools/draw' };
  const candidate = { schema: 3, type: 'candidate', plugins: [row] };
  for (const development of [false, true])
    await assert.rejects(verify({ candidate, development }), /canvas: missing dependency ink/);
});

test('a catalog-length dependency chain orders and detects cycles without recursive calls', () => {
  const chain = Array.from({ length: limits.count }, (_, i) => ({
    ...provider('item-' + i, 'cap-' + i), requires: i ? [needs('cap-' + (i - 1))] : [],
  }));
  const reversed = [...chain].reverse();
  assert.deepEqual(orderCatalogPlugins(reversed), chain);
  chain[0].requires.push(needs('cap-' + (chain.length - 1)));
  assert.throws(() => orderCatalogPlugins(reversed), /Circular plugin dependency/);
});
