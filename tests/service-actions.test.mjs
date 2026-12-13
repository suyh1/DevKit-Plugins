import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { descriptors, readJson, root } from '../scripts/descriptors.mjs';
import { serviceActions } from '../sdk/plugin-contract-v2.mjs';

const entry = 'workspaces/example';
const sample = { id: 'example', service: {}, contributes: { workspaces: ['example'] },
  permissions: [{ id: 'review' }, { id: 'approve' }] };
const read = { surfaces: ['portal'], permission: 'enabled', scope: 'own', write: false, maxBytes: 96 };
const compile = (rule, item = sample) => serviceActions(item, { [entry]: { probe: rule } });

test('each service has signed operations for every workspace and display adapter', async () => {
  const specs = (await descriptors()).filter(spec => spec.service);
  const seen = new Set();
  let total = 0;
  for (const spec of specs) {
    const table = await readJson(path.join(root, 'plugins', spec.id, 'service/actions.json'));
    const rules = serviceActions(spec, table);
    total += rules.size;
    for (const [path, rule] of rules) {
      assert.equal(path, rule.entry + '/' + rule.id);
      assert.ok(Object.isFrozen(rule) && Object.isFrozen(rule.permission));
      for (const surface of rule.surfaces) seen.add(surface);
    }
  }
  assert.ok(specs.length >= 18);
  assert.ok(total >= 200);
  assert.deepEqual([...seen].sort(), ['anonymous','cli','desktop','plugin','portal']);
  console.log(specs.length, 'packages declare', total, 'operations');
});

test('policies reject unknown entries, implicit grants, ambiguous operations and unsafe transport changes', () => {
  assert.throws(() => serviceActions(sample), /missing/);
  assert.throws(() => serviceActions(sample, { 'workspaces/other': { probe: read } }), /other/);
  assert.throws(() => serviceActions(sample, { [entry]: { 'list probe': read, probe: read } }), /probe/);
  assert.throws(() => serviceActions(sample, { [entry]: { constructor: read } }), /constructor/);
  for (const patch of [
    { surfaces: [] }, { surfaces: ['portal','portal'] }, { surfaces: ['web'] }, { scope: 'any' },
    { write: 'no' }, { write: true }, { maxBytes: 0 }, { maxBytes: 16_100_001 }, { maxBytes: 50.5 },
    { permission: [] }, { permission: 'unknown' }, { permission: ['review','review'] },
    { anyPermission: ['enabled'] }, { optional: true }, { methods: ['PUT'] }, { methods: [] },
    { methods: ['GET','POST'], write: true, permission: 'review' }, { surfaces: ['anonymous'] },
    { surfaces: ['plugin'], write: true }, { write: true, permission: ['enabled'] },
  ]) assert.throws(() => compile({ ...read, ...patch }), /service.actions/);
  const any = compile({ ...read, write: true, anyPermission: ['review','approve'] });
  assert.deepEqual(any.get(entry + '/probe').anyPermission, ['review','approve']);
  const all = compile({ ...read, write: true, permission: ['review','approve'] });
  assert.deepEqual(all.get(entry + '/probe').permission, ['review','approve']);
  const shared = { ...read, surfaces: ['anonymous'], scope: 'shared', methods: ['GET','POST'] };
  assert.throws(() => serviceActions(sample, { [entry]: { public: shared } }), /public/);
  assert.throws(() => compile(read, { ...sample, service: { publicRoute: true } }), /public/);
  assert.throws(() => compile(read, { ...sample, service: { resources: true } }), /workspace-resources/);
});

test('an upgrade may add an inline grant to its private policy but cannot replace a signed rule', () => {
  const action = { ...read, permission: 'review', entry, id: 'publish', write: true };
  const upgrade = { ...sample, actions: [action] };
  const rules = compile(read, upgrade);
  assert.equal(rules.get(entry + '/publish').write, true);
  assert.deepEqual(rules.get(entry + '/probe').permission, ['enabled']);
  assert.throws(() => compile(read, { ...sample, actions: [{ ...action, id: 'probe' }] }), /probe/);
});

test('transport limits and local and remote operation names must match the signed display profile', () => {
  const profile = { ...sample, contributes: { protocols: ['view'] },
    sessionProfiles: [{ slot: 'view', kind: 'display', localRoutes: ['start'] }],
    portalAccess: [{ group: 'protocols', slot: 'view', grants: ['review'], operations: { start: { maxBytes: 96 } } }] };
  const policy = rule => serviceActions(profile, { 'protocols/view': { start: rule } });
  const rule = { ...read, permission: 'review', surfaces: ['portal','desktop'] };
  assert.equal(policy(rule).size, 1);
  for (const patch of [{ maxBytes: 97 }, { permission: 'approve' }, { surfaces: ['desktop'] }, { surfaces: ['portal'] }])
    assert.throws(() => policy({ ...rule, ...patch }), /protocols/);
});
