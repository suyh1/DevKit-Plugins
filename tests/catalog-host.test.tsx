import './search-provider';
import {it,expect,describe} from 'vitest';
import {categories} from '@host/src/catalog';
import {searchTools,searchWorkspaceModules} from '@host/src/discovery';
import fixture from '../dist/catalog-candidate.json';
import { tools,transform, defaultOptions, updateToolProviders } from '@host/src/tools';
import { createTask, workspaceSnapshot, importWorkspace } from '@host/src/workbench';
it('keeps the mock input, rules and previous CSV when its plugin is missing', async () => {
  const options = { ...defaultOptions['mock-data'], count: '2', rules: '{"id":"sequence"}', format: 'csv' };
  const input = '{"id":1}', output = 'id\r\n1\r\n2';
  const task = { ...createTask('mock-data', '2', input), options, output };
  expect(importWorkspace(workspaceSnapshot([task], task.id)).tasks[0]).toMatchObject({ input, options, output, status:'stale' });
  updateToolProviders(fixture.plugins);
  try { await expect(transform('mock-data', input, options)).rejects.toThrow('Mock 数据与接口'); }
  finally { updateToolProviders([]); }
  await expect(transform('mock-data', input, options)).rejects.toThrow('对应的官方插件');
});

describe("catalog with installed tools",()=>{
  it('assigns every existing tool to exactly one task category', () => {
    const ids = categories.flatMap(category => category.ids);
    expect(new Set(ids).size).toBe(133);
    expect(ids.sort()).toEqual(tools.map(tool => tool.id).sort());
    for (const tool of tools) expect(categories.find(category => category.ids.includes(tool.id))?.name).toBe(tool.category);
  });
  it('shares alias, multi-term and fuzzy search with stable preference ranking', () => {
    expect(searchTools('令牌')[0].id).toBe('jwt');
    expect(searchTools('pojo')[0].id).toBe('json-code');
    expect(searchTools('json 表格').map(tool => tool.id)).toContain('json-csv');
    expect(searchTools('bs64')[0].id).toBe('base64');
    expect(searchTools('unlikely-nonexistent-tool')).toHaveLength(0);
    expect(searchTools('', ['hash'], ['json'])[0].id).toBe('hash');
  });
  it.each(['压缩', '对比'])('keeps the archive comparison visible when searching %s', query => {
    expect(searchTools(query).slice(0, 3).map(tool => tool.id)).toContain('zip-inventory');
  });
  it.each([
    ['压缩包', 'zip-inventory'],
    ['对比两个压缩包的内容', 'zip-inventory'],
    ['我想看看两个ＺＩＰ里面哪些文件不一样', 'zip-inventory'],
    ['压缩包里的文件改了什么', 'zip-inventory'],
    ['查看 ZIP 清单', 'zip-inventory'],
    ['ZIP 清单与比较', 'zip-inventory'],
    ['compare contents of two zip files', 'zip-inventory'],
    ['截图找不同', 'pixel-diff'],
    ['把图片压小一点', 'image-compress'],
    ['截图里的二维码怎么识别', 'qr-code'],
    ['对比两份 JSON 文件', 'diff'],
    ['怎么把 JSON 变成表格', 'json-csv'],
    ['怎么把表格变成JSON', 'csv-json'],
    ['两个目录有什么不同', 'hash'],
    ['对比 OpenAPI 接口', 'openapi-diff'],
    ['怎么查看证书过期时间', 'cert-inspect'],
    ['批量生成随机密码', 'password'],
    ['文本去重', 'text'],
    ['时间戳转日期', 'timestamp'],
    ['看一下IP属于哪个子网', 'ipv4'],
    ['预览颜色对比度', 'color-contrast'],
  ])('finds the relevant tool from the task “%s”', (query, id) => {
    expect(searchTools(query, ['json'], ['diff'])[0]?.id).toBe(id);
  });
  it('distinguishes archive formats and keeps multiple meaningful words in the search', () => {
    expect(searchTools('ZIP').map(tool => tool.id)).toEqual(['zip-inventory']);
    expect(searchTools('RAR 压缩包对比')).toEqual([]);
    expect(searchTools('压缩 ZIP')).toEqual([]);
    expect(searchTools('对比度').map(tool => tool.id)).not.toContain('zip-inventory');
  });
  it.each([
    ['帮我看看端口被谁占用了', 'net-diag'],
    ['压缩 ZIP', 'project-archive'],
    ['调试 WebSocket', 'protocol-lab'],
  ])('finds the shared workspace for “%s”', (query, id) => {
    expect(searchWorkspaceModules(query)[0]?.id).toBe(id);
  });
  it('runs every built-in sample with defaults and an explicit test-only HMAC key', async () => {
    expect(tools).toHaveLength(133);
    for (const tool of tools.filter(t => byAnalysis.get(t.id)?.ext !== 'file' && !pluginToolIds.has(t.id))) expect(await transform(tool.id, tool.sample, { ...defaultOptions[tool.id], ...(tool.id === 'hmac' ? { key: 'test-only-key' } : {}) }), tool.id).toBeTruthy();
  });
  it('has one forward entry and one reverse entry, alongside the extended tool catalog', () => {
    expect(tools).toHaveLength(133);
    expect(tools.filter(tool => ['json-java', 'json-ts'].includes(tool.id))).toEqual([]);
    expect(tools.some(tool => tool.id === 'json-code')).toBe(true);
    expect(tools.some(tool => tool.id === 'type-json')).toBe(true);
  });
});
import {byAnalysis} from '@host/src/analysis/catalog';
const pluginToolIds=new Set(fixture.plugins.flatMap(p=>p.contributes.tools??[]));
