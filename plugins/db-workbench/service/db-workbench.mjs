import net from 'node:net';
import tls from 'node:tls';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sqliteQueries } from './sqlite-query.mjs';
import { detailBatch, tableDetails } from './schema-details.mjs';
import { parsePgCsv, parseMysqlRows, queryPreview } from './sql-rows.mjs';
import { createRespReader, redisBudget } from './resp.mjs';
import { atomicJsonUpdates } from 'devkit:service';

const execFileAsync = promisify(execFile);
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

// ── Minimal Pure-Node Redis RESP2 Client ────────────────────────────────────

function encodeResp(args) {
  let out = `*${args.length}\r\n`;
  for (const arg of args) {
    const str = String(arg);
    out += `$${Buffer.byteLength(str)}\r\n${str}\r\n`;
  }
  return out;
}

async function redisExec(profile, commands, timeoutMs = 6000) {
  const host = profile.host || '127.0.0.1';
  const port = Number(profile.port) || 6379;
  const socket = profile.tls
    ? tls.connect({ host, port, rejectUnauthorized: false })
    : net.createConnection({ host, port });

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.destroy();
      reject(fail('Redis 连接或执行超时。', 504));
    }, timeoutMs);
    const parse = createRespReader();
    const results = [];
    const queue = [];
    if (profile.password) {
      queue.push(profile.username ? ['AUTH', profile.username, profile.password] : ['AUTH', profile.password]);
    }
    if (Number.isInteger(profile.db) && profile.db > 0) queue.push(['SELECT', String(profile.db)]);
    const prefixCount = queue.length;
    queue.push(...commands);

    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (err) reject(err);
      else resolve(val);
    };

    socket.once('error', (err) => finish(fail(`Redis 连接失败：${err.message}`, 502)));
    socket.once('end', () => finish(fail('Redis 连接提前关闭，请检查端口、TLS 设置或服务端状态。', 502)));
    socket.once('close', () => finish(fail('Redis 连接已意外断开。', 502)));
    socket.once('connect', () => {
      for (const cmd of queue) socket.write(encodeResp(cmd));
    });
    socket.on('data', (chunk) => {
      try {
        parse(chunk, results, queue.length);
        if (results.length === queue.length) finish(null, results.slice(prefixCount));
      } catch (err) {
        finish(err);
      }
    });
  });
}

function stripSqlLiteralsAndComments(sql) {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];
    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') i++;
      out += ' ';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
      i += 2;
      out += ' ';
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      i++;
      while (i < sql.length) {
        if (sql[i] === quote) {
          if (sql[i + 1] === quote) { i += 2; continue; }
          i++;
          break;
        }
        if (sql[i] === '\\' && quote !== '"') { i += 2; continue; }
        i++;
      }
      out += ' ';
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

export function isReadOnlySql(sql) {
  if (/\/\*(?:!|M!)/i.test(String(sql || ''))) return false;
  const cleaned = stripSqlLiteralsAndComments(String(sql || '')).trim();
  if (!cleaned) return false;
  if (cleaned.replace(/;\s*$/, '').includes(';')) return false;
  if (/^PRAGMA\b/i.test(cleaned)) {
    // Some SQLite PRAGMAs also accept assignment through parentheses.
    return !cleaned.includes('=') &&
      /^PRAGMA\s+(?:\w+\.)?(?:(?:table_info|table_xinfo|index_info|index_xinfo|index_list|foreign_key_list|foreign_key_check|integrity_check|quick_check)(?:\s*\([^)]*\))?|database_list|table_list|compile_options|collation_list|function_list|module_list|pragma_list|user_version|schema_version|page_count|page_size|encoding|foreign_keys|journal_mode|query_only|data_version)\s*;?$/i.test(cleaned);
  }
  if (!/^(?:SELECT|EXPLAIN|SHOW|DESCRIBE|DESC|WITH)\b/i.test(cleaned)) return false;
  // Strip function calls like REPLACE(...) so SQL string functions don't trigger write keyword detection.
  const withoutFuncCalls = cleaned.replace(/\bREPLACE\s*\(/gi, 'FUNC(');
  return !/\b(?:INTO|NEXTVAL|SETVAL|LOAD_EXTENSION|PG_TERMINATE_BACKEND|PG_CANCEL_BACKEND)\b/i.test(withoutFuncCalls) &&
    !/\b(?:INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|REPLACE|GRANT|REVOKE|ATTACH|DETACH|VACUUM|MERGE|CALL|DO|COPY)\b/i.test(withoutFuncCalls);
}

