import { expect, it } from 'vitest';
import { evidence, filterMatrix, safeValue, type DriftRow, type Host } from './matrix';

const item: DriftRow = {
  key: 'env:LANG',
  label: '环境变量 LANG',
  category: '环境指纹',
  values: { base: 'SET#12345678', peer: 'plain text' },
  status: 'drift',
  reasons: { peer: '与基准不同' },
};
const peer: Host = { id: 'peer', name: 'peer', address: '', reachable: true, error: '' };
it('only passes fingerprints through to details and the CSV', () => {
  expect(safeValue(item, 'base')).toBe('SET#12345678');
  expect(safeValue(item, 'peer')).not.toContain('plain text');
  expect(evidence(item, peer, 'base').status).toBe('warn');
});
it('distinguishes missing and unreachable data even in the same row', () => {
  expect(evidence({ ...item, values: { peer: 'MISSING' } }, peer, 'base').value).toBe('缺失');
  expect(evidence(item, { ...peer, reachable: false }, 'base').value).toBe('不可达');
});
it('does not filter the scan when finding a dimension', () => {
  const rows: DriftRow[] = [item, { ...item, key: 'os', label: 'OS', status: 'match' }];
  expect(filterMatrix(rows, true, 'lang')).toEqual([item]);
  expect(filterMatrix(rows, true, 'os')).toHaveLength(0);
  expect(rows).toHaveLength(2);
});
