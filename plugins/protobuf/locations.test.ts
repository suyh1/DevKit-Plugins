import { expect, it } from 'vitest';
import { changePayload, declarations, changeList } from './locations';

it('keeps full descriptor paths and reserved ranges distinct, skipping nested enums and comments', () => {
  const text = [
    'package dev.api;',
    '// message Ignore { reserved 2; }',
    'message User {',
    '  string name=1 [json_name="x;{y}"]; enum Entry { X=1; }',
    '  reserved 2, 4 to 6, 100 to max;',
    '  message Obj { /* optional a=8; */ oneof data { int32 age=1; bytes blob=2; } }',
    '}',
  ].join('\n');
  const index = declarations(text.replaceAll('\n', '\r\n'));
  const full = '.dev.api.User';
  const old = index(full, '1')!;
  expect(text.slice(old.from, old.to)).toBe('string name=1 [json_name="x;{y}"];');
  expect(old.line).toBe(4);
  for (const key of ['2', '4', '5', '6', '221']) expect(index(full, key)?.line).toBe(5);
  expect(index(full, '7')).toBeUndefined();
  expect(index(full + '.Obj', '2')?.line).toBe(6);
  expect(index('.dev.api.Ignore', '2')).toBeUndefined();
});
it('keeps the selected field number and full worker reasoning, including reserved and removed fields', () => {
  const groups = changeList([
    ['.User', '1', 'string name', 'bytes nickname', '字段号复用或重命名、类型变化（需核对双向解码）'],
    ['.User', '2', 'int32 age', '', '字段删除（已保留编号）'],
    ['.User', '3', 'int32 id', '', '字段删除但编号未保留'],
  ]);
  const [changed, dropped, reuse] = groups.get('.User')!;
  expect(changed.conclusion).toBe('类型变化');
  expect(changed.reason).toContain('双向解码');
  expect(dropped).toMatchObject({ after: 'reserved 2', reserved: true });
  expect(reuse).toMatchObject({ after: '', reserved: false });
});
it('keeps independent right-hand drafts and carries payloads only into empty inverse modes', () => {
  const p = { mode: 'encode', target: '{"name":"A"}' };
  expect(changePayload(p, 'mode', 'decode', 'CgFB')).toMatchObject({ 'draft-encode': p.target, target: 'CgFB' });
  expect(changePayload({ ...p, 'draft-decode': 'CgFC' }, 'mode', 'decode', 'CgFB')?.target).toBe('CgFC');
  expect(changePayload(p, 'mode', 'diff', 'CgFB')?.target).toBe('');
});
