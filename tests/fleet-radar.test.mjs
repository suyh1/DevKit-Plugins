import assert from 'node:assert/strict';
import test from 'node:test';
import { act, createElement as h } from 'react';
import { mountWorkspace } from './workspace-render.mjs';

async function setup(t) {
  const profile = { id: 'a', updatedAt: 'v1', name: '第一套', hostIds: ['local'], envKeys: [], watchDir: '' };
  const scan = {
    profileId: 'a', profileName: profile.name, id: 'scan-a', scannedAt: '2026-01-01T12:00:00Z',
    hosts: [{ id: 'local', name: 'A', address: 'localhost', reachable: true, error: '' }],
    matrix: { referenceId: 'local', driftCount: 1, rows: [
      { key: 'diskRoot', label: '使用率', category: '系统', status: 'warn', values: {local: '85%'}, reasons: {local: '达到 85%'} },
    ] },
  };
  const broken = structuredClone(scan);
  broken.id = 'broken';
  broken.matrix.rows[0].values.local = { version: 'invalid' };
  const state = {
    profiles: [profile, { ...profile, id: 'b', name: '第二套' }],
    scans: [broken, 'not a scan', 42, scan, { ...scan, id: 'scan-b' }],
    requests: [], saves: [],
  };
  const { container, window, render } = await mountWorkspace(t, 'fleet-radar', {
    draftSession: {
      read: () => state.draft?.data,
      publish(_, draft) {
        state.draft = draft;
        return () => {};
      },
    },
  }, {
    'devkit:v1/forms': { Modal: ({ children, footer }) => h('section', {}, children, footer) },
    'devkit:v1/csv': { csv: rows => rows.map(row => row.join(',')).join('\n') },
    'devkit:v1/files': { saveText: async (...args) => { state.saves.push(args); return '已保存'; } },
    'devkit:v1/useDirectoryDetail': { useDirectoryDetail: () => ({split:{'data-detail-open':true},open(){},reset(){},returnToList(){}}) },
    'devkit:v1/operations': { async opsRequest(module, action, payload) {
      assert.equal(module, 'fleet-radar');
      state.requests.push([action, payload]);
      if (action === 'get') return structuredClone({ profiles: state.profiles, scans: state.scans, availableHosts: [] });
      if (action === 'export-report') {
        if (!state.scans.some(s => s.id === payload.id)) throw Error('历史记录已失效');
        return { id: scan.id, scan, filename: 'selected.csv' };
      }
      throw Error('方案已失效');
    } },
  });
  const button = text => [...container.querySelectorAll('button')].find(b => b.textContent.includes(text));
  const click = text => act(async () => button(text).click());
  const fill = text => act(async () => {
    const textarea = container.querySelector('textarea');
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(textarea, text);
    textarea.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  return { container, render, state, click, button, fill };
}

test('the rendered workspace skips malformed history, shows host evidence and cannot export a stale CSV', async t => {
  const { container, state, button, click } = await setup(t);
  assert.match(container.textContent, /已跳过 3 条/);
  assert.match(container.querySelector('table').textContent, /告警85%达到 85%/);
  await click('导出完整矩阵 CSV');
  assert.match(state.saves[0][0], /告警,85%（达到 85%）/);
  assert.equal(state.saves[0][1], 'selected.csv');
  state.scans = state.scans.filter(s => s.id === 'scan-b');
  await click('导出完整矩阵 CSV');
  assert.equal(state.saves.length, 1);
  assert.match(container.textContent, /历史记录已失效/);
  await click('刷新');
  assert.equal(button('导出完整矩阵 CSV').disabled, true);
  assert.equal(button('导出验收报告 MD').disabled, true);
  assert.match(container.textContent, /原扫描已过期/);
});

test('offline comparison keeps its pinned profile and draft through a remount and rejects invalid values locally', async t => {
  const { container, state, render, button, click, fill } = await setup(t);
  await click('导入离线基线对比');
  const invalid = '{"metrics":{"node":{"version":"v24"}}}';
  await fill(invalid);
  await click('开始离线对比');
  assert.match(container.textContent, /metrics.node/);
  assert.equal(state.requests.length, 1);
  state.profiles.shift();
  await render({ key: 'replacement' });
  assert.equal(container.querySelector('textarea').value, invalid);
  await fill('{"metrics":{"node":"v24"},"files":{},"envHashes":{}}');
  await click('开始离线对比');
  assert.deepEqual(state.requests.at(-1), ['scan', {
    id: 'a', updatedAt: 'v1', externalBaseline: { metrics: { node: 'v24' }, files: {}, envHashes: {} },
  }]);
  assert.match(container.textContent, /方案已失效/);
  await render({ canScan: false });
  assert.equal(state.draft, null);
  assert.equal(button('导出本机基线'), undefined);
  await render({ canScan: true });
  assert.equal(container.querySelector('textarea'), null);
});

test('refresh does not move a changed selection to the first profile', async t => {
  const { state, button, click } = await setup(t);
  state.profiles[0].updatedAt = 'v2';
  await click('刷新');
  assert.equal(button('一键采集对比'), undefined);
  assert.equal(button('导出本机基线').disabled, true);
  await click('第二套');
  await click('一键采集对比');
  assert.deepEqual(state.requests.at(-1), ['scan', {id: 'b', updatedAt: 'v1'}]);
});

test('history loads just the selected matrix, rejects late replies and only mounts one page and layout', async t => {
  const scans = ['one','two','three'].map(id => ({
    id,profileId:'profile',profileName:id,scannedAt:'2026-01-01T12:00:00Z',summary:true,matrix:{driftCount:1},
  }));
  const detail = id => ({
    ...scans.find(s => s.id===id),
    hosts:[{id:'local',name:'主机',address:'localhost',error:'',reachable:true}],
    matrix:{referenceId:'local',driftCount:1,rows:Array.from({length:129},(_,i)=>({
      key:String(i),label:id+'-'+i,category:'系统',status:i===128?'warn':'match',values:{local:'data'},
    }))},
  });
  const slow = Promise.withResolvers();
  const reads = [];
  const {container,window,render} = await mountWorkspace(t, 'fleet-radar', {active:false}, {
    'devkit:v1/useDirectoryDetail': { useDirectoryDetail: () => ({split:{'data-detail-open':true},open(){},reset(){},returnToList(){}}) },
    'devkit:v1/operations': { async opsRequest(module, action, payload) {
      assert.equal(action,'get');
      if (payload.view==='summary') return {summary:true,profiles:[],scans,availableHosts:[]};
      reads.push(payload.id);
      if (payload.id==='two') await slow.promise;
      return {scan:detail(payload.id)};
    } },
  });
  let resize;
  const OriginalObserver = globalThis.ResizeObserver;
  globalThis.ResizeObserver = class {
    constructor(cb) { resize=width=>cb([{contentRect:{width}}]); }
    observe() {}
    disconnect() {}
  };
  try { await render({active:true}); }
  finally { globalThis.ResizeObserver = OriginalObserver; }
  const select = id => act(async()=>{
    const chooser=container.querySelector('select');
    chooser.value=id;
    chooser.dispatchEvent(new window.Event('change',{bubbles:true}));
  });
  assert.deepEqual(reads,['one']);
  assert.equal(container.querySelectorAll('tbody tr').length,1);
  assert.match(container.querySelector('tbody').textContent,/one-128/);
  await act(async()=>container.querySelector('input[type=checkbox]').click());
  assert.equal(container.querySelectorAll('tbody tr').length,64);
  assert.equal(container.querySelector('.radar-dimensions'),null);
  await select('two');
  assert.equal(container.querySelector('table'),null);
  await select('three');
  await act(async()=>slow.resolve());
  assert.deepEqual(reads,['one','two','three']);
  assert.match(container.querySelector('tbody').textContent,/three-128/);
  await act(async()=>container.querySelector('input[type=checkbox]').click());
  assert.match(container.querySelector('tbody').textContent,/three-0/);
  await act(async()=>resize(390));
  assert.equal(container.querySelector('table'),null);
  assert.equal(container.querySelectorAll('.radar-dimensions details').length,64);
  const next = [...container.querySelectorAll('button')].find(b=>b.textContent==='下一页');
  await act(async()=>next.click());
  await act(async()=>next.click());
  assert.equal(container.querySelectorAll('.radar-dimensions details').length,1);
  assert.match(container.querySelector('.radar-dimensions').textContent,/three-128/);
  await act(async()=>resize(1360));
  assert.equal(container.querySelectorAll('tbody tr').length,1);
  await act(async()=>container.querySelector('input[type=checkbox]').click());
  assert.match(container.querySelector('tbody').textContent,/three-128/);
  assert.equal(container.querySelector('.radar-dimensions'),null);
});
