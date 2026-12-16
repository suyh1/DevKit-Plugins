import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildService } from '../scripts/build-service.mjs';
import * as atomic from './host-fixture/atomic-file.mjs';

// Exercise the shipped service entry points in isolation. The display name and token
// are deliberately varied independently. No real shared account or live registry is used.
test('shared and local release actors are labels and cannot issue an approval', async t => {
  const { source } = await buildService('audit-release');
  const { register } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const api = register({
    ...atomic,
    workspaceLoader: (_name,_path,load) => ({ load }),
    createAuditLog: () => ({ record() {}, flush() {} }),
  });
  const folder = await mkdtemp(join(tmpdir(), 'release-gate-'));
  const manager = await api.createOpsHub(folder);
  t.after(async () => { await manager.close(); await rm(folder, { recursive: true, force: true }); });
  const section='audit-release';
  const draft={ title:'fixture', actor:'forged', reviewer:'forged', approval:true, status:'approved' };
  const local = await api.desktop(manager,'upsert',draft,{section});
  const record=local.data.releases[0];
  assert.equal(record.status,'draft');
  assert.equal(record.updatedBy,'本机');
  assert.equal(record.reviewer,undefined);
  const shared = (action, visitor, token) => api.shared(manager, action, {...draft,id:record.id,status:'released'}, {
    section,session:{visitor},token,access:{edit:true},
  });
  for(const [visitor,token] of [['member','session-a'],['member','session-b'],['','anonymous']]) {
    const {releases:[item]}=await shared('upsert',visitor,token);
    assert.equal(item.status,'released');
    assert.equal(item.updatedBy,visitor||'共享访客');
    assert.equal(item.approval,undefined);
    assert.equal(item.reviewer,undefined);
  }
  const attempts=await Promise.allSettled([shared('approve','member','session-a'),shared('reject','other','session-c')]);
  for (const attempt of attempts) {
    assert.equal(attempt.status,'rejected');
    assert.equal(attempt.reason.status,404);
  }
  await assert.rejects(api.dependency(manager,'upsert',draft),{status:403});
});
