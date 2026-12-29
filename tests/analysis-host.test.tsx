import { createPluginRegistry } from '@host/shared/workspace-plugins.mjs';
import catalog from '../dist/catalog-candidate.json';
import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { hasUnsavedTask, createTask, changeToolOption, defaultPreferences, editTask, importWorkspace, pairedAnalysisSample, workspaceSnapshot } from '@host/src/workbench';
import { activeCatalog } from '@host/src/active-catalog';
import { transform } from '@host/src/tools';
import { ConfirmationProvider } from '@host/src/Confirmation';
import ToolWorkspace from '@host/src/ToolWorkspace';
import { byAnalysis } from '@host/src/analysis/catalog';
import { largeReports } from '@host/src/analysis/large-reports';
import { runAnalysis } from '@host/src/analysis/run';

import { readFile } from 'node:fs/promises';
import JSZip from 'jszip';
import { toolBindings } from '@host/src/tool-bindings';
import { setToolClients, toolClient } from '@host/src/tool-clients';
import { syncDesktopEntries } from '@host/src/desktop-entries';

const installed = catalog.plugins.flatMap(p=>(p.desktop??[]).filter(e=>e.group==='tools').map(e=>({...e,provider:p.id,declared:true})));
const registered=createPluginRegistry(catalog.plugins);
syncDesktopEntries(installed,registered,catalog.plugins);
const clients=await Promise.all(catalog.plugins.filter(p=>['tool','renderer'].includes(p.kind)&&p.client).map(async p=>{
  const zip=await JSZip.loadAsync(await readFile(new URL('../dist/'+p.filename,import.meta.url)),{checkCRC32:true});
  const module=await import(/* @vite-ignore */ 'data:text/javascript;base64,'+await zip.file('client.js')!.async('base64'));
  return [p.id,module.register(toolBindings)] as const;
}));
setToolClients(clients,registered.tools);

it('exposes analysis tools only through their registered provider', () => {
  const providers = {
    'java-diagnostics': ['thread-dump', 'gc-pauses', 'jar-inspect', 'maven-path'],
    'frontend-performance': ['source-map', 'cpu-profile', 'bundle-size'],
    protobuf: ['proto-diff'],
    'sql-analysis': ['mybatis-sql', 'pg-plan', 'sql-dialect', 'ddl-impact'],
  };
  const core = activeCatalog(createPluginRegistry([]));
  for (const [plugin, tools] of Object.entries(providers)) {
    const registry = createPluginRegistry(catalog.plugins.filter(item => item.id === plugin));
    const enabled = activeCatalog(registry);
    for (const tool of tools) {
      const spec = byAnalysis.get(tool)!;
      expect(core.hasTool(tool), tool).toBe(false);
      expect(registry.tools[tool], tool).toBe(plugin);
      expect(enabled.hasTool(tool), tool).toBe(true);
      if (spec.ext !== 'file') expect(() => runAnalysis(tool, spec.sample, spec.options)).toThrow('官方插件');
    }
  }
  for (const id of providers['frontend-performance']) expect(largeReports.has(id)).toBe(true);
  for (const id of ['sql', 'json', 'zip-inventory', 'type-json', 'spring-config', 'har-waterfall']) expect(core.hasTool(id), id).toBe(true);
});

it('keeps local SQL formatting available without sample values leaking into related tasks', async () => {
  expect(await transform('sql', 'select id from users', { keywordCase: 'upper', indent: '2' })).toContain('SELECT');
  for (const id of ['source-map', 'bundle-size', 'proto-diff', 'ddl-impact'] as const) {
    const task = createTask(id, '2', 'my input');
    const sample = pairedAnalysisSample(task);
    expect(task.options.target).toBe('');
    expect(task.input).toBe('my input');
    const spec = byAnalysis.get(id)!;
    expect(spec.sampleTarget).toBeTruthy();
    expect(sample).toMatchObject({ input: spec.sample, options: { target: spec.sampleTarget } });
  }
  expect(pairedAnalysisSample(createTask('sql'))).toBeUndefined();
});

