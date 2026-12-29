import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { serviceFixture } from './host-fixture/service.mjs';
import { createRespReader, redisBudget } from '../plugins/db-workbench/service/resp.mjs';
import { queryPreview, parsePgCsv, parseMysqlRows } from '../plugins/db-workbench/service/sql-rows.mjs';
import { tableDetails } from '../plugins/db-workbench/service/schema-details.mjs';

test('CLI previews count every record while only retaining the header and first 500 rows', () => {
  const large = 'n\n' + '1\n'.repeat(500_000);
  for (const postgres of [false, true]) {
    const result = queryPreview(large, postgres);
    assert.deepEqual(result.columns, ['n']);
    assert.equal(result.rows.length, 500);
    assert.equal(result.total, 500_000);
    assert.equal(result.truncated, true);
    assert.equal(queryPreview('n\n' + '1\n'.repeat(500), postgres).truncated, false);
    assert.deepEqual(queryPreview('', postgres), { columns: [], rows: [], total: 0, truncated: false });
    assert.deepEqual(queryPreview('n\r\n\r\n', postgres).rows, [['']]);
  }
  const csv = '"a""b","x\r\ny",\r\n"1\n2","3""4"\r\n""';
  assert.deepEqual(parsePgCsv(csv, 1), { rows: [['a"b', 'x\r\ny', '']], total: 3 });
  assert.deepEqual(parsePgCsv(csv).rows.at(-1), ['']);
  const mysql = 'a\\nb\tc\\td\\r\\\\\\0\r\n2\n3';
  assert.deepEqual(parseMysqlRows(mysql, 1), { rows: [['a\nb', 'c\td\r\\\0']], total: 3 });
  assert.equal(parseMysqlRows(mysql).rows.length, 3);
});

async function manager(t) {
  const directory = await mkdtemp(join(tmpdir(), 'db-limits-'));
  const { createDbWorkbench } = await serviceFixture('db-workbench');
  const service = await createDbWorkbench(directory);
  t.after(async () => {
    await service.close();
    await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  });
  return { directory, service };
}

test('SQLite batches match single reads, preserve selected order and respect query permission', async t => {
  const { directory, service } = await manager(t);
  const filePath = join(directory, 'tables.db');
  const tables = Array.from({length:8}, (_,i) => ({ table:'items_'+i })).reverse();
  {
    using db = new DatabaseSync(filePath);
    for (const { table } of tables) db.exec('CREATE TABLE '+table+' (a TEXT UNIQUE, b REAL, c REAL AS (b+1))');
  }
  const { connections: [{ id }] } = await service.request('save-connection', { engine: 'sqlite', name: 'local', filePath });
  const list = await service.request('schema', { id, summary:true });
  assert.equal(list.detailBatch, 8);
  assert.ok(list.tables.every(t => !Object.hasOwn(t,'sql')));
  assert.ok((await service.request('schema', { id })).tables.every(t => t.sql));
  const { details } = await service.request('table-details', { id, tables });
  assert.deepEqual(details, await Promise.all(tables.map(t => service.request('table-details',{id,...t}))));
  await assert.rejects(service.request('table-details', {id,tables}, {query:false}), {status:403});
  for (const invalid of [[], [...tables, tables[0]], [null], [{}], [{table:'gone'}]])
    await assert.rejects(service.request('table-details', {id, tables:invalid}));
});

test('PostgreSQL and MySQL use two metadata calls per batch with independent per-table limits', async () => {
  const tables = Array.from({length:8}, (_,i) => ({ table:"t'"+i, schema:'custom' }));
  for (const engine of ['postgresql','mysql']) {
    let calls=0;
    async function cli(conn,args) {
      const sql=args.at(-1);
      calls++;
      const columns=sql.includes('LIMIT 501');
      assert.equal(sql.match(/LIMIT (501|201)/g).length, 8);
      assert.equal(sql.split(' UNION ALL ').length,8);
      assert.ok(!sql.includes("t'0"));
      const separator=engine==='postgresql'?',':'\t';
      return { stdout:tables.flatMap((_,i) => columns ? [[i,1,'col'+i,'TEXT','否','']] : i===6 ? [[6,'idx','是','col6']] : [])
        .map(row=>row.join(separator)).join('\n')+'\n' };
    }
    const {details}=await tableDetails({engine},{tables},cli);
    assert.equal(calls,2);
    assert.equal(details[3].columns[0][0],'col3');
    assert.deepEqual(details[5].indexes,[]);
    assert.deepEqual(details[6].indexes,[['idx','是','col6']]);
    let checks=0;
    await assert.rejects(tableDetails({engine},{tables},cli,()=>{ if(++checks===2)throw Error('revoked'); }),/revoked/);
    assert.equal(calls,3);
  }
});

