import { it, expect } from 'vitest';
import { cluster } from './tool';
import { exportTable } from './export';
it('requires group approval, preserves zeros, empty cells and embedded newlines', () => {
  const x = cluster('a,b\n Ａ,001\na,1\n,"x\ny"\n001,3\n1,4\nＢ,=A1\nb,test', {});
  expect(x.groups).toHaveLength(2);
  expect(exportTable(x, { 0: 'a' }).copy).toBe('a,b\na,001\na,1\n,"x\ny"\n001,3\n1,4\nＢ,"\'=A1"\nb,test');
  expect(exportTable(x, {}).map).not.toContain('001');
  expect(cluster('a\tb\n1\tＡ\n2\ta', { column: 'b', width: 'no' }).groups).toHaveLength(0);
});
