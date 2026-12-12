import { it, expect } from 'vitest';
import { mybatis, pgPlan } from './tool';
import { sqlDialect } from './dialect';
import { ddlImpact } from './ddl';

it('SQL 保留引号中的问号，按类型转义，缺少绑定时保留原文', () => {
  expect(mybatis("==> Preparing: SELECT '?', ?, ?, ? /* ? */\n==> Parameters: O'Brien(String), null, 4(Integer)")).toContain("'?', 'O''Brien', NULL, 4 /* ? */");
  expect(mybatis('Preparing: select ? , ?\nParameters: 1(Integer)')).toContain('占位符 2 个');
});

it('retains plan paths, row estimates and loop-weighted timings', () => {
  const report = pgPlan('[{"Plan":{"Node Type":"Nested Loop","Plan Rows":12,"Actual Rows":300,"Actual Total Time":4,"Actual Loops":1,"Plans":[{"Node Type":"Seq Scan","Actual Total Time":1,"Actual Loops":2}]}}]');
  expect(report).toContain('25.00');
  expect(report).toContain('1.1,　Seq Scan,,2.000');
  expect(report).toContain('50.0%');
  expect(() => pgPlan('{}')).toThrow('EXPLAIN');
});

it('sql-dialect converts MySQL DDL & LIMIT to DM8 and Oracle', () => {
  const src = 'CREATE TABLE `orders` (`id` BIGINT AUTO_INCREMENT PRIMARY KEY, `ok` TINYINT(1)) ENGINE=InnoDB;\nSELECT IFNULL(id, 0) FROM orders LIMIT 10, 20;';
  const dm = sqlDialect(src, { source: 'mysql', targetDialect: 'dm8' });
  expect(dm).toContain('IDENTITY(1, 1)');
  expect(dm).toContain('NVL(id, 0)');
  expect(dm).not.toContain('ENGINE=InnoDB');
  const ora = sqlDialect(src, { source: 'mysql', targetDialect: 'oracle' });
  expect(ora).toContain('OFFSET 10 ROWS FETCH NEXT 20 ROWS ONLY');
  // Regression: preserve string literals, array subscripts [0], and complex GROUP_CONCAT
  const tricky = "SELECT arr[0], 'keep `raw` [1]', GROUP_CONCAT(DISTINCT tag ORDER BY id SEPARATOR '|') FROM t;";
  const pg = sqlDialect(tricky, { source: 'mysql', targetDialect: 'postgresql' });
  expect(pg).toContain('arr[0]');
  expect(pg).toContain("'keep `raw` [1]'");
  expect(pg).toContain("STRING_AGG(DISTINCT CAST(tag AS TEXT), '|' ORDER BY id)");
});

it('ddl-impact assesses locking/truncation risk and generates rollback SQL draft', () => {
  const migration = 'ALTER TABLE orders MODIFY COLUMN title VARCHAR(20) NOT NULL;\nALTER TABLE orders ADD COLUMN tag VARCHAR(16) NOT NULL;\nCREATE INDEX idx_u ON orders (user_id);';
  const oldDdl = 'CREATE TABLE orders (\n  id BIGINT PRIMARY KEY,\n  title VARCHAR(120),\n  user_id BIGINT\n);';
  const pgReport = ddlImpact(migration, { dialect: 'postgresql', outputMode: 'report', target: oldDdl });
  expect(pgReport).toContain('数据截断');
  expect(pgReport).toContain('CONCURRENTLY');
  expect(pgReport).toContain('无 DEFAULT');
  const rollback = ddlImpact(migration, { dialect: 'postgresql', outputMode: 'rollback', target: oldDdl });
  expect(rollback).toContain('DROP INDEX idx_u');
  expect(rollback).toContain('ALTER TABLE orders DROP COLUMN tag');
  expect(rollback).toContain('VARCHAR(120)');
});
