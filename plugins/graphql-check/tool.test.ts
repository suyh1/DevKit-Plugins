import { it, expect } from 'vitest';
import { check, review } from './tool';
const sdl = 'type Query { a(id:ID!): String }';
it('separates syntax from schema and follows fragments only for the selected operation', () => {
  const q = 'query A { alias:a(id:1) } query B { b }';
  expect(check(q).summary).toContain('仅语法');
  expect(check(q, sdl).rows[0][2]).toBe(1);
  expect(check(q, sdl, 'A').rows).toEqual([]);
  expect(check('query A($id:ID) { a(id:$id) }', sdl).rows).toHaveLength(1);
  expect(check('{...f} fragment f on Query {...f}', sdl).rows.length).toBeGreaterThan(0);
  expect(check(q, 'type Query { bad: Unknown }').rows[0][0]).toBe('SDL');
});
it('checks nesting before parsing and ignores braces in strings', () => {
  expect(JSON.stringify(check('{ a '.repeat(110) + 'name' + '}'.repeat(110)))).toContain('嵌套');
  expect(check('{a(value:"' + '{'.repeat(110) + '")}').rows).toHaveLength(0);
});

it('links unknown fields to the correct local owner without exporting source definitions', () => {
  const sdl = 'type Query { order(id: ID!): Order }\ntype Order {\n  id: ID!\n  total: Float!\n}';
  const doc = 'query Order { missing order(id: "1") { tracking region } }';
  const r = review(doc, sdl);
  expect(r.definitions.Query).toEqual({ line: 1, fields: [{ signature: 'order(id: ID!): Order', line: 1 }] });
  expect(r.definitions.Order).toEqual({
    line: 2,
    fields: [
      { signature: 'id: ID!', line: 3 },
      { signature: 'total: Float!', line: 4 },
    ],
  });
  expect(JSON.parse(r.export)).toEqual(check(doc, sdl));
  expect(review(doc).definitions).toEqual({});
});
