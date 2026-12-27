import { it, expect } from 'vitest';
import { queryPairs, queryDetails } from './queries';
import { mybatis } from './tool';

it('maps bound positions without replacing quoted text or comments', () => {
  const input =
    "Preparing: SELECT '?', id FROM orders WHERE id = ? AND name = ? AND note = '?' /* ? */\nParameters: 001(String), O'Brien(String)";
  const statement = queryPairs(input, mybatis(input))[0];
  expect(statement).toMatchObject({ table: 'orders', range: '1–2 行' });
  const details = queryDetails(statement);
  expect(details.paired).toBe(true);
  const extracts = details.values.map(({ slot: s }) => details.text.slice(s!.from, s!.to));
  expect(extracts).toEqual(["'001'", "'O''Brien'"]);
  expect(details.values.map((v) => v.slot?.field)).toEqual(['id', 'name']);
  expect(details.values.map((v) => v.slot?.line)).toEqual([3, 4]);
  expect(details.text).toContain("AND note = '?' /* ? */");
});
it('tracks output order and interleaved threads when the transcript has missing rows', () => {
  const input = [
    '[a] Preparing: SELECT ?',
    '[b] Preparing: SELECT ?, ?',
    '[b] Parameters: 1(Integer)',
    '[a] Parameters: 10(Long)',
    '[z] Preparing: SELECT 1',
  ].join('\r\n');
  const result = queryPairs(input, mybatis(input));
  expect(result.map((r) => r.prepare?.line)).toEqual([2, 1, 5]);
  expect(result.map((r) => queryDetails(r).paired)).toEqual([false, true, false]);
  expect(result[1].parameters?.line).toBe(4);
  expect(result[1].parameters?.offset).toBe(input.replaceAll('\r', '').indexOf('[a] Parameters'));
  expect(result[0].sql).toContain('占位符');
});
it('batches records without truncating the last restored statement', () => {
  const input = Array.from({ length: 41 }, (_, i) => 'Preparing: SELECT ?\nParameters: ' + i + '(Integer)').join(
    '\n',
  );
  const result = queryPairs(input, mybatis(input));
  expect(result[40]).toMatchObject({ range: '81–82 行', sql: 'SELECT 40' });
});
