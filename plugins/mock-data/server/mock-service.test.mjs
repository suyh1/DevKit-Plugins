import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createMockService } from './mock-service.mjs';

test('Mock response panel omits calls, stable polls collapse and mutable dataset size refreshes', async () => {
  let row = {id:'a', published:true, method:'GET', path:'/x', key:'a'.repeat(48), revision:1, records:[1]};
  const service = createMockService(() => [row], () => assert.fail('Should not mutate'));
  const read = options => service.request({rows:[row], action:'read', input:{id:'a', ...options}});
  const first = await read({sync:true});
  assert.equal(first.route.size, 1);
  assert.ok(!('history' in first));
  assert.deepEqual(await read({sync:true, version:first.version}), {version:first.version});
  row = {...row, records:[1,2]};
  assert.equal((await read({sync:true, version:first.version})).route.size, 2);
  const calls = await read({sync:true, calls:true});
  assert.deepEqual(calls.history, []);
  const req = { method:'PUT', headers:{} };
  await assert.rejects(service.serve(req, {setHeader(){}}, new URL('http://localhost/mock/'+row.key+'/x'), () => true), {status:405});
  const latest = await read({sync:true, calls:true, version:calls.version});
  assert.equal(latest.history[0].status,405);
  assert.equal((await read({})).history.length,1);
  assert.deepEqual(await read({sync:true,calls:true,version:latest.version}), {version:latest.version});
});
