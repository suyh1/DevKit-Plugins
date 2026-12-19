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
it('isolates same-named tables and keeps field definitions intact', () => {
  const target = "CREATE TABLE a.t(c VARCHAR(100),n DECIMAL(10,2),x TEXT DEFAULT 'a,b'); CREATE TABLE b.t(c VARCHAR(5));";
  const options={target,dialect:'mysql',outputMode:'rollback'};
  const input='ALTER TABLE a.t MODIFY COLUMN c VARCHAR(20);';
  expect(ddlImpact(input,options)).toContain('MODIFY COLUMN c VARCHAR(100);');
  expect(ddlImpact(input,{...options,outputMode:'report'})).toContain('数据截断');
  expect(ddlImpact('ALTER TABLE a.t DROP COLUMN n',options)).toContain('ADD COLUMN n DECIMAL(10,2);');
  expect(ddlImpact('ALTER TABLE t DROP COLUMN c',options)).toContain('同名旧表');
  expect(ddlImpact('DROP SCHEMA stale;',{})).toContain('高危');
  expect(ddlImpact('ALTER TABLE t RENAME COLUMN x TO y',options)).toContain('人工核对');
});
it('keeps concurrent log statements isolated even when level trails thread', () => {
  const input='[t1][DEBUG] ==> Preparing: SELECT * FROM a WHERE id=?\n[t2][DEBUG] ==> Preparing: SELECT * FROM b WHERE id=?\n[t1][DEBUG] ==> Parameters: 11(Integer)\n[t2][DEBUG] ==> Parameters: 22(Integer)';
  expect(mybatis(input)).toBe('SELECT * FROM a WHERE id=11\n\nSELECT * FROM b WHERE id=22');
});
it('preserves same-dialect SQL and excludes generated notes from input',()=>{
 const sql="CREATE TABLE a(id SERIAL); SELECT 'x';";
 expect(sqlDialect(sql,{source:'mysql',targetDialect:'mysql'})).toContain(sql);
 const sample = "SELECT '\u00010\u0003', 'AUTO_INCREMENT', '\u00011\u00031\u0002';";
 expect(sqlDialect(sample,{targetDialect:'oracle'})).toContain(sample);
});
it('keeps multiple plans with individual baselines and rejects pathological nesting',()=>{
 const root={'Node Type':'parent','Actual Total Time':2,'Actual Loops':1};
 const other={'Node Type':'top','Actual Total Time':4,'Actual Loops':1,Plans:[root]};
 expect(pgPlan(JSON.stringify([{Plan:root},{Plan:other}]))).toMatch(/2\.1,.*50\.0%/);
 let node:any=root;
 for(let i=0;i<66;i++)node={...root,Plans:[node]};
 expect(()=>pgPlan(JSON.stringify([{Plan:node}]))).toThrow('64');
});
it('keeps table options, partitions and quoted delimiters out of a column rollback',()=>{
 const target="CREATE TABLE t(a INT,b VARCHAR(30) DEFAULT 'ab),d') ENGINE=InnoDB PARTITION BY HASH(a);";
 const report=ddlImpact('ALTER TABLE t DROP COLUMN b',{target,outputMode:'rollback'});
 expect(report.split('\n').at(-1)).toBe("ALTER TABLE t ADD COLUMN b VARCHAR(30) DEFAULT 'ab),d';");
 const malformed='CREATE TABLE t(a INT, b VARCHAR(30)';
 expect(ddlImpact('ALTER TABLE t DROP COLUMN b',{target:malformed,outputMode:'rollback'})).toContain('人工补全');
});
