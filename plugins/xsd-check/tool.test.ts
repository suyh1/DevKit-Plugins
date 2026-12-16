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

it('rejects out-of-order and missing children, and bounds nested documents', () => {
  const schema = `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <xs:element name="order"><xs:complexType><xs:sequence>
    <xs:element name="id" type="xs:int"/><xs:element name="name" type="xs:string"/>
  </xs:sequence></xs:complexType></xs:element></xs:schema>`;
  const wrongOrder = verify('<order>\n<name>A</name>\n<id>1</id>\n</order>', schema);
  expect(wrongOrder.rows[0][0]).toBe('XML');
  expect(wrongOrder.rows[0][1]).toBe(2);
  expect(wrongOrder.rows[0][4]).toContain('name');
  expect(verify('<order><id>1</id></order>', schema).rows[0][4]).toContain('name');
  expect(verify('<a>'.repeat(97) + '</a>'.repeat(97), schema).rows[0][4]).toContain('96');
  expect(verify('<a xmlns="urn:a">1</a>', s).message).toContain('urn:a');
});