// Server-side functions can modify data. Require review for calls we cannot
// classify, even inside a SELECT, and keep ordinary reads in read-only mode.
function needsSqlReview(conn, sql) {
  if (!isReadOnlySql(sql)) return true;
  if (conn.engine === 'sqlite') return false;
  const plain = stripSqlLiteralsAndComments(sql);
  const known = /^(?:IN|EXISTS|AS|OVER|DISTINCT|SELECT|FROM|WHERE|AND|OR|NOT|VALUES|COUNT|SUM|AVG|MIN|MAX|CAST|COALESCE|NULLIF|LOWER|UPPER|ROUND|ABS|LENGTH|TRIM|SUBSTR|SUBSTRING|CONCAT|REPLACE|NOW|DATE|TIME|CURRENT_TIMESTAMP)$/i;
  return /["`]\s*\(|\.\s*\w+\s*\(/.test(sql) ||
    Array.from(plain.matchAll(/([a-z_][a-z_0-9$]*)\s*\(/gi)).some(match => !known.test(match[1]));
}

function sqlCli(profile, args, timeout = 8000) {
  const env = { ...process.env };
  if (profile.engine === 'postgresql') {
    env.PGPASSWORD = profile.password || '';
    return execFileAsync('psql', ['-X', '-w', '-q', '--csv', '-v', 'ON_ERROR_STOP=1',
      '-h', profile.host, '-p', String(profile.port), '-U', profile.username || 'postgres',
      '-d', profile.database || 'postgres', ...args], { env, timeout, maxBuffer: 4 * 1024 * 1024, windowsHide: true });
  }
  env.MYSQL_PWD = profile.password || '';
  return execFileAsync('mysql', ['--no-defaults', '--protocol=TCP', '--binary-mode', '--default-character-set=utf8mb4',
    '-h', profile.host, '-P', String(profile.port), '-u', profile.username || 'root',
    ...(profile.database ? ['--database=' + profile.database] : []), '-B', ...args],
  { env, timeout, maxBuffer: 4 * 1024 * 1024, windowsHide: true });
}

function cliError(error, engine, action) {
  const name = engine === 'postgresql' ? 'PostgreSQL' : 'MySQL';
  if (error.code === 'ENOENT') return fail('当前主机未安装 ' + (engine === 'postgresql' ? 'psql' : 'mysql') + ' 客户端。');
  if (error.killed) return fail(name + action + '超时。', 504);
  return fail(name + action + '失败：' + (error.stderr?.trim() || '请检查连接、凭据和数据库权限。'));
}

const redisReadCommands = new Set(['PING', 'INFO', 'DBSIZE', 'SCAN', 'TYPE', 'TTL', 'PTTL', 'GET', 'MGET', 'STRLEN', 'HGETALL', 'HSCAN', 'SSCAN', 'HGET', 'HLEN', 'LRANGE', 'LLEN', 'SMEMBERS', 'SCARD', 'ZRANGE', 'ZCARD', 'EXISTS']);

export async function createDbWorkbench(directory) {
  const folder = path.join(directory, 'db-workbench');
  const file = path.join(folder, 'state.json');
  await mkdir(folder, { recursive: true });
  const state = { connections: [], savedQueries: [] };
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'));
    if (Array.isArray(parsed.connections)) state.connections = parsed.connections;
    if (Array.isArray(parsed.savedQueries)) state.savedQueries = parsed.savedQueries;
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  const updates = atomicJsonUpdates(file, state);
  const sqlite = sqliteQueries();
  // One-use confirmations are scoped to this manager, connection revision and
  // exact editor content. Do not keep a second copy of potentially sensitive SQL.
  const reviews = new Map();
  function checkReview(conn, payload, prepare, needsReview, operation) {
    if (payload.updatedAt !== undefined && payload.updatedAt !== conn.updatedAt) {
      throw fail('连接档案已变化，未提交。请刷新后核对目标。', 409);
    }
    if (!needsReview && !payload.confirmation) return prepare ? { readOnly: true } : null;
    const fingerprint = createHash('sha256').update(JSON.stringify([conn.id, conn.updatedAt, payload.sql])).digest('hex');
    if (prepare) {
      if (payload.updatedAt !== conn.updatedAt) throw fail('请刷新后核对连接档案。', 409);
      const confirmation = randomUUID();
      while (reviews.size >= 64) reviews.delete(reviews.keys().next().value);
      reviews.set(confirmation, { fingerprint, expires: Date.now() + 120_000 });
      return { readOnly: false, operation, confirmation };
    }
    const reviewed = reviews.get(payload.confirmation);
    reviews.delete(payload.confirmation);
    if (!needsReview || !reviewed || reviewed.fingerprint !== fingerprint || reviewed.expires <= Date.now()) {
      throw fail('本次写入尚未确认、目标或语句已变化，或确认已过期。请重新核对。', 409);
    }
    return null;
  }

  function publicConnection(c) {
    return {
      id: c.id,
      name: c.name,
      engine: c.engine,
      host: c.host || '',
      port: c.port || 0,
      username: c.username || '',
      database: c.database || '',
      filePath: c.filePath || '',
      db: c.db || 0,
      tls: !!c.tls,
      project: c.project || '',
      readOnly: c.readOnly !== false,
      hasPassword: !!c.password,
      updatedAt: c.updatedAt,
    };
  }

  function findConnection(id) {
    const conn = state.connections.find((c) => c.id === id);
    if (!conn) throw fail('未找到指定的数据库连接档案。', 404);
    return conn;
  }

  return {
    async request(action, payload = {}, access = { edit: true, query: true, write: true }) {
      access.authorize?.();
      if (action === 'get') {
        return {
          connections: state.connections.map(publicConnection),
          savedQueries: state.savedQueries,
        };
      }
      if (action === 'save-connection') {
        await updates.update(draft => {
          access.authorize?.();
          if (!access.edit) throw fail('未授予数据库连接编辑权限。', 403);
          const engine = payload.engine;
          if (!['redis', 'sqlite', 'mysql', 'postgresql'].includes(engine)) throw fail('仅支持 Redis、SQLite、MySQL 或 PostgreSQL。');
          const name = String(payload.name || '').trim().slice(0, 80);
          if (!name) throw fail('请填写连接名称。');
          const existing = payload.id ? draft.connections.find((c) => c.id === payload.id) : null;
          const record = {
            id: existing?.id || randomUUID(),
            name,
            engine,
            host: String(payload.host || (engine === 'sqlite' ? '' : '127.0.0.1')).trim().slice(0, 200),
            port: Number(payload.port) || (engine === 'redis' ? 6379 : engine === 'mysql' ? 3306 : engine === 'postgresql' ? 5432 : 0),
            username: String(payload.username || '').trim().slice(0, 120),
            password: payload.clearPassword === true ? '' : payload.password !== undefined && payload.password !== '' ? String(payload.password) : (existing?.password || ''),
            database: String(payload.database || '').trim().slice(0, 120),
            filePath: String(payload.filePath || '').trim().slice(0, 500),
            db: Math.max(0, Math.min(15, Number.parseInt(payload.db, 10) || 0)),
            tls: payload.tls === true,
            project: String(payload.project || '').trim().slice(0, 80),
            readOnly: payload.readOnly !== false,
            updatedAt: new Date(Math.max(Date.now(), (Date.parse(existing?.updatedAt) || 0) + 1)).toISOString(),
          };
          if (engine === 'sqlite' && !record.filePath) throw fail('SQLite 连接请填写数据库文件路径。');
          if (existing) Object.assign(existing, record);
          else draft.connections.unshift(record);
        });
        return { connections: state.connections.map(publicConnection), savedQueries: state.savedQueries };
      }
      if (action === 'remove-connection') {
        await updates.update(draft => {
          access.authorize?.();
          if (!access.edit) throw fail('未授予数据库连接编辑权限。', 403);
          draft.connections = draft.connections.filter((c) => c.id !== payload.id);
        });
        return { connections: state.connections.map(publicConnection), savedQueries: state.savedQueries };
      }
      if (action === 'save-query') {
        await updates.update(draft => {
          access.authorize?.();
          if (!access.edit) throw fail('未授予保存查询权限。', 403);
          const title = String(payload.title || '').trim().slice(0, 80);
          const sql = String(payload.sql || '').slice(0, 50_000);
          if (!title || !sql.trim()) throw fail('请填写查询标题与内容。');
          const existing = payload.id ? draft.savedQueries.find((q) => q.id === payload.id) : null;
          const item = { id: existing?.id || randomUUID(), title, connectionId: payload.connectionId || '', sql, updatedAt: new Date().toISOString() };
          if (existing) Object.assign(existing, item);
          else draft.savedQueries.unshift(item);
        });
        return { savedQueries: state.savedQueries };
      }
      if (action === 'remove-query') {
        await updates.update(draft => {
          access.authorize?.();
          if (!access.edit) throw fail('未授予删除查询权限。', 403);
          draft.savedQueries = draft.savedQueries.filter((q) => q.id !== payload.id);
        });
        return { savedQueries: state.savedQueries };
      }
      if (action === 'test') {
        if (!access.query) throw fail('未授予数据库查询与探测权限。', 403);
        const conn = findConnection(payload.id);
        const start = Date.now();
        if (conn.engine === 'redis') {
          const [pong, dbsize] = await redisExec(conn, [['PING'], ['DBSIZE']]);
          return { ok: true, latencyMs: Date.now() - start, detail: `Redis ${pong} · 当前库约 ${dbsize} 个 Key` };
        }
        if (conn.engine === 'sqlite') {
          const db = new DatabaseSync(conn.filePath, { readOnly: true });
          try {
            const count = db.prepare("SELECT count(*) AS c FROM sqlite_master WHERE type='table'").get();
            return { ok: true, latencyMs: Date.now() - start, detail: `SQLite 连接正常 · 共 ${count.c} 张表` };
          } finally { db.close(); }
        }
        try {
          await sqlCli(conn, [conn.engine === 'postgresql' ? '-c' : '-e', 'SELECT 1']);
          return { ok: true, latencyMs: Date.now() - start, detail: '数据库身份验证和查询通过' };
        } catch (error) { throw cliError(error, conn.engine, '连接测试'); }
      }
      if (action === 'schema') {
        if (!access.query) throw fail('未授予数据库浏览权限。', 403);
        const conn = findConnection(payload.id);
        if (conn.engine === 'redis') {
          const pattern = String(payload.pattern || '*').trim() || '*';
          let cursor = /^\d{1,20}$/.test(String(payload.cursor || '')) ? String(payload.cursor) : '0';
          const found = new Set(), deadline = Date.now() + 4000;
          const scanPage = () => ['SCAN', cursor, 'MATCH', pattern, 'COUNT', '150'];
          const [dbsize, first] = await redisExec(conn, [['DBSIZE'],scanPage()]);
          for (let iteration = 0; iteration < 12 && found.size < 150 && Date.now() < deadline; iteration++) {
            const scan = iteration === 0 ? first : (await redisExec(conn, [scanPage()]))[0];
            cursor = String(scan?.[0] || '0');
            for (const key of scan?.[1] || []) found.add(key);
            if (cursor === '0') break;
          }
          const keys = [...found];
          let typed = [];
          if (keys.length) {
            const cmds = keys.flatMap((k) => [['TYPE', k], ['TTL', k]]);
            const meta = await redisExec(conn, cmds);
            typed = keys.map((k, i) => ({ key: k, type: String(meta[i * 2] || 'unknown'), ttl: Number(meta[i * 2 + 1]) }));
          }
          return { engine: 'redis', dbsize, cursor, keys: typed };
        }
        if (conn.engine === 'sqlite') {
          const db = new DatabaseSync(conn.filePath, { readOnly: true });
          try {
            const fields = payload.summary ? 'name, type' : 'name, type, sql';
            const tables = db.prepare("SELECT " + fields + " FROM sqlite_master WHERE type IN ('table','view') ORDER BY type, name").all();
            return { engine: 'sqlite', tables, detailBatch };
          } finally { db.close(); }
        }
        try {
          if (conn.engine === 'postgresql') {
            const { stdout } = await sqlCli(conn, ['-t', '-c', "SELECT table_schema, table_name, table_type FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY 1,2 LIMIT 200"]);
            const tables = parsePgCsv(stdout).rows.map(([schema, table, type]) => ({ schema, table, name: schema + '.' + table, type }));
            return { engine: conn.engine, tables, detailBatch };
          }
          const { stdout } = await sqlCli(conn, ['-N', '-e', 'SHOW FULL TABLES']);
          const tables = parseMysqlRows(stdout).rows.map(([name, type]) => ({ name, type: type || 'BASE TABLE' }));
          return { engine: conn.engine, tables, detailBatch };
        } catch (error) { throw cliError(error, conn.engine, '结构读取'); }
      }
      if (action === 'table-details') {
        if (!access.query) throw fail('未授予数据库浏览权限。', 403);
        const conn = findConnection(payload.id);
        return tableDetails(conn, payload, async (profile, args) => {
          try { return await sqlCli(profile, args); }
          catch (error) { throw cliError(error, conn.engine, '表结构读取'); }
        }, access.ensureCurrentSession);
      }
      if (action === 'redis-get') {
        if (!access.query) throw fail('未授予读取权限。', 403);
        const conn = findConnection(payload.id);
        const key = String(payload.key || '');
        if (!key) throw fail('请指定 Key 名称。');
        const [type, ttl] = await redisExec(conn, [['TYPE', key], ['TTL', key]]);
        const cursor = /^\d{1,20}$/.test(String(payload.cursor)) ? String(payload.cursor) : '0';
        let value = null, next;
        if (type === 'string') [value] = await redisExec(conn, [['GET', key]]);
        else if (type === 'hash' || type === 'set') {
          const [[position, raw]] = await redisExec(conn, [[type === 'hash' ? 'HSCAN' : 'SSCAN', key, cursor, 'COUNT', '200']]);
          next = String(position);
          if (type === 'hash') {
            value = Object.create(null);
            for (let i = 0; i < raw.length; i += 2) value[raw[i]] = raw[i + 1];
          } else value = raw;
        } else if (type === 'list' || type === 'zset') {
          const start = Number(cursor);
          if (!Number.isSafeInteger(start + 200)) throw fail('无效的 Redis 分页位置。');
          const sorted = type === 'zset';
          const command = sorted ? ['ZRANGE', key, cursor, start + 200, 'WITHSCORES'] : ['LRANGE', key, cursor, start + 200];
          const [rows] = await redisExec(conn, [command]);
          const max = sorted ? 400 : 200;
          next = rows.length > max ? String(start + 200) : '0';
          value = rows.slice(0, max);
        }
        if (Buffer.byteLength(JSON.stringify(value)) > redisBudget) throw fail('Redis 结果超过 4 MiB，请分批读取。', 413);
        return { key, type, ttl, value, cursor: next };
      }
      if (action === 'query' || action === 'prepare-query') {
        const prepare = action === 'prepare-query';
        access.ensureCurrentSession?.();
        if (!access.query) throw fail('未授予数据库查询权限。', 403);
        const conn = findConnection(payload.id);
        const canWrite = access.write === true && conn.readOnly === false;
        const start = Date.now();

        if (conn.engine === 'redis') {
          const text = String(payload.sql || '').trim();
          const tokens = text.match(/"[^"]*"|'[^']*'|\S+/g)?.map((t) => t.replace(/^(["'])(.*)\1$/, '$2')) || [];
          if (!tokens.length) throw fail('请输入 Redis 命令（如 GET key 或 INFO server）。');
          const cmd = tokens[0].toUpperCase();
          if (!canWrite && !redisReadCommands.has(cmd)) throw fail(`当前连接或权限为只读模式，不允许执行 ${cmd}。`, 403);
          const review = checkReview(conn, payload, prepare, !redisReadCommands.has(cmd), /^[A-Z]{1,40}$/.test(cmd) ? cmd : 'Redis 命令');
          if (review) return review;
          const [res] = await redisExec(conn, [tokens]);
          const value = typeof res === 'object' ? JSON.stringify(res) : String(res ?? '(nil)');
          if (Buffer.byteLength(JSON.stringify(value)) > redisBudget) throw fail('Redis 结果超过 4 MiB，请分批读取。', 413);
          return { elapsedMs: Date.now() - start, columns: ['结果'], rows: [[value]], truncated: false };
        }

        if (!prepare && conn.engine === 'sqlite' && payload.cancel) return sqlite.cancel(conn.id, payload.cancel);
        const sql = String(payload.sql || '').trim();
        if (!sql) throw fail('请输入 SQL 查询语句。');
        const readOnly = !needsSqlReview(conn, sql);
        if (!canWrite && !readOnly) throw fail('当前连接或访客权限仅允许单条只读 SQL（SELECT / PRAGMA / EXPLAIN / SHOW / WITH）。', 403);
        const verb = stripSqlLiteralsAndComments(sql).trim().match(/^[A-Za-z]{1,32}\b/)?.[0].toUpperCase();
        const review = checkReview(conn, payload, prepare, !readOnly, verb || '无法判定的 SQL');
        if (review) return review;
        if (conn.engine === 'sqlite') return sqlite.run(conn, sql, readOnly, payload.ticket);

        try {
          const postgres = conn.engine === 'postgresql';
          const args = postgres
            ? (!readOnly ? ['-c', sql] : ['-c', 'BEGIN READ ONLY', '-c', sql, '-c', 'COMMIT'])
            : ['-e', !readOnly ? sql : 'SET SESSION TRANSACTION READ ONLY; ' + sql];
          const { stdout } = await sqlCli(conn, args, 15000);
          const preview = queryPreview(stdout, postgres);
          return { elapsedMs: Date.now() - start, ...preview };
        } catch (error) { throw cliError(error, conn.engine, '查询'); }
      }
      throw fail('未知的数据库工作台操作。', 404);
    },
    async close() { reviews.clear(); await Promise.all([sqlite.close(), updates.flush()]); },
  };
}
