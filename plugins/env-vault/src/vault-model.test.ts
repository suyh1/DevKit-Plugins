import { expect, it } from 'vitest';
import { changedEntries, differences, maskedValue } from './vault-model';
const plain = { id: 'a', key: 'A', value: '样本', secret: false, note: '' };
const protectedRow = { ...plain, id: 'b', key: 'B', secret: true };
it('敏感项只保留掩码，不能通过比较两个掩码推断相等', () => {
  const rows = differences([plain, protectedRow], [plain, { ...protectedRow, value: '另一项内容' }]);
  expect(rows[0]).toEqual({ key: 'B', a: '••••••••', b: '••••••••', status: '已掩码' });
  expect(rows[1].status).toBe('一致');
  expect(maskedValue({ ...plain, masked: true })).toBe('••••••••');
});
it('比较新增、移除及修改项时仍保留空值', () => {
  const rows = differences(
    [plain, protectedRow],
    [
      { ...plain, value: '' },
      { ...plain, id: 'c', key: 'C' },
    ],
  );
  expect(rows.map((r) => r.status)).toEqual(['不同', '仅当前集', '仅对比集']);
  expect(rows[0].b).toBe('');
  expect(rows[1].a).toBe('••••••••');
});
it('同一行修改多个字段计一次，删除、替换敏感值以及重命名可分别计数', () => {
  const previous = [plain, { ...protectedRow, masked: true }];
  expect(changedEntries(previous, previous.slice().reverse())).toBe(0);
  expect(changedEntries(previous, [{ ...plain, key: 'X', note: '新备注' }, protectedRow])).toBe(2);
  expect(changedEntries(previous, [plain])).toBe(1);
  expect(changedEntries([], [plain, { ...protectedRow, id: '' }])).toBe(2);
});
