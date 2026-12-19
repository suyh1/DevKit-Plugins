import assert from 'node:assert/strict';
import test from 'node:test';
import * as react from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildClient } from '../scripts/build-client.mjs';

const empty = () => null;
const h = react.createElement;
const bindings = {
  'devkit:react': react,
  'devkit:react/jsx-runtime': jsx,
  'devkit:Motion': { MotionDetails: 'details' },
  'devkit:motion-primitives': {}, 'devkit:platform-keys': {}, 'devkit:files': {},
  'devkit:SegmentedControl': empty, 'devkit:FloatingDetails': empty,
  'devkit:analysis/UpgradePanel': empty, 'devkit:TextControl': {},
  'devkit:branding': {appIcon:'example.svg'}, 'devkit:icons': new Proxy({}, { get: () => empty }),
  // The examples below use unquoted, single-line fields only.
  'devkit:practical': { parseCsv: value => value.split('\n').map(line => line.split(',')) },
};
const modules = new Map();
async function client(id) {
  if (!modules.has(id)) {
    const bundle = await buildClient(id);
    const module = await import('data:text/javascript;base64,' + Buffer.from(bundle).toString('base64'));
    modules.set(id, module.register(bindings).tools);
  }
  return modules.get(id);
}
const render = (Component, values = {}) => renderToStaticMarkup(h(Component, {
  source:'', options:{}, text:'', ...values,
}));

test('the OCR client keeps import and paste available on desktops without screen capture', async () => {
  const bundle = await buildClient('screenshot-ocr');
  const module = await import('data:text/javascript;base64,' + Buffer.from(bundle).toString('base64'));
  const { tools } = module.register({
    ...bindings,
    'devkit:platform-keys': { isApplePlatform: () => true, modShortcut: key => '⌘ ' + key },
  });
  assert.equal(tools['screenshot-ocr'].timeoutMs, 90000);
  const html = render(tools['screenshot-ocr'].Workbench, { task: { id: 'sample', options: {} } });
  assert.doesNotMatch(html, /aria-label="截图识别"/);
  assert.match(html, /⌃ ⇧ ⌘ 4 框选/);
  assert.match(html, /⌘ V/);
  assert.match(html, /选择图片/);
});

test('packaged worksheet, SQLite, Parquet and font controls retain file scope and long choices', async () => {
  const choices = Array.from({ length: 128 }, (_, i) => '来源' + 'x'.repeat(70) + i);
  const controls = { text: key => key, choices, columnNames: choices, options:{ sheet:choices.at(-1), offset:'1000', limit:'50', query:'x' } };
  const excel = render((await client('excel'))['excel-inspect'].file.ResultFields, controls);
  assert.match(excel, /工作表标签/);
  assert.equal((excel.match(/aria-pressed="true"/g) ?? []).length, 1);
  assert.ok(excel.includes(choices.at(-1)));
  assert.match(render((await client('parquet'))['parquet-view'].file.Fields, controls), /128 \/ 128 列/);
  assert.match(render((await client('sqlite-viewer'))['sqlite-inspect'].file.ResultFields, controls), /第 1001 行/);
  assert.match(render((await client('font-inspector'))['font-inspect'].file.Fields, controls), /previewText/);
});

test('nested changes remain legible and untrusted source is rendered as text', async () => {
  const format = (await client('code-format'))['code-format'];
  const diff = render(format.Result, {source:'head\n<script>evil()<\/script>\nend',text:'head\na\nb\nend'});
  assert.match(diff,/第 2 行/);
  assert.doesNotMatch(diff,/<script>|>end<\/pre>/);
  assert.match(diff,/（无此行）/);
  assert.match(render((await client('mock-data'))['mock-data'].Result,{text:'[{"id":1,"nested":[2]}]',options:{format:'json'}}),/表格预览/);
  const proto = (await client('protobuf'))['proto-diff'];
  const text = '消息,字段号,旧,新,变化\na.User,1,int32,string,类型变化\na.User,2,id,,删除';
  assert.match(render(proto.Report,{text}),/a.User · 2 项/);
  assert.equal(render(proto.Report,{text,options:{mode:'decode'}}),'');
});

test('performance, JVM and SQL reports keep selection summaries and bound large lists', async () => {
  const perf = await client('frontend-performance');
  assert.match(render(perf['source-map'].Report,{ text:'frame,state,path,line,col,symbol,context'+'\nframe,hit,x.ts,1,2,x,source'.repeat(501) }), /再显示 50 帧/);
  assert.match(render(perf['cpu-profile'].Report,{text:'起点 ms,时长,路径\n0,4,main → child'}),/逐层查看调用栈/);
  assert.match(render(perf['bundle-size'].Report,{text:'归属,原,新,增减\napp.js,2,6,4'}), /\+4 字节/);
  const java = await client('java-diagnostics');
  const thread = render(java['thread-dump'].Report,{text:'状态,数量,名称,等待,栈\nBLOCKED,1,job,lock → worker,start\nRUNNABLE,1,worker,,work'});
  assert.match(thread,/查看持锁线程组 · worker/);
  assert.match(render(java['gc-pauses'].Report,{text:'行,时刻,类型,停顿\n3,20s,GC,90\n4,22s,GC,120'}),/最长停顿 · 120 ms/);
  assert.match(render(java['maven-path'].Report,{text:'组件,深度,路径,说明\nmodule,2,root → module,直接'}), /1 条路径/);
  const sql = await client('sql-analysis');
  assert.match(render(sql['mybatis-sql'].Report,{source:'Preparing: SELECT ?\nParameters: 4(Integer)',text:'SELECT 4'}),/4\(Integer\)/);
  assert.match(render(sql['pg-plan'].Report,{text:'路径,名称,表,时间,成本,估计,实际,倍率\n1,Join,,44,0,5,6,1.2\n1.1,Scan,users,20,0,2,2,1'}),/行数倍率 1.2/);
  assert.match(render(sql['ddl-impact'].Report,{options:{outputMode:'rollback'}}),/复制回滚草案/);
  assert.match(render(sql['sql-dialect'].Report,{text:'-- [检查] 核对约束\nSELECT 1'}),/需要人工核对/);
});

test('visual clients expose zoom, image comparison and alternate views', async () => {
  const images = await client('image-tools');
  assert.ok(images['image-compress'].file.compare);
  assert.equal(images['image-compress'].file.second, undefined);
  assert.equal(images['pixel-diff'].file.second,'对照图');
  assert.match(render(images['favicon-kit'].file.Header),/16 × 16/);
  assert.match(render((await client('svg-optimizer'))['svg-optimize'].Report,{source:'<svg/>',text:'<svg />'}),/增加 1 字节/);
  assert.match(render((await client('mermaid'))['mermaid-diagram'].Report),/导出 SVG/);
  const geo = await client('geography');
  assert.ok(geo['geo-coordinates'].Workbench);
  assert.match(render(geo['coord-convert'].Report,{text:'序号,来源,纬度,目标,纬度,偏移\n1,116,39,117,40,42'}),/偏移 · 42 米/);
  assert.match(render(geo['geojson-map'].Preview,{source:'{"type":"Point","coordinates":[116,39]}'}),/地图展示方式/);
});
