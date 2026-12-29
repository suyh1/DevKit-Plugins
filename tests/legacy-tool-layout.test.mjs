import assert from 'node:assert/strict';
import test from 'node:test';
import * as react from 'react';
import * as jsx from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildClient } from '../scripts/build-client.mjs';
import { Window } from 'happy-dom';

const empty = () => null;
const h = react.createElement;
const bindings = {
  'devkit:react': react,
  'devkit:react/jsx-runtime': jsx,
  'devkit:Motion': { MotionDetails: 'details', MotionButton: 'button' },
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

test('plan navigation keeps only the selected page, including the last hotspot after collapsing the root', async () => {
  const window = new Window();
  const globals = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true };
  const old = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(window.document.body);
  const query = selector => window.document.querySelector(selector);
  const buttons = () => window.document.querySelectorAll('.analysis-plan button[aria-pressed]');
  const click = async selector => react.act(async () => query(selector).click());
  try {
    const Report = (await client('sql-analysis'))['pg-plan'].Report;
    const text = ['路径,名称,表,时间','1,Append,,5000',
      ...Array.from({length:4999}, (_,i) => '1.'+(i+1)+',Scan,table-'+i+','+(i+1))].join('\n');
    await react.act(async () => root.render(h(Report, {text})));
    assert.equal(buttons().length,400);
    await click('.analysis-plan [aria-expanded]');
    assert.equal(buttons().length,1);
    await click('.sql-peaks button');
    assert.equal(buttons().length,200);
    assert.equal(query('.sql-plan-pages select').value,'12');
    assert.equal(window.document.activeElement,buttons()[199]);
    await click('.sql-plan-pages button');
    assert.equal(buttons().length,400);
    assert.equal(window.document.activeElement,buttons()[0]);
    await click('nav[aria-label=计划路径] button');
    assert.equal(query('.sql-plan-pages select').value,'0');
    assert.equal(window.document.activeElement,buttons()[0]);
  } finally {
    await react.act(async () => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) {
      if (old[key]) Object.defineProperty(globalThis, key, old[key]);
      else delete globalThis[key];
    }
  }
});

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
test('bounded previews keep large source and option lists out of the initial markup',async()=>{
  const format=(await client('code-format'))['code-format'];
  const code=render(format.Result,{source:'header\n'+'a'.repeat(190000)+'\nlast',text:'header\nnew\nlast'});
  assert.match(code,/展开整行/);
  assert.ok(code.length<6000);
  assert.deepEqual(format.receive({source:'sample',language:'tsx',options:{}}),{language:'typescript'});
  const proto=(await client('protobuf'))['proto-diff'];
  const messages='消息,字段号,旧,新,变化\n'+Array.from({length:250},(_,i)=>'m.'+i+',1,int32,string,变化').join('\n');
  const preview=render(proto.Report,{text:messages});
  assert.equal(preview.match(/<option /g)?.length,100);
  assert.match(preview,/下一批消息/);
  const source=JSON.stringify({type:'MultiPoint',coordinates:Array.from({length:1000},(_,i)=>[i%120,i%80])});
  const map=render((await client('geography'))['geojson-map'].Preview,{source});
  assert.equal(map.match(/<circle /g)?.length,250);
  assert.equal(map.match(/<option /g)?.length,250);
  assert.match(map,/1000 个要素/);
  const sentinel='hidden-source-marker';
  const svg=render((await client('svg-optimizer'))['svg-optimize'].Report,{source:sentinel,text:'<svg/>'});
  assert.doesNotMatch(svg,/hidden-source-marker/);
  const mermaid=(await client('mermaid'))['mermaid-diagram'];
  assert.doesNotMatch(render(mermaid.Report,{source:sentinel}),/hidden-source-marker/);
  const aborted=new AbortController();aborted.abort();
  await assert.rejects(mermaid.runClient({input:'flowchart TD',signal:aborted.signal}),/abort/i);
});

test('XML and XSD imports commit separately and preserve last-choice precedence',async t=>{
  const {Window}=await import('happy-dom');
  const window=new Window({url:'https://localhost/'});
  const env={window,document:window.document,HTMLElement:window.HTMLElement,IS_REACT_ACT_ENVIRONMENT:true};
  const old=Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis,env);
  t.after(()=>{
    window.close();
    for(const key of Object.keys(env)) {
      if(old[key])Object.defineProperty(globalThis,key,old[key]);else delete globalThis[key];
    }
  });
  const {createRoot}=await import('react-dom/client');
  const files=new Map();
  const bundle=await buildClient('xsd-check');
  const mod=await import('data:text/javascript;base64,'+Buffer.from(bundle).toString('base64'));
  const tool=mod.register({...bindings,
    'devkit:Motion':{MotionButton:'button'},
    'devkit:files':{readText:file=>new Promise(resolve=>files.set(file.name,resolve))},
  }).tools['xsd-check'];
  const node=window.document.createElement('main');window.document.body.append(node);
  const root=createRoot(node);
  function Scenario(){
    const [task,edit]=react.useState({id:'x',input:'old',options:{target:'old schema'},status:'idle'});
    return h(tool.Workbench,{task,onEdit:v=>edit(prev=>({...prev,...v})),onNotice:assert.fail});
  }
  const act=react.act;
  try{
    await act(async()=>root.render(h(Scenario)));
    const inputs=node.querySelectorAll('input[type=file]');
    const pick=async(side,name)=>act(async()=>{
      Object.defineProperty(inputs[side],'files',{configurable:true,value:[{name}]});
      inputs[side].dispatchEvent(new window.Event('change',{bubbles:true}));
    });
    await pick(0,'old.xml');
    await pick(0,'new.xml');
    await pick(1,'new.xsd');
    await act(async()=>files.get('new.xsd')({text:'new schema'}));
    assert.equal(node.querySelector('.run-button').disabled,true);
    await act(async()=>files.get('new.xml')({text:'new content'}));
    await act(async()=>files.get('old.xml')({text:'ignored'}));
    assert.equal(node.querySelector('.run-button').disabled,false);
    assert.deepEqual(Array.from(node.querySelectorAll('textarea'),x=>x.value),['new content','new schema']);
  }finally{await act(async()=>root.unmount())}
});

