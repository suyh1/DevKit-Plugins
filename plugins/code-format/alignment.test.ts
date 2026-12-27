import { it, expect } from 'vitest';
import { alignment } from './alignment';

it('does not invent a blank row for a trailing line feed', () => {
  expect(alignment('const item = 1;', 'const item = 1;\n').changes).toEqual([]);
  const { changes, before, after } = alignment(
    'const name="Alice";const b=1',
    "const name = 'Alice';\nconst b = 1;\n",
  );
  expect([before, after]).toEqual([1, 2]);
  expect(changes[0].reason).toContain('引号');
  expect(changes[1]).toMatchObject({ after: { n: 2 }, reason: '另起一行' });
  expect(changes[1].before).toBeUndefined();
});

it('realigns declarations after inserted and removed lines by their own line numbers', () => {
  const original = 'start\r\nconst a=1;const b=2\r\nconst c=3\r\nend';
  const formatted = 'start\nconst a = 1;\nconst b = 2;\nconst c = 3;\nend\n';
  const changes = alignment(original, formatted).changes;
  expect(changes.map((c) => [c.before?.n, c.after?.n])).toEqual([
    [2, 2],
    [undefined, 3],
    [3, 4],
  ]);
  expect(alignment(formatted, original).changes.map((c) => [c.before?.n, c.after?.n])).toEqual([
    [2, 2],
    [3, undefined],
    [4, 3],
  ]);
});
it('retains line 51 across a page and the full long literal', () => {
  const src = Array.from({ length: 77 }, (_, i) => 'const s' + i + '="x"');
  src[50] = src[50].replace('x', 'x'.repeat(2150));
  const { changes } = alignment(src.join('\n'), src.map((s) => s.replaceAll('"', "'") + ';').join('\n') + '\n');
  expect(changes[50].before?.n).toBe(51);
  expect(changes[50].after?.text).toContain('x'.repeat(2150));
});
