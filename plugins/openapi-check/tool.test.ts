import { it, expect } from 'vitest';
import { inspect } from './tool';
const yaml =
  "openapi: 3.1.0\npaths:\n  /a/{id}:\n    parameters: [{name: id, in: path, required: true}]\n    get: {operationId: test, responses: {'200': {description: Ok}}}\n";
it('recognizes inherited path parameters and precise source lines', () => {
  expect(inspect(yaml).rows).toEqual([]);
  const findings = inspect(
    yaml.replace('description: Ok', "description: ''").replace('name: id', 'name: x'),
  ).rows;
  expect(findings.map((r) => r[1])).toEqual(['PATH003', 'PATH002', 'RESP002']);
  expect(findings.at(-1)?.[2]).toBe(5);
});
it('never expands references into examples or recursive schemas', () => {
  const get = { operationId: 'test', responses: { '200': { description: 'OK' } } };
  const doc = {
    openapi: '3.0.1',
    paths: { '/a': { get, post: get } },
    components: {
      schemas: {
        a: { $ref: '#/components/schemas/a' },
        b: { $ref: '#/missing' },
        c: { $ref: 'https://example.invalid/test' },
        d: { example: 'private' },
      },
    },
  };
  const result = inspect(JSON.stringify(doc));
  expect(result.rows.map((r) => r[1]).sort()).toEqual(['OP001', 'REF002', 'REF003']);
  expect(result.export).not.toContain('private');
  expect(() => inspect(yaml + 'x: &x [*x]')).toThrow(/别名/);
  expect(() => inspect(yaml + 'openapi: 3.0.0')).toThrow();
});
