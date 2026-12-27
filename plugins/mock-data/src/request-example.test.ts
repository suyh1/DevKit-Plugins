import { expect, it } from 'vitest';
import { exampleRequest } from './request-example';

it('keeps ordered query values and encodes path segments', () => {
  expect(
    exampleRequest('GET', '/shop/:id/{page}', [
      { source: 'path', key: 'id', value: 'A/B' },
      { source: 'query', key: 'state', value: 'a b' },
      { source: 'query', key: 'state', value: 'x&y' },
    ]),
  ).toBe('GET /shop/A%2FB/1?state=a+b&state=x%26y');
});
it('builds a nested body and respects protected headers in drafts', () => {
  const req = exampleRequest('POST', '/cart', [
    { source: 'body', key: 'order.id', value: 'one' },
    { source: 'body', key: '__proto__.demo', value: 'sample' },
    { source: 'header', key: 'X-Env', value: 'dev\nTest: yes' },
    { source: 'header', key: 'Authorization', value: 'never' },
  ]);
  expect(req.split('\n\n')[0]).toBe('POST /cart\nX-Env: dev Test: yes\nContent-Type: application/json');
  expect(JSON.parse(req.split('\n\n')[1]).order.id).toBe('one');
  expect(Object.hasOwn({}, 'demo')).toBe(false);
});
