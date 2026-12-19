import { expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { inspectSqlite } from './tool';
  it('sqlite-inspect reads real SQLite 3 schema and table rows offline', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'devkit-sqlite-'));
    try {
      const dbPath = path.join(dir, 'sample.sqlite');
      const db = new DatabaseSync(dbPath);
      db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, score REAL);');
      db.exec("INSERT INTO users (name, score) VALUES ('张三', 98.5), ('Alice', 87.2);");
      db.close();
      const buf = readFileSync(dbPath);
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      const report = inspectSqlite(ab, { sheet: 'users', query: '张三' });
      expect(report.summary).toContain('SQLite');
      const first=inspectSqlite(ab,{sheet:'users',limit:'1'});
      expect(first.summary).toContain('仍有数据');
      expect(first.data).not.toContain('Alice');
      expect(inspectSqlite(ab,{sheet:'users',limit:'1',offset:'1'}).summary).toContain('共 2 行');
      expect(report.choices).toContain('users');
      expect(report.rows).toContain('CREATE TABLE users');
      expect(report.data).toContain('张三');
      expect(report.data).not.toContain('Alice');

      // Regression: non-first INTEGER PRIMARY KEY and WITHOUT ROWID table
      const db2 = new DatabaseSync(dbPath);
      db2.exec('CREATE TABLE t_mid (tag TEXT, id INTEGER PRIMARY KEY); INSERT INTO t_mid (tag, id) VALUES (NULL, 42);');
      db2.exec('CREATE TABLE t_wor (k TEXT PRIMARY KEY, v INT) WITHOUT ROWID; INSERT INTO t_wor (k, v) VALUES (\'alpha\', 7);');
      db2.close();
      const buf2 = readFileSync(dbPath);
      const ab2 = buf2.buffer.slice(buf2.byteOffset, buf2.byteOffset + buf2.byteLength);
      const midReport = inspectSqlite(ab2, { sheet: 't_mid' });
      expect(midReport.data).toContain(',42');
      expect(midReport.data).not.toContain('42,42');
      const worReport = inspectSqlite(ab2, { sheet: 't_wor' });
      expect(worReport.data).toContain('alpha,7');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

it('exports the same logical columns as SELECT *, filters before paging and rejects stale selections', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'devkit-sqlite-logical-'));
  const file = path.join(dir, 'data.sqlite');
  try {
    const db = new DatabaseSync(file);
    db.exec(`
      CREATE TABLE t(id INTEGER PRIMARY KEY, price INTEGER, gross INTEGER AS (price * 2) VIRTUAL, name TEXT);
      INSERT INTO t(price, name) VALUES (42, 'widget');
      ALTER TABLE t ADD COLUMN flag INTEGER DEFAULT 3;
      INSERT INTO t(price, name, flag) VALUES (12, 'other', 7), (42, 'widget two', NULL);
      CREATE TABLE "quote""d"(
        amount INTEGER, code TEXT, x INTEGER AS (amount + 1) STORED,
        y INTEGER GENERATED ALWAYS AS (x * 2), id INT, PRIMARY KEY (id, code)
      ) WITHOUT ROWID;
      INSERT INTO "quote""d"(amount, code, id) VALUES (2, 'item', 91);
      ALTER TABLE "quote""d" ADD COLUMN label TEXT DEFAULT 'latest';
      CREATE TABLE empty(id INT, name TEXT);
      CREATE TABLE large(id INTEGER PRIMARY KEY);
      INSERT INTO large VALUES(9223372036854775807);
    `);
    const expected = ['t', 'quote"d'].map(name => {
      const query = db.prepare(`SELECT * FROM "${name.replaceAll('"', '""')}"`);
      return [query.columns().map(col => col.name), ...query.all().map(row => Object.values(row))].map(line => line.join(',')).join('\r\n');
    });
    db.close();
    const bytes = Uint8Array.from(readFileSync(file)).buffer;
    const preview = inspectSqlite(bytes, {});
    expect(preview.data).toBe(expected[0]);
    expect(preview.data).toContain('1,42,84,widget,3');
    expect(preview.data).toContain('3,42,84,widget two,');
    expect(inspectSqlite(bytes, {sheet: 'quote"d'}).data).toBe(expected[1]);
    expect(inspectSqlite(bytes, {sheet: 't', query: '84', offset: '1', limit: '1'})).toMatchObject({
      data: 'id,price,gross,name,flag\r\n3,42,84,widget two,',
      summary: expect.stringContaining('筛选命中 2 行'),
    });
    expect(inspectSqlite(bytes, {sheet: 't', offset: '1', limit: '1'}).data).toBe('id,price,gross,name,flag\r\n2,12,24,other,7');
    expect(inspectSqlite(bytes, {sheet: 'large'}).data).toBe('id\r\n9223372036854775807');
    expect(inspectSqlite(bytes, {sheet: 'empty'}).data).toBe('id,name');
    expect(() => inspectSqlite(bytes, {sheet: 'missing'})).toThrow('未找到');
    expect(Uint8Array.from(readFileSync(file)).buffer).toEqual(bytes);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

it('rejects oversized generated output rather than returning a partial CSV', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'devkit-sqlite-output-'));
  const file = path.join(dir, 'data.sqlite');
  try {
    const db = new DatabaseSync(file);
    db.exec("CREATE TABLE t(n INT, data TEXT AS (hex(zeroblob(n)))); INSERT INTO t VALUES(2000001);");
    db.close();
    expect(() => inspectSqlite(Uint8Array.from(readFileSync(file)).buffer, {})).toThrow('减少每批行数');
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
