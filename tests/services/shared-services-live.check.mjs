import { fixture as serviceFixture, serviceTest } from './service-fixture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
const { createDbWorkbench } = await serviceFixture('db-workbench');
const { createContainersManager } = await serviceFixture('containers');

const enabled = process.env.DEVKIT_LIVE_SERVICES === '1';
const exec = promisify(execFile);

// Only the disposable service containers in shared-services.yml may host test DDL.
// The plugin connection is read-only. Setup and teardown use separate CLI sessions.
for (const [engine, port] of [['mysql', 3306], ['postgresql', 5432]]) {
  serviceTest(`${engine} reads live column and index metadata without disclosing rows or credentials`,
    { skip: !enabled || process.env.GITHUB_ACTIONS !== 'true' }, async t => {
      assert.equal(process.env.GITHUB_JOB, 'connections');
      assert.ok(process.env.GITHUB_WORKFLOW_REF?.includes('/.github/workflows/shared-services.yml@'));
      const password = process.env.DEVKIT_DB_TEST_PASSWORD;
      assert.ok(password, 'The disposable database password is required');
      const { snapshot } = await import('../../plugins/db-workbench/src/schema-diff.ts');
      const pg = engine === 'postgresql';
      const host = '127.0.0.1', database = 'devkit', username = 'devkit';
      const cli = sql => exec(pg ? 'psql' : 'mysql', pg
        ? ['-X', '-w', '-q', '-v', 'ON_ERROR_STOP=1', '-h', host, '-p', String(port), '-U', username, '-d', database, '-c', sql]
        : ['--no-defaults', '--protocol=TCP', '-h', host, '-P', String(port), '-u', username, '--database=' + database, '-e', sql],
      { env: { PATH: process.env.PATH, [pg ? 'PGPASSWORD' : 'MYSQL_PWD']: password }, timeout: 10000 });
      const suffix = randomUUID().replaceAll('-', '');
      const table = 'dk_t_' + suffix, unique = 'dk_u_' + suffix, plain = 'dk_i_' + suffix;
      const schema = pg ? 'public' : '';
      const target = pg ? 'public.' + table : table;
      const value = 'row_' + suffix;
      const directory = await mkdtemp(path.join(tmpdir(), 'devkit-db-schema-'));
      t.after(() => rm(directory, { recursive: true, force: true }));
      const db = await createDbWorkbench(directory);
      const read = { edit: false, query: true, write: false };
      try {
        const { connections: [connection] } = await db.request('save-connection',
          { engine, host, port, database, username, password, name: engine, readOnly: true });
        assert.equal(connection.readOnly, true);
        assert.equal(connection.hasPassword, true);
        assert.equal(Object.hasOwn(connection, 'password'), false);
        assert.ok(!JSON.stringify(await db.request('get', {}, read)).includes(password));
        const { id } = connection;
        const request = { id, table, schema };
        const capture = details => snapshot({ version: 1, engine, database, state: 'complete',
          captured: new Date().toISOString(), tables: [{ name: table, schema, ...details }] });
        await cli(`CREATE TABLE ${target} (sort_id INTEGER NOT NULL DEFAULT 7,
          amount DECIMAL(9,2) NULL, label VARCHAR(80) NOT NULL DEFAULT 'pending,review')`);
        try {
          await cli(`CREATE UNIQUE INDEX ${unique} ON ${target} (label, sort_id)`);
          await cli(`CREATE INDEX ${plain} ON ${target} (sort_id, label)`);
          await cli(`INSERT INTO ${target} (label) VALUES ('${value}')`);
          const { tables } = await db.request('schema', { id }, read);
          assert.ok(tables.some(item => item.name === target));
          const details = await db.request('table-details', request, read);
          const batch = await db.request('table-details', { id, tables: [{ table: 'missing_' + suffix, schema }, { table, schema }] }, read);
          assert.deepEqual(batch.details, [{columns:[], indexes:[]}, details]);
          const raw = JSON.stringify(details);
          assert.ok(!raw.includes(value) && !raw.includes(password) && !raw.includes(host));
          assert.deepEqual(Object.keys(details).sort(), ['columns', 'indexes']);
          const [result] = capture(details).tables;
          assert.deepEqual(result.columns.map(row => row.slice(0, 3)), [
            ['sort_id', pg ? 'integer' : 'int', '是'],
            ['amount', pg ? 'numeric(9,2)' : 'decimal(9,2)', '否'],
            ['label', pg ? 'character varying(80)' : 'varchar(80)', '是'],
          ]);
          assert.equal(result.columns[0][3], '7');
          assert.match(result.columns[2][3], pg ? /^'pending,review'(?:::character varying(?:\(80\))?)?$/ : /^pending,review$/);
          assert.equal(result.indexes.length, 2);
          for (const [name, flag, order] of [[unique, '是', 'label,sort_id'], [plain, '否', 'sort_id,label']]) {
            const index = result.indexes.find(row => row[0] === name);
            assert.equal(index?.[1], flag);
            // PostgreSQL returns CREATE INDEX text, MySQL returns ordered column names.
            const columns = pg ? /\(([^()]+)\)$/.exec(index[2])?.[1] : index[2];
            assert.equal(columns?.replaceAll(' ', ''), order);
          }
          for (const action of ['schema', 'table-details']) {
            await assert.rejects(db.request(action, request, { ...read, query: false }), { status: 403 });
          }
        } finally {
          // This block is entered only after CREATE TABLE succeeds. Its indexes drop with it.
          await cli('DROP TABLE ' + target);
        }
        const missing = await db.request('table-details', request, read);
        assert.ok(!missing.columns.some(row => row[0]));
        assert.deepEqual(missing.indexes, []);
        assert.throws(() => capture(missing), /字段/);
      } finally { await db.close(); }
    });
}

