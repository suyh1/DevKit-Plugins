import { it, expect } from 'vitest';
import { parseBaseline } from './baseline';

it('rejects malformed snapshots before starting an offline comparison', () => {
  const sample = { schemaVersion: 1, metrics: {node: 'v24'}, files: {}, envHashes: {} };
  expect(parseBaseline(JSON.stringify(sample))).toEqual(sample);
  expect(() => parseBaseline('{')).toThrow('JSON');
  expect(() => parseBaseline('null')).toThrow('对象');
  expect(() => parseBaseline(JSON.stringify({...sample, schemaVersion: 2}))).toThrow('版本');
  expect(() => parseBaseline(JSON.stringify({...sample, metrics: {node: {version: 'v24'}}}))).toThrow('metrics.node');
  expect(() => parseBaseline(JSON.stringify({...sample, files: { a: [] }}))).toThrow('files.a');
  expect(() => parseBaseline(JSON.stringify({...sample, envHashes: []}))).toThrow('envHashes');
});
