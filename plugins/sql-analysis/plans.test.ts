import { expect, it } from 'vitest';
import { objectPosition, pgNodes, pgSource } from './plans';
it('locates selected JSON records using original bracketed indexes despite string literals and comments as values', () => {
  const root = [
    {
      Plan: {
        'Node Type': 'Join',
        Plans: [
          { 'Node Type': 'Scan', Note: '"Plans": [{' },
          { 'Node Type': 'Select', Filter: 'id > 0', Plans: [{ 'Node Type': 'Scan' }] },
        ],
      },
    },
  ];
  const source = JSON.stringify(root, null, 2);
  const result = pgSource(root, '1.2')!;
  expect(result.keys).toEqual(['0', 'Plan', 'Plans', '1']);
  expect(result.conditions).toEqual([['Filter', 'id > 0']]);
  expect(result.json).not.toContain('Plans');
  expect(objectPosition(source.replaceAll('\n', '\r\n'), result.keys)).toBe(
    source.indexOf('{\n          "Node Type": "Select"'),
  );
  expect(objectPosition(source, ['0', 'Plan', 'Plans', '3'])).toBeUndefined();
});
it('keeps repeated labels distinct and preserves absent time, zero rows and the exact ratio', () => {
  const items = pgNodes([
    ['1', 'Sort', '', '5.000', '12', '1', '0', '0.00', '', '100.0%', '1'],
    ['1.1', ' Seq Scan', 'orders', '2.700', '0', '12', '300', '25.00', '', '54.0%', '1'],
    ['1.2', ' Seq Scan', 'orders', '', '123', '0', '', '', '', '', ''],
  ]);
  expect(items[1]).toMatchObject({
    parent: '1',
    name: 'Seq Scan',
    table: 'orders',
    ratio: '25.00',
    share: '54.0%',
  });
  expect(items[2]).toMatchObject({ ms: '', cost: '123', actual: '' });
  expect(items[0].actual).toBe('0');
});