it('keeps separate Protobuf right-hand drafts and carries a successful payload into the inverse mode', () => {
  const task = createTask('proto-diff', '2', 'message Order {}');
  task.options.target = 'message NewOrder {}';
  const encode = editTask(task, changeToolOption(task, 'mode', 'encode'));
  expect(encode.options.target).toBe('');
  encode.options.target = '{"id":42}';
  encode.options.messageType = 'example.Order';
  expect(pairedAnalysisSample(encode)?.options).toMatchObject({ target: '{"name":"Ada","age":42}', messageType: '' });
  encode.status = 'success';
  encode.output = 'CCo=';
  const decode = editTask(encode, changeToolOption(encode, 'mode', 'decode'));
  expect(decode.options.target).toBe('CCo=');
  expect(pairedAnalysisSample(decode)?.options).toMatchObject({ target: 'CgNBZGEQKg==', messageType: '' });
  const restored = importWorkspace(workspaceSnapshot([decode], decode.id)).tasks[0];
  expect(restored.options.messageType).toBe('example.Order');
  expect(changeToolOption(restored, 'mode', 'diff').options?.target).toBe('message NewOrder {}');
  expect(changeToolOption(restored, 'mode', 'encode').options?.target).toBe('{"id":42}');
  const markup = renderToStaticMarkup(<ConfirmationProvider><ToolWorkspace task={restored} preferences={defaultPreferences} onEdit={() => {}}
    onRun={() => {}} onCancel={() => {}} onNotice={() => {}} onSend={() => {}} /></ConfirmationProvider>);
  expect(markup).toContain('解码消息');
  expect(markup).toContain('Protobuf Base64');
  expect(markup).not.toContain('交换两份文本');
});

  it('counts only restorable tasks and protects edited content until it is saved', () => {
    const json = createTask('json');
    const edited = editTask(json, { input: '{}' });
    expect(hasUnsavedTask(json)).toBe(false);
    expect(hasUnsavedTask(createTask('uuid'))).toBe(false);
    expect(hasUnsavedTask(edited)).toBe(true);
    expect(hasUnsavedTask({ ...edited, saved: true })).toBe(false);
    expect(hasUnsavedTask(editTask({ ...edited, saved: true }, { input: '[]' }))).toBe(true);
    expect(importWorkspace(workspaceSnapshot([edited, createTask('zip-inventory'), createTask('pixel-diff')], edited.id)).tasks.map(task => task.toolId)).toEqual(['json']);
  });

it.each([
  ['thread-dump','状态,数量,名称,锁,调用栈\nWAITING,1,pool-2,,read','pool-2'],
  ['gc-pauses','编号,开始,结束,用时\n1,01,02,7','7 ms'],
  ['pg-plan','路径,操作,表,时间,成本,估计,实际\n1,Scan,t,2,2,7,7','执行计划树'],
  ['cpu-profile','起点 ms,耗时,调用栈\n0,2,read → foo','调用栈火焰图'],
  ['svg-optimize','<svg/>','优化结果'],
])('renders the shipped report for %s',(id,text,expected)=>{
  const Report=toolClient(id)?.Report;
  expect(Report).toBeDefined();
  expect(renderToStaticMarkup(<Report text={text} source={text} options={{}}/>)).toContain(expected);
});

import {resultInputOptions} from '@host/src/tool-routing';
import {developerPresentation} from '@host/src/tool-presentation';
import {searchToolResults, searchTools} from '@host/src/discovery';
import {defaultOptions} from '@host/src/tools';
const run=(id:string,input:string,options={})=>transform(id,input,{...defaultOptions[id],...options});
  it('keeps source, formatting options and previous results without the formatter plugin', async () => {
    const options = { language: 'typescript', indent: '4', quotes: 'double' };
    const input = 'const x:string="a"';
    const task = { ...createTask('code-format', options.indent, input), options, output: 'const x: string = "a";\n', fileName: 'hello.ts' };
    const restored = importWorkspace(workspaceSnapshot([task], task.id)).tasks[0];
    expect(restored).toMatchObject({ toolId: 'code-format', input, options, fileName: task.fileName, output: task.output, status: 'stale' });
    expect(developerPresentation(restored.toolId, restored.options)).toMatchObject({ input: 'typescript', output: 'typescript', extension: 'tsx' });
    await expect(run('code-format', task.input, options)).rejects.toThrow('官方插件');
    expect(await run('json', '{"id":9007199254740993}')).toBe('{\n  "id": 9007199254740993\n}');
    expect(await run('text', 'hello world')).toBe('helloWorld');
  });
it('accepts source language hints for formatter destinations and handles misspellings',()=>{
    expect(resultInputOptions('code-format', { language: 'scss' }, 'code-format', 'css')).toEqual({ language: 'scss' });
    expect(resultInputOptions('html', { mode: 'decode' }, 'code-format', 'text')).toEqual({ language: 'html' });
    expect(resultInputOptions('json-code', { language: 'ts' }, 'code-format', 'typescript')).toEqual({ language: 'typescript' });
  expect(searchTools('prettier')[0].id).toBe('code-format');
  expect(searchToolResults('pretier', [], [], null)[0].item.id).toBe('code-format');
});

it('ships offline diagram rendering, guards unsafe source before loading the renderer',async()=>{
  const tool=toolClient('mermaid-diagram')!;
  expect(tool.Report).toBeDefined();
  expect(renderToStaticMarkup(<tool.Report text="<svg/>" source="A" options={{}}/>)).toContain('图表缩放');
  const before=globalThis.document;
  try {
    globalThis.document={} as Document;
    await expect(tool.runClient!({input:'<img src="file:///private">',options:{},assetUrl:()=>{throw Error('unexpected load')},signal:new AbortController().signal})).rejects.toThrow('不读取外部资源');
  } finally {globalThis.document=before;}
});
