import { it, expect } from 'vitest';
import { diffRows, pickedFiles } from './git-diff';
it('单文件和多文件差异保留原始行号，文件头不计入增删', () => {
  const source = [
    'diff --git a/a b/a',
    '--- a/a',
    '+++ b/a',
    '@@ -12,2 +14,2 @@',
    '-- old',
    '++ new',
    ' const',
    '@@ -24 +30 @@',
    '--- text',
    '+++ text',
    '\\ No newline at end of file',
    'diff --git a/b b/b',
    '--- a/b',
    '+++ b/b',
    '@@ -0,0 +1 @@',
    '+new',
  ];
  const info = diffRows(source.join('\n'));
  expect(info.rows.map((r) => r.line)).toEqual(source);
  expect([info.first, info.added, info.removed]).toEqual([3, 3, 2]);
  expect(info.rows.slice(4, 10).map((r) => r.number)).toEqual(['12', '14', '15', '', '24', '30']);
});
it('二进制及纯元数据变更不虚报增删行', () => {
  const result = diffRows('Binary files a/a and b/a differ');
  expect([result.first, result.added, result.removed]).toEqual([-1, 0, 0]);
});
it('勾选属于当前组，筛选后新增和取消一项不会抹掉隐藏选择', () => {
  const staged = ['src/one'];
  const work = pickedFiles(staged, 'src/two', true);
  expect(pickedFiles(work, 'src/one', false)).toEqual(['src/two']);
  expect(pickedFiles(work, 'src/two', true)).toEqual(work);
  expect(staged).toEqual(['src/one']);
});
