import { it, expect } from 'vitest';
import { parse, ranges } from './tool';
it('supports all prefix boundaries and prefers the first longest zero run', () => {
  const s = '1:0:0:2:0:0:3:4';
  expect(parse(s).short).toBe('1::2:0:0:3:4');
  expect(parse('::/0').count).toBe(2n ** 128n);
  expect(parse('::2/127').last).toBe(3n);
  expect(parse('::1/128').count).toBe(1n);
  expect(parse(parse('::ffff:192.0.2.1').full).short).toBe('::ffff:c000:201');
  for (const bad of ['::/129', '::1::2', 'a:b', '::ffff:1.01.2.3', '::%a%z', '::/00'])
    expect(() => parse(bad)).toThrow();
  expect(ranges('a\n::/0\n::1/128', '::2').rows.map((x) => x[8])).toEqual(['', '包含', '不包含']);
});
it('counts non-empty lines and retains normalized addresses when comparison fails',()=>{
 const r=ranges('\n'+'::1\n'.repeat(3000),'bad');
 expect(r.rows).toHaveLength(3000);
 expect(r.rows.at(-1)?.[0]).toBe(3001);
 expect(r.summary).toContain('比较范围无效');
 expect(()=>ranges('::\n'.repeat(3001))).toThrow('3000');
});
