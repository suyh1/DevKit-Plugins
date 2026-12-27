import { expect, it } from 'vitest';
import { convert } from './tool';
import { inspectXml, previewTree } from './inspect';
import { type Element } from './document';

const xml =
  '<items xmlns:x="urn:shop">\n  <!--清单-->\n  <x:item id="001">咖啡 <b>豆</b> 后</x:item>\n  <x:item id="002"><![CDATA[咖啡]]></x:item>\n</items>';
it('maps ordered mixed content without adding metadata to the exported node model', () => {
  const src = inspectXml(xml)!;
  expect(src.counts).toEqual({ comment: 1, cdata: 1, mixed: 1, instruction: 0 });
  const root = src.nodes[0] as Element;
  expect(
    root.children.filter((c) => c.kind === 'element' || c.kind === 'comment').map((c) => src.lines.get(c)),
  ).toEqual([2, 3, 4]);
  expect(JSON.stringify(src.nodes, null, 2)).toEqual(convert(xml));
  expect(inspectXml('<!DOCTYPE x><x/>')).toBeUndefined();
});
it('retains the source lines of repeated grouped elements', () => {
  const json = convert(xml, 'xml', 'simple');
  const src = inspectXml(xml)!;
  const tree = previewTree(xml, json, true, true, src)!;
  const root = tree.nodes[0] as Element;
  const items = root.children.filter((c) => c.kind === 'element');
  expect(items.map((c) => tree.lines.get(c))).toEqual([3, 4]);
  expect(root.children.some((c) => c.kind === 'comment')).toBe(false);
  const back = previewTree(json, convert(json, 'json', 'simple'), false, true)!;
  const siblings = (back.nodes[0] as Element).children.filter((c) => c.kind === 'element');
  expect(siblings.map((c) => back.lines.get(c))).toEqual(
    json.split('\n').flatMap((line, i) => (line === '      {' ? [i + 1] : [])),
  );
});
it('ignores punctuation inside quoted names and values when mapping JSON input', () => {
  const source = xml.replace('清单', '}{ [] , "');
  const json = convert(source);
  const tree = previewTree(json, convert(json, 'json'), false, false)!;
  const root = tree.nodes[0] as Element;
  const lines = json.split('\n');
  expect(root.children.filter((c) => c.kind === 'element').map((c) => lines[tree.lines.get(c)! - 1])).toEqual([
    '      {',
    '      {',
  ]);
});
