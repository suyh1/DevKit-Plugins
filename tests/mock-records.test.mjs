import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';
import * as react from 'react';
import * as jsx from 'react/jsx-runtime';
import { buildClient } from '../scripts/build-client.mjs';

const h = react.createElement;
const client = await buildClient('mock-data');
const bundle = await import('data:text/javascript;base64,' + Buffer.from(client).toString('base64'));
const { Document } = bundle.register({
  'devkit:react': react, 'devkit:react/jsx-runtime': jsx,
  'devkit:TextControl': { TextInput: 'input' },
  'devkit:icons': { Copy: () => null, Download: () => null },
  'devkit:SegmentedControl': ({ options, onChange }) =>
    options.map(({ value, label }) => h('button', { key: value, value, onClick: () => onChange(value) }, label)),
  'devkit:practical': {},
}).tools['mock-data'];

test('preview links the same object, source and filtered table without changing batch exports', async () => {
  const window = new Window();
  const globalKeys = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true };
  const before = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globalKeys);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(window.document.body);
  const query = s => window.document.querySelector(s);
  const click = text => react.act(async () => {
    const button = [...window.document.querySelectorAll('button')].find(b => b.textContent === text || b.getAttribute('aria-label') === text);
    assert.ok(button, text);
    button.click();
  });
  const copied = [];
  const downloads = [];
  const positions = [];
  const records = Array.from({ length: 100 }, (_, i) =>
    ({ id: i + 1, name: 'r' + i, detail: [{ message: '"],<b>' }], active: true }));
  const output = JSON.stringify(records, null, 2);
  const desk = {
    Frame: ({ children }) => children, Pair: ({ children }) => children,
    Code: ({ side, value, highlight, highlightEnd, copyLabel, actions }) => side === 'output' &&
      h('section', { className:'output', 'data-start': highlight, 'data-end': highlightEnd },
        h('header', null, actions), h('pre', null, value), copyLabel && h('button', { onClick: () => copied.push(value) }, copyLabel)),
    ready: true, width: 1350,
    resultRouting: h('button', { 'aria-label': '发送到其他工具' }),
    task: { input: '{}', options: { format: 'json', count: '100' }, output },
    focusDocument: (side, offset) => positions.push([side, offset]),
    copy: text => copied.push(text), download: () => downloads.push(output),
  };
  try {
    await react.act(async () => root.render(h(Document, desk)));
    await click('表格');
    assert.equal(window.document.querySelectorAll('tbody tr').length, 25);
    await click('下一页');
    await click('第 29 条');
    const chosen = query('.mock-batch button[aria-pressed="true"]');
    const viewport = query('.mock-record-scroll');
    viewport.scrollTop = 64;
    await click('查看第 29 条 JSON');
    assert.equal(query('.output header button').textContent, '返回表格');
    await click('复制第 29 条 JSON');
    assert.deepEqual(JSON.parse(copied.pop()), records[28]);
    await click('下一条记录');
    await click('返回表格');
    assert.equal(window.document.activeElement, chosen);
    assert.equal(chosen.getAttribute('aria-pressed'), 'true');
    assert.equal(viewport.scrollTop, 64);
    assert.equal(query('.mock-batch select').value, '1');
    const field = query('.mock-batch input');
    await react.act(async () => {
      const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      set.call(field, 'r28');
      field.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    assert.equal(window.document.querySelectorAll('tbody tr').length, 1);
    await click('定位源码');
    assert.equal(query('.output header button').textContent, '返回表格');
    const { start, end } = query('.output').dataset;
    const part = output.split('\n').slice(+start - 1, +end).join('\n').trim().replace(/,$/, '');
    assert.deepEqual(JSON.parse(part), records[28]);
    assert.deepEqual(positions.at(-1), ['output', output.indexOf(part)]);
    await click('返回表格');
    assert.equal(window.document.activeElement.textContent, '第 29 条');
    assert.equal(query('.mock-batch input').value, 'r28');
    await click('清除筛选');
    assert.equal(window.document.activeElement, field);
    assert.equal(query('[aria-label="复制结果"]').textContent, '复制全部 100 条');
    assert.equal(query('[aria-label="导出结果文件"]').textContent, '导出 100 条 · JSON');
    assert.ok(query('[aria-label="发送到其他工具"]'));
    await click('复制结果');
    await click('导出结果文件');
    assert.deepEqual(copied, [output]);
    assert.deepEqual(downloads, [output]);
    await react.act(async () => root.render(h(Document, { ...desk, ready: false })));
    assert.equal(query('[aria-label="复制结果"], [aria-label="导出结果文件"], [aria-label="发送到其他工具"]'), null);
  } finally {
    await react.act(async () => root.unmount());
    for (const key of Object.keys(globalKeys)) {
      if (before[key]) Object.defineProperty(globalThis, key, before[key]);
      else delete globalThis[key];
    }
    await window.happyDOM.close();
  }
});
