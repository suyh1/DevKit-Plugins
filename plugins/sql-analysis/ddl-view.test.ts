import { it, expect } from 'vitest';
import { riskRows, changeOrigins, rollbackLines } from './ddl-view';
import { ddlImpact } from './ddl';

const previous = "CREATE TABLE app.orders (\n id INT,\n amount VARCHAR(64),\n note TEXT DEFAULT 'a,b'\n);";
const raw =
  '-- header ;\r\nALTER TABLE app.orders\r\n MODIFY COLUMN amount DECIMAL(8,2) NOT NULL,\r\n ADD COLUMN title VARCHAR(25);\r\nCREATE INDEX idx ON app.orders (id);';

it('maps multiple clauses and old fields to normalized editor positions without changing worker order', () => {
  const rows = riskRows(raw, previous, [
    ['1', 'app.orders.amount', 'MODIFY COLUMN', '高危（全表重写锁表）', 'reason', 'action'],
    ['1', 'app.orders.title', 'ADD COLUMN', '低', 'reason', 'action'],
    ['2', 'app.orders.idx', 'CREATE INDEX', '中（In-Place）', 'reason', 'action'],
  ]);
  expect(rows.map((r) => r.origin?.id)).toEqual(['1.1', '1.2', '2']);
  expect(rows.map((r) => r.origin?.line)).toEqual([3, 4, 5]);
  expect(rows[0]).toMatchObject({
    table: 'app.orders',
    name: 'amount',
    old: 'VARCHAR(64)',
    oldLine: 3,
    next: 'DECIMAL(8,2) NOT NULL',
    level: '高危',
  });
  expect(rows[1].next).toBe('VARCHAR(25)');
  expect(rows[2].next).toBeUndefined();
});
it('numbers rollback operations in reverse order and preserves the source text', () => {
  const out = ddlImpact(raw, { target: previous, outputMode: 'rollback' });
  const links = rollbackLines(raw, out);
  expect(links.map((l) => l.origin.id)).toEqual(['2', '1.2', '1.1']);
  expect(links.map((l) => l.line)).toEqual([2, 3, 4]);
  expect(out.split('\n').at(-1)).toBe('ALTER TABLE app.orders MODIFY COLUMN amount VARCHAR(64);');
  expect(changeOrigins("ALTER TABLE app.orders ADD COLUMN v TEXT DEFAULT 'a,b;c'; /* ; */")).toHaveLength(1);
});
it('never borrows a definition from a different table with the same short name', () => {
  const input = 'ALTER TABLE orders MODIFY COLUMN amount DECIMAL(8,2) NOT NULL;';
  const [row] = riskRows(input, previous + '\nCREATE TABLE dev.orders(amount TEXT);', [
    ['1', 'orders.amount', 'MODIFY COLUMN', '高危', 'reason', 'action'],
  ]);
  expect(row.ambiguous).toBe(true);
  expect(row.old).toBeUndefined();
});
