import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { buildPlugin } from './build.mjs';
import { generateMock, generateSchemaResponse, prepareMockResponse } from './tool';

const defaults = { source:'example', count:'10', seed:'devkit', format:'json', rules:'{}' };

it('keeps CSV safe and rejects duplicate escaped keys, unsafe numbers and excessive expansion', async () => {
  const options = { ...defaults, count: '1', format: 'csv', rules: '{"name":{"kind":"pick","values":["=1+2"]}}' };
  expect(await generateMock('{"name":"a","tags":[null]}', options)).toBe("name,tags\r\n'=1+2,[null]");
  await expect(generateMock('{"a":[{"x":1,"\\u0078":2}]}', defaults)).rejects.toThrow('重复');
  await expect(generateMock('{"a":9007199254740993}', defaults)).rejects.toThrow('安全数值');
  await expect(generateMock(JSON.stringify(Array.from({ length: 8000 }, () => 0)), defaults)).rejects.toThrow('节点');
  expect(JSON.parse(await generateMock('{"name":""}', { count: '1000' }))).toHaveLength(1000);
});

it('resolves bound fields and schema refs, rejecting protected headers and unbounded templates', async () => {
  const render = prepareMockResponse('[{"id":"{{index}}","product":"{{product}}","q":"{{request.query.q}}"}]', 2);
  const rows = await render({ query: { q: ['first','second'] } });
  expect(rows).toEqual([{ id: 1, product: expect.any(String), q: 'first' }, { id: 2, product: expect.any(String), q: 'first' }]);
  expect(() => prepareMockResponse('"{{request.header.authorization}}"', 1)).toThrow('字段无效');
  expect(() => prepareMockResponse('["{{name}}"]', 101)).toThrow('列表条数');
  expect(() => prepareMockResponse(JSON.stringify(['x'.repeat(6000)]), 100)).toThrow('过大');
  const schema = JSON.stringify({ $defs: { id: { type: 'integer', minimum: 1 } },
    type: 'object', properties: { id: { $ref: '#/$defs/id', 'x-devkit-request': 'request.path.id' } } });
  expect(await generateSchemaResponse(schema, { path: { id: '42' } })).toEqual({ id: 42 });
  await expect(generateSchemaResponse(schema, { path: { id: '0' } })).rejects.toThrow('不兼容');
});

it('loads the packaged service without host modules, previews templates and restores saved datasets', async () => {
  const files = await buildPlugin();
  expect(files['licenses/@faker-js/faker.txt']).toContain('Permission');
  const dir = await mkdtemp(path.join(tmpdir(), 'mock-plugin-'));
  try {
    await mkdir(path.join(dir, 'server'));
    for (const name of ['tool.js','package.json','server/mock-service.mjs']) await writeFile(path.join(dir, name), files[name]);
    const { createMockService, mutateDataset } = await import(/* @vite-ignore */ pathToFileURL(path.join(dir,'server/mock-service.mjs')).href);
    let rows: unknown[] = [];
    const service = createMockService(() => rows);
    const request = (action: string | symbol, input: unknown) => service.request({
      rows, action, input, commit: async (next: unknown[]) => { rows = next; },
    });
    const preview = { body: '[{"id":"{{index}}"}]', count: 2, context: '{}' };
    expect(JSON.parse((await request('preview', preview)).json)).toEqual([{ id: 1 }, { id: 2 }]);
    await expect(request('preview', { ...preview, context: '[' })).rejects.toMatchObject({ status: 400 });
    const route = await request('create', {
      method:'GET', name:'Products', project:'Store', path:'/products', active:0,
      scenarios:[{ name:'default', status:200, delay:0, format:'json', body:'[]' }],
      dataset:{ template:preview.body, count:2, writable:true },
    });
    expect(route.size).toBe(2);
    expect((await request(mutateDataset, { id:route.id, method:'POST', body:{ id:3 } })).status).toBe(201);
    expect((await request('read', route)).size).toBe(3);
    await request('reset', route);
    expect((await request('read', route)).size).toBe(2);
    await expect(request('reset', route)).rejects.toMatchObject({ status:409 });
  } finally {
    await rm(dir, { recursive:true, force:true });
  }
}, 20000);
describe('Mock data', () => {
  it('reproduces seeded Chinese records, varies rows and applies nested rules', async () => {
    const options = { ...defaults, count: '20', rules: '{"id":"sequence","profile.city":"city","tags[]":{"kind":"pick","values":["甲","乙"]}}' };
    const input = '{"id":1,"name":"a","email":"a","profile":{"city":"a"},"tags":["a"]}';
    const a = await generateMock(input, options), b = await generateMock(input, options);
    expect(a).toBe(b); const rows = JSON.parse(a);
    expect(rows.map((row: { id: number }) => row.id)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(new Set(rows.map((row: { name: string }) => row.name)).size).toBeGreaterThan(1);
    expect(rows[0].name).toMatch(/[\u4e00-\u9fff]/);
    expect(await generateMock(input, { ...options, seed: 'other' })).not.toBe(a);
    expect((await generateMock(input, { ...options, format: 'csv' })).split('\r\n')).toHaveLength(21);
  });
  it('generates bounded Schema values and rejects unsupported claims', async () => {
    const schema = '{"type":"object","properties":{"age":{"type":"integer","minimum":18,"maximum":22},"code":{"type":"string","minLength":2,"maxLength":4},"tags":{"type":"array","minItems":2,"maxItems":3,"items":{"type":"boolean"}}}}';
    const options = { ...defaults, source: 'schema' };
    const rows = JSON.parse(await generateMock(schema, options));
    for (const row of rows) { expect(row.age).toBeGreaterThanOrEqual(18); expect(row.age).toBeLessThanOrEqual(22); expect(row.code.length).toBeGreaterThanOrEqual(2); expect(row.code.length).toBeLessThanOrEqual(4); expect(row.tags).toHaveLength(2); }
    await expect(generateMock('{"type":"string","pattern":"a+"}', options)).rejects.toThrow('不支持');
    await expect(generateMock('{}', { ...options, count: '1001' })).rejects.toThrow('数量');
    await expect(generateMock('{"name":"x"}', { ...defaults, rules: '{"unknown":"name"}' })).rejects.toThrow('未匹配');
    await expect(generateMock('{"x":1,"x":2}', defaults)).rejects.toThrow('重复');
    await expect(generateMock('{"type":"integer","minimum":"1"}', options)).rejects.toThrow('数字');
    await expect(generateMock('{"type":"string","const":3}', options)).rejects.toThrow('不兼容');
    await expect(generateMock('{"type":"integer","enum":[1,2],"minimum":2}', options)).rejects.toThrow('叠加');
    const negatives = JSON.parse(await generateMock('{"type":"integer","maximum":-1}', options));
    expect(negatives.every((value: number) => value <= -1)).toBe(true);
  });
});
