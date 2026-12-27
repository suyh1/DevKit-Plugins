import assert from 'node:assert/strict';
import test from 'node:test';
import * as react from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import Papa from 'papaparse';
import { buildClient } from '../scripts/build-client.mjs';

const h = react.createElement;
const empty = () => null;
const bindings = {
  'devkit:react': react,
  'devkit:react/jsx-runtime': jsx,
  'devkit:icons': new Proxy({}, { get: () => empty }),
  'devkit:SegmentedControl': empty,
  'devkit:Motion': { MotionButton: 'button', MotionDetails: 'details' },
  'devkit:motion-primitives': {},
  'devkit:TextControl': { TextInput: 'input' },
  'devkit:FloatingDetails': ({ children }) => h('details', null, children),
  'devkit:files': { captureRegion: async () => null },
  'devkit:platform-keys': { modShortcut: key => key, isApplePlatform: () => false },
  'devkit:practical': { parseCsv: (s) => Papa.parse(s, { delimiter: ',' }).data },
};
const packages = new Map();
async function entry(id, route) {
  if (!packages.has(id)) {
    const script = await buildClient(id);
    const module = await import('data:text/javascript;base64,' + Buffer.from(script).toString('base64'));
    packages.set(id, module.register(bindings).tools);
  }
  const client = packages.get(id)[route];
  assert.ok(client, route);
  return client;
}
const fileDesk = {
  choices: [],
  columnNames: [],
  options: {},
  text: empty,
  select: empty,
  option: empty,
  pick: empty,
  run: empty,
  cancel: empty,
  copy: empty,
  download: empty,
  busy: false,
  error: '',
  saveMessage: '',
};
const run = h('button', { 'data-execute': 'yes' }, '执行');
const documentDesk = {
  task: { id: 'test', input: '', output: '', options: {}, status: 'idle' },
  ready: false,
  busy: false,
  width: 1420,
  narrow: false,
  copy: empty,
  edit: empty,
  option: empty,
  focusDocument: empty,
  download: empty,
  onNotice: empty,
  options: null,
  Frame: ({ children, settings, commands, inlineRun, footer, inlineSample }) =>
    h(
      'main',
      null,
      !inlineSample && h('button', null, '填入示例'),
      commands,
      settings,
      !inlineRun && run,
      children,
      footer,
    ),
  Pair: ({ children }) => h('div', null, children),
  Code: ({ title, side, actions, footer, hidden }) =>
    h('section', { 'data-side': side, hidden }, title, actions, footer),
};
const render = (Component, props) => renderToStaticMarkup(h(Component, props));

test('the bundled file views retain the previous controls and use native file choices without pre-populating data', async () => {
  for (const [id, route, count, legacy] of [
    ['excel', 'excel-inspect', 1, 'ResultFields'],
    ['excel', 'excel-compare', 2, 'Fields'],
    ['parquet', 'parquet-view', 1, 'Fields'],
    ['sqlite-viewer', 'sqlite-inspect', 1, 'ResultFields'],
    ['frontend-performance', 'lighthouse-compare', 2, 'Fields'],
    ['java-diagnostics', 'jar-inspect', 1],
    ['font-inspector', 'font-inspect', 1, 'Preview'],
  ]) {
    const { file } = await entry(id, route);
    if (legacy) assert.equal(typeof file[legacy], 'function', route);
    const markup = render(file.Workbench, fileDesk);
    assert.equal((markup.match(/type="file"/g) ?? []).length, count, route);
    assert.match(markup, /class="run-button" disabled/, route);
    assert.doesNotMatch(markup, /<tbody>|<dialog|<img\b/, route);
    const working = render(file.Workbench, {
      ...fileDesk,
      busy: true,
      file: new File(['test'], 'first.file'),
      right: count === 2 ? new File(['test'], 'second.file') : undefined,
    });
    assert.equal((working.match(/取消处理/g) ?? []).length, 1, route);
    assert.equal((working.match(/type="file"[^>]*disabled/g) ?? []).length, count, route);
  }
});

test('document views preserve old report entry points and render exactly one initial run action', async () => {
  for (const [id, routes] of Object.entries({
    'code-format': ['code-format'],
    'frontend-performance': ['source-map', 'cpu-profile', 'bundle-size'],
    'java-diagnostics': ['thread-dump', 'gc-pauses', 'maven-path'],
    protobuf: ['proto-diff'],
    'sql-analysis': ['mybatis-sql', 'sql-dialect', 'ddl-impact', 'pg-plan', 'mysql-plan'],
    mermaid: ['mermaid-diagram'],
    'svg-optimizer': ['svg-optimize'],
  })) {
    for (const route of routes) {
      const client = await entry(id, route);
      assert.equal(typeof (client.Report ?? client.Result), 'function', route);
      const markup = render(client.Document, { ...documentDesk, run, onSample: empty, status: null });
      assert.ok(markup.includes('data-side="input"'), route);
      assert.equal((markup.match(/data-execute=/g) ?? []).length, 1, route);
    }
  }
});

