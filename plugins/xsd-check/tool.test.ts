import { it, expect } from 'vitest';
import { verify, review } from './tool';
const s =
  '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema" targetNamespace="urn:a"><xs:element name="a" type="xs:int"/></xs:schema>';
it('validates real data after building a schema and forbids external lookups', () => {
  expect(verify('<a xmlns="urn:a">3</a>', s).rows).toEqual([]);
  expect(verify('<a xmlns="urn:a">bad</a>', s).rows[0][0]).toBe('XML');
  expect(verify('<a/>', s.replace('xs:int', 'xs:bad')).rows[0][0]).toBe('XSD');
  expect(
    verify('<a/>', s.replace('<xs:element', '<xs:include schemaLocation="file:///test"/><xs:element')).rows[0][3],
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

it('reports unsupported documents separately and never resolves external or versioned schema content', () => {
  for (const input of [
    s.replace('xs:element name="a" type="xs:int"', 'xs:import namespace="urn:z"'),
    s.replace('<xs:schema ', '<xs:schema version="1.1" '),
    s.replace(
      '<xs:schema ',
      '<xs:schema xmlns:vc="http://www.w3.org/2007/XMLSchema-versioning" vc:minVersion="1.1" ',
    ),
    s.replace('<xs:element', '<xs:override/><xs:element'),
  ]) {
    expect(verify('<a/>', input).summary).toContain('未验证');
  }
  expect(
    verify('<a xsi:schemaLocation="urn:a not-a-path" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/>', s)
      .summary,
  ).toContain('未验证');
  expect(verify('<a xmlns="urn:a">2</a>', s + '<!-- <xs:include/> -->').rows).toEqual([]);
  expect(verify('<a xmlns="urn:a">2</a>', s).message).toContain('XML 根元素 a');
  expect(verify('<a xmlns="urn:a">z</a>', s).summary).toBe('XML 未通过校验');
});

it('keeps source links and long engine messages in the view while preserving the compact export', () => {
  const value = 'n'.repeat(300);
  const xml = '<a xmlns="urn:a">' + value + '</a>';
  const result = review(xml, s);
  expect(result.context).toMatchObject({ element: 'a', namespace: 'urn:a', target: 'urn:a', declared: true });
  expect(result.context.definitions).toEqual([{ name: 'a', type: 'xs:int', line: 1 }]);
  expect(result.context.diagnostics[0]).toContain(value);
  expect(JSON.parse(result.export)).toEqual(verify(xml, s));
  const broken = review(xml, s.replace('xs:int', 'xs:bad'));
  expect(broken.context.element).toBeUndefined();
  expect(broken.context.target).toBeUndefined();
  expect(broken.rows[0][0]).toBe('XSD');
});

it.each([0, 1, 80, 81])('reports retained and omitted diagnostics at %i errors', count => {
  const schema = '<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:element name="root"><xs:complexType><xs:sequence>' +
    '<xs:element name="item" type="xs:int" minOccurs="0" maxOccurs="unbounded"/></xs:sequence></xs:complexType></xs:element></xs:schema>';
  const report = review('<root>\n' + '<item>bad</item>\n'.repeat(count) + '</root>', schema);
  const saved = JSON.parse(report.export);
  expect(saved).toMatchObject({ total: count, retained: Math.min(80, count), truncated: count > 80, shortened: 0 });
  expect(saved.rows).toHaveLength(Math.min(80, count));
  if (count) expect(saved.rows.at(-1)[1]).toBe(Math.min(80, count) + 1);
});

it('identifies long excerpts separately from omitted rows and skipped XML validation', () => {
  const report = review('<a xmlns="urn:a">' + 'x'.repeat(300) + '</a>', s);
  const saved = JSON.parse(report.export);
  expect(saved).toMatchObject({ total: 1, retained: 1, truncated: true, shortened: 1 });
  expect(saved.rows[0][4]).toHaveLength(240);
  expect(report.context.diagnostics[0].length).toBeGreaterThan(240);
  const broken = verify('<a/>', s.replace('xs:int', 'xs:bad'));
  expect(broken.xmlValidated).toBe(false);
  expect(broken.message).toContain('XML 未运行');
});
