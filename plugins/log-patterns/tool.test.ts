import { expect, it } from 'vitest';
import { compare } from './tool';
it('folds across chunks while retaining distinct codes, redacts both summaries and keys', () => {
  const event = 'ERROR requestId=a OrderException 401 token=SAMPLE\n    at app.start(At:10)';
  const a = 'x\n'.repeat(8175) + event;
  const b = [event, event.replace('=a', '=b'), event.replace('401', '403')].join('\n');
  const v = compare(a, b, { request: 'yes' });
  expect(v.rows).toHaveLength(2);
  expect(v.rows.map((r) => r[2]).sort()).toEqual([1, 2]);
  expect(JSON.stringify(v)).not.toContain('SAMPLE');
  expect(compare(a, b, {}).rows).toHaveLength(3);
});

it('reports sample counts per change category without inferring performance', () => {
  const report = compare(
    'ERROR a\nERROR b\nERROR c\nERROR c\nERROR d',
    'ERROR a\nERROR c\nERROR d\nERROR d\nERROR e',
    {},
  );
  expect(report.counts).toEqual({ 新增: 1, 增加: 1, 减少: 1, 消失: 1, 不变: 1 });
  expect(report.rows.find((row) => row[4] === 'ERROR d')?.slice(1, 4)).toEqual([1, 2, 1]);
  expect(report.message).toContain('无时间基准');
});

it('preserves the response status when removing a sensitive header and never copies trailing fields', () => {
  for (const value of [
    'Authorization: Bearer private-1',
    'Proxy-Authorization: Basic private-2',
    'Cookie: session=private-3; path=/private-4',
    'set-cookie: id=private-5; Secure',
    'Authorization: "test HTTP 409 private-6"',
  ]) {
    const report = compare(
      'ERROR ' + value + ' HTTP 401 extra=private-a',
      'ERROR ' + value + ' HTTP 403 extra=private-b',
      {},
    );
    expect(report.rows.map((row) => row[0])).toEqual(['新增', '消失']);
    expect(report.rows[0][4]).toMatch(/HTTP 403$/);
    expect(report.rows[1][4]).toMatch(/HTTP 401$/);
    expect(JSON.stringify(report)).not.toMatch(/private|409/);
  }
  const same = compare(
    'ERROR Cookie: old=private1 HTTP/1.1 401',
    'ERROR Cookie: new=private2 HTTP/1.1 401',
    {},
  );
  expect(same.counts['不变']).toBe(1);
  expect(JSON.stringify(same)).not.toContain('private');
  const escaped = compare('ERROR token="part\\"private-a" HTTP 401', 'ERROR token="private-b" HTTP 401', {});
  expect(JSON.stringify(escaped)).not.toContain('private');
  expect(escaped.counts['不变']).toBe(1);
});
