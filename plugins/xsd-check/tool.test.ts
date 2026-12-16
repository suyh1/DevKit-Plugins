import { it, expect } from 'vitest';
import { verify } from './tool';
const s =
  '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" targetNamespace="urn:a"><xs:element name="a" type="xs:int"/></xs:schema>';
it('validates real data after building a schema and forbids external lookups', () => {
  expect(verify('<a xmlns="urn:a">3</a>', s).rows).toEqual([]);
  expect(verify('<a xmlns="urn:a">bad</a>', s).rows[0][0]).toBe('XML');
  expect(verify('<a/>', s.replace('xs:int', 'xs:bad')).rows[0][0]).toBe('XSD');
  expect(
    verify('<a/>', s.replace('<xs:element', '<xs:include schemaLocation="file:///test"/><xs:element'))
      .rows[0][3],
  ).toBe('');
  expect(verify('<!DOCTYPE a><a/>', s).rows[0][4]).toContain('DTD');
  expect(verify('<a/>', ' '.repeat(160000)).rows).toHaveLength(1);
});
