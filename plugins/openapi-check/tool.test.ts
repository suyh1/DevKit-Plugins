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

it('checks schemas named like literal keywords without inspecting payloads or emitting example values', () => {
  const missing = { $ref: '#/components/schemas/not-present' };
  const cases = ['value', 'default', 'enum', 'example', 'examples', 'const', '$ref', 'a/b~c'];
  const properties = Object.fromEntries(cases.map((k) => [k, missing]));
  const literal = { $ref: '#/private-example' };
  const doc = {
    openapi: '3.1.0',
    paths: {},
    components: {
      schemas: {
        default: {
          type: 'object',
          properties,
          default: literal,
          example: literal,
          examples: [literal],
          enum: [literal],
          const: literal,
        },
        value: { type: 'string' },
      },
      examples: { example: { value: literal } },
    },
  };
  const report = inspect(JSON.stringify(doc, null, 2));
  expect(report.rows.map((r) => r[1])).toEqual(cases.map(() => 'REF003'));
  expect(report.rows.map((r) => r[3])).toEqual(
    cases.map(
      (name) =>
        '/components/schemas/default/properties/' + name.replace('~', '~0').replace('/', '~1') + '/$ref',
    ),
  );
  expect(report.export).not.toContain('private-example');
  missing.$ref = '#/components/schemas/value';
  expect(inspect(JSON.stringify(doc)).rows).toEqual([]);
  expect(
    inspect(
      'openapi: 3.0.3\npaths: {}\ncomponents:\n  schemas:\n    Item:\n      properties:\n        value:\n          $ref: "#/missing"',
    ).rows[0].slice(1, 3),
  ).toEqual(['REF003', 8]);
});
it('keeps useful findings and discloses omitted diagnostics',()=>{
 const paths=Object.fromEntries(Array.from({length:2002},(_,n)=>['/p'+n,{get:{}}]));
 const report=inspect(JSON.stringify({openapi:'3.0.3',paths}));
 expect(report.rows).toHaveLength(2000);
 expect(JSON.parse(report.export).omitted).toBeGreaterThan(0);
 expect(report.message).toContain('未展示');
});