test('local tools keep the stop action outside the scroller with every file input disabled', async t => {
  const window = new Window();
  t.after(() => window.close());
  const body = window.document.body;
  for (const id of ['file-join', 'pdf-pages', 'graphql-check', 'xsd-check']) {
    const task = { id, status:'running', input:'', options:{} };
    body.innerHTML = render((await client(id))[id].Workbench, { task });
    const controls = body.querySelector('[role=group][aria-label="处理操作与状态"]');
    assert.equal(controls.querySelector('.run-button').textContent, '停止', id);
    assert.equal(controls.querySelector('.run-button').disabled, false, id);
    assert.equal(controls.querySelector('[role=status]').textContent, '正在本机处理', id);
    const inputs = controls.nextElementSibling.querySelectorAll('input[type=file]');
    assert.equal(inputs.length, 2, id);
    assert.ok(Array.from(inputs).every(input => input.disabled && input.hasAttribute('aria-label')), id);
  }
});

test('an error replaces the old result, and a large preview keeps only the current page and sticky headings', async t => {
  const window = new Window();
  t.after(() => window.close());
  const body = window.document.body;
  const { Workbench } = (await client('graphql-check'))['graphql-check'];
  const rows = Array.from({length:3000}, (_, i) =>
    ['操作', '操作验证', i + 1, 5, 'Cannot query field "field' + i + '" on type "Query".']);
  const task = { id:'a', input:'example', options:{}, status:'success',
    output: JSON.stringify({summary:'查询结果', columns:['文档','阶段','行','列','原因'], rows, lineColumn:2}) };
  body.innerHTML = render(Workbench, { task });
  assert.equal(body.querySelectorAll('tbody tr').length, 30);
  assert.match(body.querySelector('tbody tr').textContent, /field0.*Query.*第 1 行.*第 5 列/);
  assert.doesNotMatch(body.querySelector('tbody').textContent, /field30/);
  assert.equal(body.querySelectorAll('th[scope=col]').length, 2);
  assert.equal(body.querySelector('th').style.position, 'sticky');
  assert.match(body.textContent, /3000 条 · 第 1\/100 页/);
  assert.equal(body.querySelector('[role=group] [role=status]').textContent, '查询结果');
  body.innerHTML = render(Workbench, { task:{...task, status:'error', error:'请检查输入'} });
  assert.equal(body.querySelector('table'), null);
  assert.equal(body.querySelector('[role=alert]').textContent, '请检查输入');
  assert.equal(body.querySelector('[role=group] [role=status]').textContent, '处理失败');
});

test('XSD report labels, clipboard and saved JSON match the retained subset and focus the right document', async t => {
  const window = new Window({ url: 'https://localhost/' });
  const env = { window, document: window.document, HTMLElement: window.HTMLElement, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: window.requestAnimationFrame, cancelAnimationFrame: window.cancelAnimationFrame };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, env);
  t.after(() => {
    window.close();
    for (const key of Object.keys(env)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else delete globalThis[key];
    }
  });
  const files = [], clipboard = [];
  const { createRoot } = await import('react-dom/client');
  const bundle = await buildClient('xsd-check');
  const mod = await import('data:text/javascript;base64,' + Buffer.from(bundle).toString('base64'));
  const tool = mod.register({ ...bindings,
    'devkit:motion-primitives': { copyText: async data => clipboard.push(data) },
    'devkit:files': { saveText: async data => { files.push(data); return '已保存'; } },
  }).tools['xsd-check'];
  const node = window.document.body.appendChild(window.document.createElement('main'));
  const root = createRoot(node);
  const report = { rows: Array.from({ length: 80 }, (_, i) => ['XML', i + 1, 0, '', 'error']),
    retained: 80, total: 81, shortened: 1, truncated: true, summary: 'XML 未通过校验' };
  const draw = async result => {
    const task = { id: 'xml', input: '<a/>', options: { target: 'xsd' }, status: 'success',
      output: JSON.stringify({ ...result, export: JSON.stringify(result) }) };
    await react.act(async () => root.render(h(tool.Workbench, { task, onEdit: assert.fail, onNotice() {} })));
    await new Promise(resolve => window.requestAnimationFrame(resolve));
  };
  const click = label => react.act(async () => {
    const button = [...node.querySelectorAll('button')].find(element => element.textContent.includes(label));
    assert.ok(button, label);
    button.click();
  });
  try {
    await draw(report);
    assert.ok(window.document.activeElement === node.querySelectorAll('textarea')[0]);
    assert.doesNotMatch(node.textContent, /完整结果/);
    assert.match(node.textContent, /240 个字符位置/);
    await click('复制报告 · 80 / 81 项');
    await click('另存 JSON · 80 / 81 项');
    assert.deepEqual(clipboard, files);
    assert.deepEqual(JSON.parse(files[0]), report);
    await draw({ rows: [['XSD', 0, 0, '', 'failed']], summary: 'XSD 未通过' });
    assert.ok(window.document.activeElement === node.querySelectorAll('textarea')[1]);
    assert.match(node.textContent, /XML 未运行/);
    assert.equal(node.querySelector('.dk-at'), null);
  } finally { await react.act(async () => root.unmount()); }
});

