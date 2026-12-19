import { it, expect } from 'vitest';
import { convert } from './tool';
it('round trips ordered content and namespaced attributes, refuses illegal trees', () => {
  const xml = '<r xmlns:a="urn:r" a:q="&amp;">前<a:b>001</a:b><!--c--><a:b><![CDATA[x]]></a:b>后</r>';
  expect(convert(convert(xml), 'json')).toEqual(xml);
  expect(JSON.parse(convert(xml, 'xml', 'simple')).r['a:b']).toEqual(['001', 'x']);
  expect(() => convert('<!DOCTYPE r><r/>')).toThrow();
  expect(() => convert('<a/><b/>')).toThrow();
  expect(() => convert('{"1bad":""}', 'json', 'simple')).toThrow();
  expect(() => convert('{"x":1}', 'json', 'simple')).toThrow();
});
it('bounds simple JSON expansion before building all XML',()=>{
 const input=JSON.stringify({r:{a:Array(30001).fill('')}});
 expect(()=>convert(input,'json','simple')).toThrow('3 万节点');
});