serviceTest('Redis, MySQL and PostgreSQL accept queries after correcting an unreachable connection', {skip:!enabled}, async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'devkit-db-live-'));
  const db = await createDbWorkbench(directory);
  try {
    const read = {edit:false, query:true, write:false};
    for (const [engine, port] of [['redis',6379], ['mysql',3306], ['postgresql',5432]]) {
      const profile = {engine, name:engine, host:'127.0.0.1', port:1, readOnly:true,
        ...(engine === 'redis' ? {} : {database:'devkit', username:'devkit', password:process.env.DEVKIT_DB_TEST_PASSWORD})};
      const {connections} = await db.request('save-connection', profile);
      const {id} = connections.find(connection => connection.name === engine);
      await assert.rejects(db.request('test', {id}, read));
      await db.request('save-connection', {...profile,id,port});
      assert.ok((await db.request('test', {id}, read)).ok);
      const schema = await db.request('schema', {id}, read);
      assert.equal(schema.engine,engine);
      const result = await db.request('query', {id,sql:engine === 'redis' ? 'PING' : 'SELECT 42 AS answer'}, read);
      assert.match(JSON.stringify(result.rows),engine === 'redis' ? /PONG/ : /42/);
    }
  } finally { await db.close(); await rm(directory,{recursive:true,force:true}); }
});

serviceTest('Compose validates a repaired file and starts, serves, restarts and stops a real Nginx container', {skip:!enabled}, async () => {
  // Check the runner's CLI independently before testing invalid YAML. A missing
  // Compose installation must never count as rejection of the broken file.
  const {stdout: version} = await exec('docker',['compose','version'],{timeout:15000});
  assert.ok(version.trim(), 'Docker Compose must be available on this runner');
  const directory = await mkdtemp(path.join(tmpdir(), 'devkit-compose-live-'));
  const containers = await createContainersManager(directory);
  let started = false, id;
  const compose = op => containers.request('compose-action',{id,op});
  try {
    const saved = await containers.request('save-project',{name:'Live',directory,file:'compose.yml'});
    id = saved.projects[0].id;
    await containers.request('save-compose',{id,content:'services: ['});
    await assert.rejects(compose('config'), error =>
      Number.isInteger(error.code) && error.code !== 0 && /ya?ml|pars|line|expected/i.test(error.stderr));
    const content = 'name: devkit-' + randomUUID() + '\nservices:\n  web:\n    image: nginx:stable-alpine\n    ports:\n      - "127.0.0.1::80"\n';
    await containers.request('save-compose',{id,content});
    assert.equal((await containers.request('read-compose',{id})).content,content);
    await compose('config'); started = true;
    await compose('up');
    for (const restart of [false,true]) {
      if (restart) await compose('restart');
      const {stdout} = await exec('docker',['compose','-f',path.join(directory,'compose.yml'),'port','web','80']);
      const endpoint = 'http://' + stdout.trim();
      let ready = false;
      for (let i = 0; i < 30 && !ready; i++) {
        ready = await fetch(endpoint).then(async res => res.ok && /nginx/i.test(await res.text())).catch(() => false);
        if (!ready) await new Promise(resolve => setTimeout(resolve,200));
      }
      assert.ok(ready,'Nginx serves its page through the published loopback port');
    }
  } finally {
    try { if (started) await compose('down'); }
    finally { await containers.close(); await rm(directory,{recursive:true,force:true}); }
  }
});
