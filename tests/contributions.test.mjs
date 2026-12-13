import assert from 'node:assert/strict';
import test from 'node:test';
import { toolContractCases } from './tool-contract.mjs';
import { available, canWriteTo } from '../sdk/contributions.ts';
import { descriptors, validateContributions } from '../scripts/descriptors.mjs';
import { packages } from '../scripts/downloads.mjs';
import { validateDeclaration } from '../sdk/plugin-contract-v2.mjs';

test('signed sharing presets require explicit write rights and cannot select a dangerous operation', async () => {
  const grants = packages(await descriptors()).flatMap(p => p.permissions ?? []);
  assert.equal(grants.filter(g => g.presets?.includes('edit')).length, 17);
  const item = packages([(await descriptors()).find(p => p.id === 'project-todos')])[0];
  const update = (risk, presets) => validateDeclaration({
    ...item, permissions: item.permissions.map(p => ({ ...p, risk, presets })),
  });
  assert.doesNotThrow(() => update('write', ['edit','collab']));
  for (const risk of ['read','destructive',undefined])
    assert.throws(() => update(risk, ['edit']), /permissions/);
  for (const selection of ['edit', [], ['full'], ['edit','edit']])
    assert.throws(() => update('write', selection), /permissions/);
});

test('workspace audit labels are bounded and scoped to the declaring entry', async () => {
  const workspace = (await descriptors()).find(p => p.id === 'traffic-proxy');
  const sample = packages([workspace])[0];
  const change = auditLabels => ({ ...sample, desktop:[{ ...sample.desktop[0], auditLabels }] });
  assert.equal(sample.desktop[0].auditLabels['save-to-mock'],'转存为模拟接口');
  assert.doesNotThrow(() => validateDeclaration(sample));
  for (const invalid of [{}, [], {system:''}, {'session.login':'替换'}, {constructor:'覆盖'},
    {run:'多行\n记录'}, {send:'x'.repeat(513)}]) {
    assert.throws(() => validateDeclaration(change(invalid)),/auditLabels/);
  }
});

test('desktop metadata belongs to the declared entry and contains bounded literal commands', () => {
  const validate = desktop => validateContributions([{ id: 'sample', kind: 'tool', tools: ['entry'], desktop }]);
  const item = { group: 'tools', id: 'entry', commands: ['转换'], examples: ['处理示例'] };
  assert.doesNotThrow(() => validate([item]));
  for (const bad of [{ id: 'other' }, { group: 'workspaces' }, { commands: ['a\nb'] },
    { examples: [1] }, { input: {} }, { sample: 'a'.repeat(8193) }])
    assert.throws(() => validate([{ ...item, ...bad }]), /desktop/i);
  assert.throws(() => validate([item, item]), /desktop/i);
});

test('plugins declare additional entries independently from their display names and package IDs', async () => {
  const specs = await descriptors();
  const entry = id => specs.find(p => p.id === id);
  for (const item of packages(specs)) {
    assert.ok(Object.values(item.contributes).some(ids => ids.length > 0), item.id);
    if (item.kind === 'tool') assert.deepEqual(item.contributes.tools, item.tools);
    if (['runtime','enhancement'].includes(item.kind)) assert.deepEqual(item.contributes.features, [item.capability]);
  }
  assert.deepEqual(entry('git').contributes.workspaces, ['git']);
  assert.deepEqual(entry('documents').contributes.workspaces, ['knowledge', 'dev-docs']);
  assert.deepEqual(entry('mock-data').contributes.workspaces, ['mock']);
  assert.deepEqual(entry('mock-data').tools, ['mock-data']);
  assert.deepEqual(entry('mermaid').contributes.tools, ['mermaid-diagram']);
  assert.deepEqual(entry('remote-desktop').contributes, { workspaces: [], protocols: ['vnc','rdp'] });
  assert.deepEqual(entry('terminal-tools').contributes, { workspaces: [], features: ['terminal-tools'] });
  assert.deepEqual(entry('file-transfer').contributes.protocols, ['ftp']);
  assert.deepEqual(entry('telnet').contributes.protocols, ['telnet']);
  assert.deepEqual(entry('linux-manual').contributes.features, ['linux-manual']);
  const drivers = packages([entry('serial-driver')]);
  assert.equal(drivers.length, 4);
  for (const driver of drivers) assert.deepEqual(driver.contributes.protocols, ['serial']);
});