test('bundle comparisons release the second grid column while either source is maximized', async () => {
  const { Document } = await entry('frontend-performance', 'bundle-size');
  const sources = maximized => render(Document, { ...documentDesk, maximized });
  assert.match(sources(), /class="tr-columns"><section data-side="input"/);
  for (const side of ['input', 'target']) {
    const html = sources(side);
    assert.match(html, /class="tr-stack"><section data-side="input"/);
    assert.match(html, new RegExp('data-side="' + side + '">'));
  }
});

test('embedded graph actions honor optional host callbacks, do not duplicate exports and keep XML inert', async () => {
  const graph = await entry('mermaid', 'mermaid-diagram');
  const task = {
    ...documentDesk.task,
    status: 'success',
    input: 'flowchart LR\n A-->B',
    output:
      '<svg class="flowchart"><g class="node"/><g class="node"/><path class="flowchart-link"/><script>bad()</script></svg>',
  };
  for (const options of [{}, { run, onSample: empty, status: h('span', null, '已绘制') }]) {
    const html = render(graph.Document, { ...documentDesk, task, ready: true, ...options });
    assert.equal((html.match(/填入示例/g) ?? []).length, 1);
    assert.equal((html.match(/data-execute=/g) ?? []).length, 1);
    assert.equal((html.match(/导出 SVG/g) ?? []).length, 1);
    assert.match(html, /2 个节点 · 1 条连线/);
    assert.doesNotMatch(html, /bad\(\)|<script|<svg\b|生成的 SVG/);
  }
  const svg = await entry('svg-optimizer', 'svg-optimize');
  const optimized = render(svg.Document, {
    ...documentDesk,
    openInput: empty,
    run,
    ready: true,
    task: { ...task, input: '<svg><circle fill="#ff0000"/></svg>', output: '<svg><circle fill="red"/></svg>' },
  });
  assert.match(optimized, /导入 SVG/);
  assert.match(optimized, /减少 4 B/);
  assert.match(optimized, /fill=&quot;red&quot;/);
  assert.equal((optimized.match(/另存优化 SVG/g) ?? []).length, 1);
  assert.doesNotMatch(optimized, /<svg\b|<circle\b/);
});

test('the font view works with a legacy report containing no optional metadata', async () => {
  const viewer = (await entry('font-inspector', 'font-inspect')).file.Workbench;
  const file = new File(['example'], 'example.ttf');
  const report = { summary: 'sample', rows: '分类,字段,值\n元数据,字体家族 (Family),Sample Sans' };
  const html = render(viewer, { ...fileDesk, file, report });
  assert.match(html, /Sample Sans/);
  assert.match(html, /覆盖未核实/);
  assert.match(html, /导出字体信息/);
});

test('CPU timelines share an axis across a 180-sample page and keep a path for a zero-duration page', async () => {
  const { Document } = await entry('frontend-performance', 'cpu-profile');
  const renderPage = (delta, count = 360) =>
    render(Document, {
      ...documentDesk,
      ready: true,
      task: {
        ...documentDesk.task,
        options: { mode: 'timeline' },
        status: 'success',
        input: JSON.stringify({
          nodes: [
            { id: 1, callFrame: { functionName: 'main' }, children: [2] },
            { id: 2, callFrame: { functionName: 'layout' } },
          ],
          samples: Array(count).fill(2),
          timeDeltas: Array(count).fill(delta),
        }),
      },
    });
  const html = renderPage(1000);
  assert.match(html, /1–180 次/);
  assert.match(html, /main → layout/);
  const ticks = html.match(/class="cpu-ticks">(.+?)<\/div>/)[1];
  assert.deepEqual(
    [...ticks.matchAll(/>(\d+) ms</g)].map((m) => Number(m[1])),
    [0, 30, 60, 90, 120, 150, 180],
  );
  assert.match(html, /本次自身耗时 <strong>1 ms/);
  assert.doesNotMatch(html, /cpu-rank/);
  const single = renderPage(1000, 1);
  assert.doesNotMatch(single, /采样游标|上一段|下一段/);
  assert.match(single, /cpu-rank/);
  const zero = renderPage(0);
  assert.match(zero, /时长为零/);
  assert.match(zero, /main → layout/);
  assert.doesNotMatch(zero, /NaN|Infinity/);
});

async function checkFocus(renderPanel) {
  const { Window } = await import('happy-dom');
  const window = new Window();
  const { document, HTMLElement } = window;
  const frames = [];
  const globals = { window, document, HTMLElement, ResizeObserver: window.ResizeObserver, getComputedStyle: window.getComputedStyle, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: fn => frames.push(fn) };
  const old = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  try {
    const button = label => [...document.querySelectorAll('button')].find(b => b.textContent === label);
    const other = document.body.appendChild(document.createElement('button'));
    for (const moved of [false, true]) {
      const target = await renderPanel(root, button, moved);
      if (moved) other.focus();
      else document.activeElement.blur();
      for (const frame of frames.splice(0)) frame();
      assert.equal(document.activeElement === (moved ? other : target), true, moved ? 'new focus' : 'opener');
    }
  } finally {
    await react.act(async () => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) {
      if (old[key]) Object.defineProperty(globalThis, key, old[key]);
      else delete globalThis[key];
    }
  }
}
test('file details restore missing focus without replacing a new focus target', () =>
  checkFocus(async (root, button) => {
    const { file } = await entry('sqlite-viewer', 'sqlite-inspect');
    const data = { ...fileDesk, file: new File(['test'], 'example.db'), choices: ['tickets'],
      report: { summary: 'SQLite', rows: 'type,name', details: { truncated: false } } };
    await react.act(async () => root.render(h(file.Workbench, data)));
    const opener = button('数据库信息');
    opener.focus();
    await react.act(async () => opener.click());
    const close = document.querySelector('dialog[open] button');
    close.focus();
    await react.act(async () => close.click());
    assert.equal(document.querySelector('dialog[open]'), null);
    return opener;
  }));

