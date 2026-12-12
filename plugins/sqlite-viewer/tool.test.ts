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