test('invalid or conflicting declarations fail before building any packages', () => {
  const add = contributes => ({ id:'provider', contributes });
  for (const value of [null, [], 'name', { protocol:[] }, { tools:null }, { tools:'format' },
    { features:[''] }, { tools:[10] }, { protocols:['../local'] }, { workspaces:['git','git'] }]) {
    assert.throws(() => validateContributions([add(value)]), /Invalid|Duplicate/);
  }
  const workspace = { id:'team', kind:'workspace' };
  const worker = { id:'util', kind:'tool', tools:['format'] };
  assert.throws(() => validateContributions([add({})]), /Missing/);
  for (const [first,second] of [[workspace,add({workspaces:['team']})],[worker,add({tools:['format']})]]) {
    assert.equal(validateContributions([first,second]).size,2);
    assert.throws(()=>validateContributions([first,{...second,logicalId:first.id}]),/Duplicate/);
  }
  assert.throws(() => validateContributions([{ ...worker, contributes:{ tools:['other'] } }]), /must match/);
  validateContributions([{ ...workspace, contributes:{ workspaces:[], protocols:['remote'] } }, worker, add({ workspaces:['team','format'] })]);
});

test('the host must advertise each entry and independently grant writes to the target workspace', () => {
  for (const providers of [undefined, {}, Object.create({serial:'driver'})]) assert.equal(available(providers, 'serial'), false);
  assert.equal(available({ serial:'serial-driver-darwin-arm64' }, 'serial'), true);
  for (const target of ['knowledge','mock']) {
    const key = 'suyh1/plugin/workspaces/' + target, other = 'suyh1/other/workspaces/' + target;
    const workspaces = { [target]: 'plugin' };
    const workspaceEntries = { [key]: { provider: 'plugin', route: target } };
    const view = { workspaces, workspaceEntries };
    let allowed = other;
    const workspaceGranted = (id, grant) => id === allowed && grant === 'edit';
    assert.equal(canWriteTo(view, key), false);
    assert.equal(canWriteTo({ ...view, workspaceGranted }, key), false);
    allowed = key;
    assert.equal(canWriteTo({ ...view, workspaceGranted }, key), true);
    assert.equal(canWriteTo({ ...view, workspaceGranted, workspaces: {} }, key), false);
    assert.equal(canWriteTo({ ...view, workspaceGranted }, target), false);
    assert.equal(canWriteTo({ ...view, workspaceGranted, workspaces: { [target]: 'other' } }, key), false);
    const paired = { workspaces: { [key]: 'plugin', [other]: 'other' }, workspaceEntries: {
      [key]: { provider: 'plugin', route: key }, [other]: { provider: 'other', route: other },
    }, workspaceGranted };
    assert.equal(canWriteTo(paired, key), true);
    assert.equal(canWriteTo(paired, other), false);
    allowed = other;
    assert.equal(canWriteTo(paired, key), false);
    assert.equal(canWriteTo(paired, other), true);
  }
});

test('worker and contribution arrays must match in order without duplicates', async () => {
  const entry = (await descriptors()).find(p => p.id === 'frontend-performance');
  for (const { name, valid, value } of toolContractCases(entry)) {
    if (valid) assert.doesNotThrow(() => validateContributions([value]), name);
    else assert.throws(() => validateContributions([value]), /Duplicate|must match/, name);
  }
  assert.throws(() => validateContributions([{ ...entry, tools: entry.tools.map(() => entry.tools[0]) }]), /must match/);
});
