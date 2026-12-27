import { expect, it } from 'vitest';
import { compareSvg, labelFor, changeText, savings } from './difference';
import { optimizeSvg } from './tool';

it('pairs the single color change with UTF-8 sizes and the original source location', async () => {
  const input =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><title>示例</title><circle id="dot" cx="10" cy="10" r="8" fill="#ff0000"/></svg>';
  const result = compareSvg(input, await optimizeSvg(input));
  expect([result.original, result.optimized]).toEqual([142, 138]);
  expect(savings(result)).toBe('减少 4 B · 2.8%');
  expect(result.count).toBe(1);
  const [fill] = result.changes;
  expect(changeText(fill)).toBe('fill="#ff0000"');
  expect(changeText(fill, true)).toBe('fill="red"');
  expect(fill.from).toEqual({ line: 1, offset: input.indexOf('fill=') });
});

it('reports independent attribute edits, ignores sort order and preserves multi-line locations', async () => {
  const input = `<svg viewBox='0 0 80 20' xmlns="http://www.w3.org/2000/svg">
    <g stroke-width="0.32">
      <g transform="rotate(0 10 10)">
        <circle id="c" cx="20" cy="10"
          fill="#ff0000" r="5"/>
      </g>
    </g>
  </svg>`;
  const result = compareSvg(input, await optimizeSvg(input));
  expect(result.box).toEqual({ width: 80, height: 20 });
  expect(result.changes.map((change) => [labelFor(change), change.from.line, changeText(change, true)])).toEqual([
    ['线宽', 2, '.32'],
    ['旋转', 3, '移除恒等变换'],
    ['填色', 5, 'fill="red"'],
  ]);
  expect(result.changes[2].from.offset).toBe(input.indexOf('fill='));
});

it('does not pair unrelated elements or claim that every removed transform was the identity', () => {
  const input = `<svg><!-- <g/> --><g data-text="> a" transform="rotate(90)"/><circle id="one" /></svg>`;
  const output = `<svg><g data-text="> a"/><circle id="two" /></svg>`;
  const result = compareSvg(input, output);
  expect(result.complete).toBe(false);
  expect(result.count).toBe(1);
  expect(changeText(result.changes[0], true)).toBe('移除此属性');
});

it('counts all edits and limits only the display cache', () => {
  const input = '<svg>' + '<rect fill="#ff0000"/>'.repeat(5010) + '</svg>';
  const output = input.replaceAll('#ff0000', 'red');
  const result = compareSvg(input, output);
  expect(result.changes.length).toBe(5000);
  expect(result.count).toBe(5010);
  expect(result.optimized).toBe(output.length);
});
