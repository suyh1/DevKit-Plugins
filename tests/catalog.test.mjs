import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyPackage } from '../scripts/catalog.mjs';
import { checkIdentity, digest, pack } from '../sdk/package.mjs';

test('reserved store filenames and Windows device IDs are rejected before packaging', async () => {
  const version = '1.0.0';
  for (const id of ['catalog','catalog-v3','con','prn','aux','nul','com0','com9','lpt0','lpt9']) {
    assert.throws(() => checkIdentity({ id, version }), /Invalid plugin ID/, id);
    await assert.rejects(pack(undefined, { id, version }, {}), /Invalid plugin ID/, id);
  }
  for (const id of ['catalog-helper','catalog-v3-demo','com10','lpt10','console'])
    assert.doesNotThrow(() => checkIdentity({ id, version }), id);
});

test('only a development build may differ from the release digest, never from its own catalog', () => {
  const bytes = Buffer.from('build');
  const item = { filename: 'demo-1.0.0.devkit-plugin', version: '1.0.0', sha256: digest(bytes), size: bytes.length };
  assert.doesNotThrow(() => verifyPackage(item, bytes, undefined, {development:true}));
  assert.throws(() => verifyPackage(item, bytes, undefined), /versions.json/);
  const pin = { version: item.version, sha256: digest(Buffer.from('release')) };
  assert.doesNotThrow(() => verifyPackage(item, bytes, item));
  assert.throws(() => verifyPackage(item, bytes, pin), /versions.json/);
  assert.doesNotThrow(() => verifyPackage(item, bytes, pin, { development: true }));
  for (const development of [true, false]) {
    assert.throws(() => verifyPackage(item, Buffer.from('other'), item, { development }), /Corrupt/);
    assert.throws(() => verifyPackage({ ...item, size: 0 }, bytes, item, { development }), /Corrupt/);
    assert.throws(() => verifyPackage(item, bytes, { ...item, version: '1.0.1' }, { development }), /versions.json/);
  }
});
