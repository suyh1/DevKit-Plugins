import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import JSZip from 'jszip';
import { exerciseMock, upgradeFixtures } from '../scripts/upgrade-fixtures.mjs';

test('offline upgrade packages include the new clients and keep their staged rules and permissions', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'devkit-upgrade-'));
  t.after(() => rm(temp, { recursive: true, force: true, maxRetries: 3 }));
  const output = await upgradeFixtures(temp);
  const { plugins } = JSON.parse(await readFile(join(output, 'dev-plugins.json'), 'utf8'));
  assert.deepEqual(plugins.map((p) => p.id).sort(), ['image-tools', 'mock-data', 'project-archive']);
  for (const { id, filename } of plugins) {
    const zip = await JSZip.loadAsync(await readFile(join(output, filename)), { checkCRC32: true });
    const manifest = JSON.parse(await zip.file('plugin.json').async('string'));
    assert.equal(manifest.version, '9.0.0');
    assert.equal(manifest.id, id);
    if (id === 'project-archive') {
      assert.deepEqual(
        manifest.actions.map(({ id, permission, scope, write }) => ({ id, permission, scope, write })),
        [{ id: 'remove-output', permission: 'delete-own', scope: 'own', write: true }],
      );
      for (const asset of ['ui.js', 'server/project-archive.mjs'])
        assert.match(await zip.file(asset).async('string'), /remove-output/);
      continue;
    }
    assert.doesNotMatch(await zip.file('ui.css').async('string'), /@import\b/i);
    assert.ok(zip.file('client.js'));
    if (id === 'image-tools') {
      const { fields } = manifest.desktop[0];
      assert.deepEqual(fields.find((f) => f.key === 'format').entries.slice(-2), [
        ['png', 'PNG'],
        ['avif', 'AVIF'],
      ]);
      assert.deepEqual(fields.find((f) => f.key === 'quality').hideWhen, { key: 'format', value: 'png' });
    } else {
      const worker = join(temp, 'fixture-worker.mjs');
      await writeFile(worker, await zip.file('tool.js').async('nodebuffer'));
      await exerciseMock({ current: () => manifest, publicFile: () => worker });
    }
  }
});
