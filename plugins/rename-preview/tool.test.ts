import { it, expect } from 'vitest';
import { preview } from './tool';
it('blocks reserved names, collisions and Unicode normalization equivalents', () => {
  expect(preview('x.txt', { find: 'x', replace: 'COM1' }).rows[0][2]).toContain('保留名');
  expect(preview('é\ne\u0301', { start: '1' }).rows[0][2]).toContain('原名冲突');
  expect(preview('X.png\nY.png', { find: 'X', replace: 'y' }).rows[0][2]).toBe('目标重名');
  expect(preview('a.b.c', { start: '0' }).rows[0][1]).toBe('a.b-000.c');
});

it('blocks single-case-only changes and overlong component names without touching the filesystem', () => {
  expect(preview('a.txt', {find:'a',replace:'A'}).rows[0][2]).toContain('大小写');
  expect(preview('中'.repeat(84)+'.pdf', {start:'0'}).rows[0][2]).toContain('非法名称');
  expect(preview('a.txt', {find:'a',replace:'LPT²'}).rows[0][2]).toContain('保留名');
  expect(() => preview('file.txt\n'.repeat(2001), {start:'1'})).toThrow('2000');
});
it('isolates overlong replacements without losing the rest of the preview',()=>{
 const r=preview('aaa.txt\nb.txt',{find:'a',replace:'z'.repeat(200),start:'1'});
 expect(r.rows[0][2]).toContain('过长');
 expect(r.rows[1][1]).toBe('b-002.txt');
});
