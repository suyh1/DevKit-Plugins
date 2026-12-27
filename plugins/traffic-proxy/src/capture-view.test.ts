import { expect, it } from 'vitest';
import { routingSummary, harName, statusTitle, contentType } from './capture-view';

it('announces the actual bind port and scope while running', () => {
  const config = { listenHost: '127.0.0.1', port: 0, targetOrigin: 'http://localhost:1234/path?k=v' };
  expect(routingSummary(config, false, 0)).toBe('仅本机 · 自动分配端口 → localhost:1234');
  expect(routingSummary(config, true, 5301, '0.0.0.0')).toBe('局域网 · 端口 5301 → localhost:1234');
});
it('keeps single and whole queue exports distinct', () => {
  expect(harName('a/b:1', 'now', true)).toBe('a-b-1-单条-now.har');
  expect(harName('a', 'now', false)).toBe('a-实时流量-now.har');
});
it('labels errors and preserves the declared encoding', () => {
  expect(statusTitle(503)).toContain('暂时不可用');
  expect(contentType({ 'Content-type': 'application/json; Charset="utf-8"' })).toBe('application/json · UTF-8');
  expect(contentType({})).toBe('未声明类型');
});
