import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { descriptors } from '../scripts/descriptors.mjs';
import { buildService } from '../scripts/build-service.mjs';

const services = (await descriptors()).filter(item => item.service);
async function load(id) {
  const { source, digest } = await buildService(id);
  assert.equal(createHash('sha256').update(source).digest('hex'), digest);
  const url = 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
  const { register } = await import(url);
  return register({ workspaceProvider: section => section, pluginContract: () => ({ id }) });
}

for (const spec of services) {
  test(spec.id + ' loads its private service without a DevKit checkout', async () => {
    assert.ok(spec.contributes.workspaces?.length || spec.contributes.protocols?.length);
    const api = await load(spec.id);
    assert.equal(typeof api.open, 'function');
    if (spec.service.resources) assert.equal(typeof api.resources, 'function');
    if (spec.service.consent) assert.ok(spec.service.background);
  });
}
test('scheduler and SQL checks ship in the plugin artifact', async () => {
  const jobs = await load('cron-jobs');
  assert.deepEqual(jobs.computeNextRuns('0 9 * * *', 'UTC', 1, Date.parse('2026-02-03T09:00:00Z')), ['2026-02-04T09:00:00.000Z']);
  const db = await load('db-workbench');
  assert.equal(db.isReadOnlySql('SELECT 1'), true);
  assert.equal(db.isReadOnlySql('DELETE FROM items'), false);
});