test('wide PostgreSQL fields preserve embedded delimiters, quoted text, blank cells and preview boundaries', () => {
  const body = 'x'.repeat(3 * 1024 * 1024);
  const line = '"prefix,\r\n""' + body + '""尾",,"",last,';
  const parsed = queryPreview('title,b,c,d,e\r\n' + line + '\r\n' + 'a,,,,\n'.repeat(499) + '"x\nx",,,,', true);
  assert.equal(parsed.total, 501);
  assert.equal(parsed.rows.length, 500);
  assert.deepEqual(parsed.rows[0], ['prefix,\r\n"' + body + '"尾', '', '', 'last', '']);
  assert.deepEqual(parsePgCsv(line).rows, [parsed.rows[0]]);
  assert.deepEqual(parsePgCsv('"",a,,\r\nx', 0), { rows: [], total: 2 });
});

test('SQLite stops at a full row or byte budget, preserves duplicate names and distinguishes exact totals', async t => {
  const { directory, service } = await manager(t);
  const filePath = join(directory, 'items.db');
  {
    using db = new DatabaseSync(filePath);
    db.exec('CREATE TABLE items AS WITH RECURSIVE n(id) AS (VALUES(1) UNION ALL SELECT id+1 FROM n WHERE id<100000) SELECT id FROM n');
  }
  const { connections: [{ id }] } = await service.request('save-connection', { engine: 'sqlite', name: 'local', filePath });
  const query = sql => service.request('query', { id, sql });
  const full = await query('SELECT id FROM items LIMIT 500');
  assert.equal(full.total, 500);
  assert.equal(full.truncated, false);
  const more = await query('SELECT id, id+1 AS id FROM items');
  assert.equal(more.rows.length, 500);
  assert.deepEqual(more.rows.at(-1), ['500', '501']);
  assert.equal(more.limit, 'rows');
  assert.equal(more.total, undefined);
  const large = await query("SELECT printf('%0100000d', id) FROM items");
  assert.equal(large.limit, 'bytes');
  assert.equal(large.total, undefined);
  assert.ok(large.rows.every(([cell]) => cell.length === 100000));
  assert.ok(Buffer.byteLength(JSON.stringify(large)) <= 4 * 1024 * 1024);
  await assert.rejects(query("SELECT printf('%05000000d', 1)"), /单行结果/);
  await assert.rejects(query('SELECT zeroblob(5000000)'), /单行结果/);
  const ticket = randomUUID();
  const running = service.request('query', { id, ticket, sql: 'SELECT sum(a.id * b.id) FROM items a, items b' });
  const stopped = assert.rejects(running, /取消/);
  await new Promise(resolve => setTimeout(resolve, 60));
  await assert.rejects(service.request('query', { id, cancel: ticket }, { query: false }), /权限/);
  assert.deepEqual(await service.request('query', { id, cancel: randomUUID() }), { cancelled: false });
  assert.deepEqual(await service.request('query', { id, cancel: ticket }), { cancelled: true });
  await stopped;
  assert.deepEqual((await query('SELECT 9223372036854775807')).rows, [['9223372036854775807']]);
});

test('RESP reader accepts nested arrays and split UTF-8 data and rejects excessive responses', () => {
  const read = createRespReader();
  const responses = [];
  const message = '+OK\r\n*3\r\n$3\r\n好\r\n*2\r\n:1\r\n$-1\r\n*0\r\n';
  for (const byte of Buffer.from(message)) read(Buffer.from([byte]), responses, 2);
  assert.deepEqual(responses, ['OK', ['好', [1, null], []]]);
  assert.throws(() => createRespReader()(Buffer.from('$' + (redisBudget + 1) + '\r\n'), [], 1), /过大/);
  assert.throws(() => createRespReader()(Buffer.alloc(redisBudget + 1), [], 1), /过大/);
  assert.throws(() => createRespReader()(Buffer.from('*1\r\n'.repeat(40)), [], 1), /过大/);
});