test('a review returns from source unless the user already moved focus', () =>
  checkFocus(async (root, button) => {
    const { Workbench } = await entry('ipv6-range', 'ipv6-range');
    const task = { input: '::1', options: {}, status: 'success', output: JSON.stringify({ rows: [] }) };
    await react.act(async () => root.render(h(Workbench, { task })));
    const opener = button('编辑原文');
    opener.focus();
    await react.act(async () => opener.click());
    const back = button('返回当前结果');
    back.focus();
    await react.act(async () => back.click());
    return opener;
  }));

test('collapsing a mock template respects a later focus change', () =>
  checkFocus(async (root, button, moved) => {
    const { Document } = await entry('mock-data', 'mock-data');
    const task = { input: '{}', options: { format: 'json', count: '1' }, output: '[{}]' };
    await react.act(async () => root.render(h(Document, { ...documentDesk, key: String(moved), task, ready: true,
      width: 1350, Code: ({ actions }) => actions })));
    const back = button('收起模板与规则');
    back.focus();
    await react.act(async () => back.click());
    return button('编辑模板');
  }));

test('Quartz renders an earlier successful result without guessing an unrecorded start', async () => {
  const { Workbench } = await entry('quartz-preview', 'quartz-preview');
  const row = ['2026-01-09 09:30:00', '+08:00', 1767922200000, '星期 FRI#2'];
  const task = { id: 'previous', input: '0 30 9 ? * FRI#2', options: {}, status: 'success' };
  const result = { summary: 'Asia/Shanghai · 1 次触发', rows: [row], message: '搜索至 2034-01-01。' };
  const renderResult = data => render(Workbench, { task: { ...task, output: JSON.stringify(data) } });
  const old = renderResult(result);
  assert.match(old, /旧版结果未记录/);
  assert.match(old, /Asia\/Shanghai/);
  assert.match(old, /1767922200000/);
  assert.doesNotMatch(old, /当日偏移变化/);
  const current = renderResult({ ...result, basis: { zone: 'Asia/Shanghai', start: '2026-01-01', changes: [] } });
  assert.match(current, /2026-01-01/);
  assert.doesNotMatch(current, /旧版结果未记录/);
  assert.match(renderResult({ ...result, rows: [] }), /没有触发日期/);
});

test('legacy file reports retain a bounded text preview and one unmodified export action', async () => {
  for (const [plugin, route] of [
    ['excel', 'excel-inspect'], ['excel', 'excel-compare'], ['parquet', 'parquet-view'],
    ['sqlite-viewer', 'sqlite-inspect'], ['java-diagnostics', 'jar-inspect'],
    ['frontend-performance', 'lighthouse-compare'],
  ]) {
    const { file } = await entry(plugin, route);
    const report = { summary: '旧记录', rows: '字段,值\nA,<b>' + 'x'.repeat(5100) + 'END' };
    const html = render(file.Workbench, { ...fileDesk, file: new File(['x'], 'input'), report });
    assert.match(html, /旧记录/);
    assert.match(html, /&lt;b&gt;/);
    assert.match(html, /仅预览前 5000 字符/);
    assert.doesNotMatch(html, /END|可比较/);
    assert.equal(html.split('下载结果').length - 1, 1, route);
    assert.ok(report.rows.endsWith('END'));
  }
});

test('collapsing SVG source leaves a newer focus target alone', () =>
  checkFocus(async (root, button, moved) => {
    const { Document } = await entry('svg-optimizer', 'svg-optimize');
    const task = { ...documentDesk.task, input: '<svg><circle fill="#ff0000"/></svg>', output: '<svg><circle fill="red"/></svg>' };
    await react.act(async () => root.render(h(Document, { ...documentDesk, key: String(moved), task, ready: true,
      Code: ({ actions }) => actions })));
    const opener = document.querySelector('[aria-label="核对原图源码"]');
    await react.act(async () => opener.click());
    const back = button('收起原文');
    back.focus();
    await react.act(async () => back.click());
    return opener;
  }));

test('cancelled OCR capture restores the trigger unless focus was moved', () =>
  checkFocus(async (root, button, moved) => {
    const { Workbench } = await entry('screenshot-ocr', 'screenshot-ocr');
    await react.act(async () => root.render(h(Workbench, { key: String(moved), task: documentDesk.task })));
    const trigger = button('截图识别');
    trigger.focus();
    await react.act(async () => trigger.click());
    return trigger;
  }));
