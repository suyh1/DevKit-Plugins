import { expect, it } from 'vitest';
import { groupContainers, matchesStatus, type ContainerRow } from './ComposeCards';

const item = {
  id: 'api',
  name: 'test',
  image: 'api',
  ports: '',
  state: 'running',
  status: 'Up',
  created: '',
  compose: { ids: ['stack'], service: 'web' },
} satisfies ContainerRow;
it('routes by registration, never by instance name or service', () => {
  const second = { ...item, id: 'second', compose: { ...item.compose, ids: ['sibling'] } };
  const rows = groupContainers([item, second, { ...item, id: 'third', compose: undefined }]);
  expect(rows.get('stack')).toEqual([item]);
  expect(rows.get('sibling')).toEqual([second]);
});
it('keeps an unhealthy runtime distinct from an unavailable project', () => {
  expect(matchesStatus('ok', [item])).toBe(true);
  expect(matchesStatus('ok', [])).toBe(false);
  expect(matchesStatus('none', [])).toBe(true);
  expect(matchesStatus('attention', [item, { ...item, status: 'Up (unhealthy)' }])).toBe(true);
  expect(matchesStatus('attention', [{ ...item, state: 'exited' }])).toBe(true);
});