test('PDF handoff is local, never runs on intake and preserves swaps, removal and manual fallback', async () => {
  const window = new Window();
  const globals = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true };
  const old = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(window.document.body);
  const { Workbench } = (await client('pdf-pages'))['pdf-pages'];
  const task = { id: 'files', options: {}, status: 'idle' };
  const file = new File(['pdf A'], '原件.pdf'), right = new File(['pdf B'], '修订.pdf');
  const drafts = [], edits = [];
  const initialDraft = {file, right};
  try {
    await react.act(async () => root.render(h(Workbench, {
      task, initialDraft, onEdit: value => edits.push(value), onDraft: value => drafts.push(value),
      onRun: () => assert.fail('Running requires an explicit request'),
    })));
    const button = label => [...window.document.querySelectorAll('button')].find(item => item.textContent.includes(label));
    assert.equal(edits[0].options.localKey, task.id);
    assert.equal(edits[0].fileName, file.name);
    assert.ok(!Object.values(edits[0].options).includes(file));
    assert.match(window.document.body.textContent, /原件.pdf.*修订.pdf/s);
    await react.act(async () => button('按 A、B 合并').click());
    assert.equal(edits.at(-1).options.pages, 'A:*,B:*');
    await react.act(async () => button('交换两份文件').click());
    assert.equal(drafts.at(-1).file, right);
    assert.equal(drafts.at(-1).right, file);
    assert.equal(edits.at(-1).options.pages, '');
    await react.act(async () => window.document.querySelector('button[aria-label^="移除PDF B"]').click());
    assert.equal(drafts.at(-1).right, undefined);
    const legacy = render(Workbench, { task });
    assert.match(legacy, /选择文件/);
    assert.doesNotMatch(legacy, /修订.pdf|原件.pdf/);
  } finally {
    await react.act(async () => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) {
      if (old[key]) Object.defineProperty(globalThis, key, old[key]);
      else delete globalThis[key];
    }
  }
});

test('trace parent navigation crosses pages and restores service, zoom and the initiating row', async () => {
  const window = new Window();
  const globals = { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true };
  const old = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, globals);
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(window.document.body);
  const { Workbench } = (await client('trace-view'))['trace-view'];
  const spans = Array.from({length: 52}, (_, i) => ({
    id: String(i), service: i === 51 ? 'web' : 'api', op: 'op' + i, parent: i === 51 ? '50' : '',
    issues: [], tags: [], duration: 1, self: 1, offset: i,
  }));
  const task = {
    id: 'trace', input: '{}', options: {}, status: 'success',
    output: JSON.stringify({ timelines: [{ trace: 'a', roots: 1, duration: 52, spans }] }),
  };
  const query = selector => window.document.querySelector(selector);
  const click = async label => react.act(async () =>
    [...window.document.querySelectorAll('button')].find(button => button.textContent.trim() === label).click());
  try {
    await react.act(async () => root.render(h(Workbench, {task})));
    const filter = query('select[aria-label=服务]');
    await react.act(async () => {
      filter.value = 'web';
      filter.dispatchEvent(new window.Event('change', {bubbles: true}));
      query('button[aria-label=放大]').click();
    });
    await react.act(async () => query('.jt-row').click());
    await click('定位父节点');
    assert.equal(filter.value, '');
    assert.match(query('.jt-info h2').textContent, /api.*op50/);
    await react.act(async () => query('button[aria-label=放大]').click());
    await click('返回上一跨度');
    assert.equal(filter.value, 'web');
    assert.equal(query('.jt-zoom output').textContent, '200%');
    assert.match(query('.jt-info h2').textContent, /web.*op51/);
    await click('收起跨度详情');
    assert.equal(window.document.activeElement, query('.jt-row'));
  } finally {
    await react.act(async () => root.unmount());
    window.close();
    for (const key of Object.keys(globals)) {
      if (old[key]) Object.defineProperty(globalThis, key, old[key]);
      else delete globalThis[key];
    }
  }
});
