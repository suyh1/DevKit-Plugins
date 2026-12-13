import './search-provider';
import { describe, expect, it } from 'vitest';
import { gzipSync, gunzipSync } from 'node:zlib';
import { defaultOptions, tools, transform } from '@host/src/tools';
import type { Options, ToolId } from '@host/src/tools';
import { extendedTools } from '@host/src/extended';
import { developerPresentation } from '@host/src/tool-presentation';
import { createTask, importWorkspace, workspaceSnapshot } from '@host/src/workbench';
import { detectTools } from '@host/src/detection';

const run = (id: ToolId, input: string, options: Options = {}) => transform(id, input, { ...defaultOptions[id], ...options });
describe('explicit content recommendations', () => {
  it('recommends a useful JSON pipeline with the correct conversion direction', () => {
    const suggestions = detectTools('[{"id":9007199254740993}]');
    expect(suggestions.slice(0, 4).map(item => item.id)).toEqual(['json', 'json-code', 'json-csv', 'yaml']);
    expect(suggestions.find(item => item.id === 'yaml')!.options).toEqual({ mode: 'json-yaml' });
  });
  it('recognizes encodings, timestamps and source types with appropriate options', () => {
    expect(detectTools('H4sIAAAAAAACA/NIzcnJBwCCidH3BQAAAA==')[0]).toMatchObject({ id: 'gzip', options: { mode: 'decompress' } });
    expect(detectTools('00000000000000000000000000')[0]).toMatchObject({ id: 'ulid', options: { mode: 'parse' } });
    expect(detectTools('1735689600000')[0]).toMatchObject({ id: 'timestamp', options: { unit: 'ms' } });
    expect(detectTools('interface User { id: number }')[0]).toMatchObject({ id: 'type-json', options: { language: 'ts' } });
    expect(detectTools('public record User(Long id) {}')[0]).toMatchObject({ id: 'type-json', options: { language: 'java' } });
  });
  it('handles URLs, JWT, XML, subnet and Unix permissions without executing or fetching content', () => {
    for (const [source, id] of [['https://example.com/?x=1&x=2', 'url-inspect'], ['eyJhbGciOiJub25lIn0.eyJhIjoxfQ.', 'jwt'], ['<r/>', 'xml'], ['192.168.1.1/24', 'ipv4'], ['rwxr-xr-x', 'chmod']]) expect(detectTools(source)[0].id).toBe(id);
    for (const suggestion of detectTools('{"id":1}')) expect(tools.some(tool => tool.id === suggestion.id)).toBe(true);
  });
  it('keeps ambiguous formats as suggestions, falls back to statistics and bounds main-thread work', () => {
    expect(detectTools('hello world')[0].id).toBe('text-stats');
    expect(detectTools('{broken json')[0].id).toBe('text-stats');
    expect(detectTools('')).toEqual([]);
    expect(() => detectTools('x'.repeat(200_001))).toThrow(/200,000/);
  });
});