test('Redis hash and set browsing uses the returned cursor, including an empty first batch', async t => {
  const { service } = await manager(t);
  let type = 'hash';
  const scans = [];
  await using server = createServer(socket => {
    socket.on('error', () => {});
    socket.on('data', chunk => {
      const command = chunk.toString('utf8');
      if (command.includes('TYPE')) socket.write('+' + type + '\r\n');
      if (command.includes('TTL')) socket.write(':20\r\n');
      if (command.includes('SCAN')) {
        scans.push(command);
        socket.write(command.includes('\r\n42\r\n')
          ? '*2\r\n$1\r\n0\r\n*2\r\n+a\r\n+b\r\n'
          : '*2\r\n$2\r\n42\r\n*0\r\n');
      }
    });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { connections: [{ id }] } = await service.request('save-connection', {
    engine: 'redis', host: '127.0.0.1', name: 'local', port: server.address().port,
  });
  for (type of ['hash', 'set']) {
    const { cursor } = await service.request('redis-get', { id, key: 'things' });
    assert.equal(cursor, '42');
    const last = await service.request('redis-get', { id, key: 'things', cursor });
    assert.equal(last.cursor, '0');
    assert.deepEqual(JSON.parse(JSON.stringify(last.value)), type === 'hash' ? { a: 'b' } : ['a', 'b']);
    assert.match(scans.at(-1), type === 'hash' ? /HSCAN/ : /SSCAN/);
  }
});

test('database write review is single-use, bound to SQL and connection, and rechecks grants before execution', async t => {
  const { directory, service } = await manager(t);
  const filePath = join(directory, 'review.db');
  // Dispose before manager's cleanup hook unlinks review.db on Windows.
  using db = new DatabaseSync(filePath);
  db.exec('CREATE TABLE items(id INTEGER)');
  const { connections: [conn] } = await service.request('save-connection', { name: 'sandbox', engine: 'sqlite', filePath, readOnly: false });
  const payload = { id: conn.id, updatedAt: conn.updatedAt, sql: 'INSERT INTO items VALUES (1)' };
  const prepare = (sql = payload.sql) => service.request('prepare-query', { ...payload, sql });
  const count = () => db.prepare('SELECT count(*) AS n FROM items').get().n;
  assert.deepEqual(await prepare('SELECT count(*) FROM items'), { readOnly: true });
  assert.equal((await prepare('PRAGMA user_version(2)')).readOnly, false);
  assert.equal((await prepare('PRAGMA table_info(items)')).readOnly, true);
  await assert.rejects(service.request('query', payload), { status: 409 });
  const { confirmation, operation } = await prepare();
  assert.equal(operation, 'INSERT');
  await assert.rejects(service.request('query', { ...payload, sql: 'DELETE FROM items', confirmation }), { status: 409 });
  await assert.rejects(service.request('query', { ...payload, confirmation }), { status: 409 });
  const denied = await prepare();
  await assert.rejects(service.request('query', { ...payload, ...denied }, { query: true, write: false }), { status: 403 });
  await assert.rejects(service.request('query', { ...payload, ...denied }, { query: true, write: true,
    ensureCurrentSession() { throw Error('revoked'); } }), /revoked/);
  assert.equal(count(), 0);
  const valid = { ...payload, ...await prepare() };
  const first = service.request('query', valid);
  await assert.rejects(service.request('query', valid), { status: 409 });
  assert.equal((await first).rows[0][0], '1');
  assert.equal(count(), 1);
  const stale = { ...payload, ...await prepare() };
  await service.request('save-connection', { ...conn, name: 'changed target' });
  await assert.rejects(service.request('query', stale), { status: 409 });
  assert.equal(count(), 1);
});

test('Redis writes and unknown server-side SQL functions require explicit review without connecting', async t => {
  const { service } = await manager(t);
  for (const [engine, read, change] of [['redis', 'GET data', 'SET data pending'], ['postgresql', 'SELECT count(*) FROM items', 'SELECT my_task()']]) {
    const { connections: [conn] } = await service.request('save-connection', { engine, name: engine, readOnly: false });
    const target = { id: conn.id, updatedAt: conn.updatedAt };
    assert.deepEqual(await service.request('prepare-query', { ...target, sql: read }), { readOnly: true });
    const plan = await service.request('prepare-query', { ...target, sql: change });
    assert.equal(plan.readOnly, false);
    assert.ok(plan.confirmation);
    await assert.rejects(service.request('query', { ...target, sql: change }), { status: 409 });
    await assert.rejects(service.request('query', { ...target, sql: change, ...plan }, { query: true, write: false }), { status: 403 });
  }
});
