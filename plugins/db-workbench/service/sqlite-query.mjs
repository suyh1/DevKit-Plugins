import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';

// SQLite can spend the whole query sorting or aggregating inside sqlite3_step.
// A separate process can be stopped even then. The signed plugin supplies the
// entire program. Paths and SQL only travel over stdin, never the command line.
function sqliteProgram() {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const { readFileSync } = process.getBuiltinModule('node:fs');
  const { filePath, sql, readOnly, budget } = JSON.parse(readFileSync(0, 'utf8'));
  const db = new DatabaseSync(filePath, { readOnly });
  function query() {
    // Also bound native allocations before a giant cell reaches JavaScript.
    db.exec('PRAGMA hard_heap_limit = 67108864');
    const statement = db.prepare(sql);
    if (!readOnly) {
      const info = statement.run();
      return { columns: ['影响行数', '最后插入 ID'], rows: [[String(info.changes), String(info.lastInsertRowid)]], total: 1, truncated: false };
    }
    statement.setReturnArrays(true);
    statement.setReadBigInts(true);
    const columns = statement.columns().map(column => column.name);
    const rows = [];
    let remaining = budget - Buffer.byteLength(JSON.stringify(columns)) - 256;
    const tooLarge = () => {
      if (!rows.length) throw Error('单行结果超过 4 MiB，请减少字段或截取大字段后再查询。');
      return { columns, rows, truncated: true, limit: 'bytes' };
    };
    if (remaining < 0) return tooLarge();
    for (const values of statement.iterate()) {
      if (rows.length === 500) return { columns, rows, truncated: true, limit: 'rows' };
      const row = [];
      remaining -= 3;
      for (const value of values) {
        if (typeof value === 'string' && value.length > remaining) return tooLarge();
        // Preserve the former JSON representation for blobs without building a
        // huge object/string for a blob already too large to fit.
        if (value instanceof Uint8Array && value.length * 6 > remaining) return tooLarge();
        const cell = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
        remaining -= Buffer.byteLength(JSON.stringify(cell)) + 1;
        if (remaining < 0) return tooLarge();
        row.push(cell);
      }
      rows.push(row);
    }
    return { columns, rows, total: rows.length, truncated: false };
  }
  try {
    process.stdout.write(JSON.stringify(query()));
  } catch (error) {
    process.stdout.write(JSON.stringify({ error: error.message }));
  } finally {
    db.close();
  }
}

const program = '(' + sqliteProgram.toString() + ')()';
const budget = 4 * 1024 * 1024;
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

export function sqliteQueries() {
  const active = new Map();
  return {
    cancel(id, ticket) {
      const job = active.get(ticket);
      if (!job || job.id !== id) return { cancelled: false };
      if (!job.readOnly) throw fail('写入已提交执行，无法安全取消，请等待返回。');
      job.stop();
      return { cancelled: true };
    },
    async close() {
      for (const job of active.values()) if (job.readOnly) job.stop();
      await Promise.allSettled([...active.values()].map(job => job.pending));
    },
    async run(connection, sql, readOnly, ticket = randomUUID()) {
      if (typeof ticket !== 'string' || !/^[a-f0-9-]{32,64}$/i.test(ticket) || active.has(ticket)) throw fail('查询标识无效或正在使用。');
      if (active.size >= 4) throw fail('SQLite 正在执行其他查询，请稍后再试。', 429);
      const start = Date.now();
      let child, cancelled = false;
      const pending = new Promise((resolve, reject) => {
        child = execFile(process.execPath, ['-e', program], {
          env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
          timeout: 15000, killSignal: 'SIGKILL', maxBuffer: budget, windowsHide: true,
        }, (error, stdout) => {
          if (cancelled) return reject(fail('已取消 SQLite 查询。', 499));
          if (error?.killed) return reject(fail('SQLite 执行超时。' + (readOnly ? '请缩小查询范围。' : '请先核对写入状态。'), 504));
          if (error) return reject(fail('SQLite 执行失败，请检查数据库路径、权限与可用内存。'));
          try {
            const result = JSON.parse(stdout);
            if (result.error) return reject(fail(result.error));
            resolve({ ...result, elapsedMs: Date.now() - start });
          } catch { reject(fail('SQLite 结果读取失败。')); }
        });
        // Process exit reports startup and early pipe failures via the callback.
        child.stdin.on('error', () => {});
        child.stdin.end(JSON.stringify({ filePath: connection.filePath, sql, readOnly, budget }));
      });
      active.set(ticket, {
        id: connection.id, readOnly, pending,
        stop() { cancelled = true; child.kill('SIGKILL'); },
      });
      try {
        return await pending;
      } finally {
        active.delete(ticket);
      }
    },
  };
}
