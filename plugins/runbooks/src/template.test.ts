import { it, expect } from 'vitest';
import { extractTemplateParams, protectedValue, selectedParam, templateParts } from './template';
it('keeps every character while grouping duplicate variables in their first appearance order', () => {
  const value = 'echo "环境 {{ env }} {{app-version}}"\n echo {{env}} / {{ region.id }}';
  expect(
    templateParts(value)
      .map((part) => part.text)
      .join(''),
  ).toBe(value);
  expect(extractTemplateParams(value)).toEqual(['env', 'app-version', 'region.id']);
  expect(selectedParam(value, value.indexOf('env'), value.indexOf('env') + 3)).toBe('env');
  expect(selectedParam(value, 0, 7)).toBe('');
});
it('masks credential labels and common secret parameter names in review', () => {
  for (const name of ['apiKey', 'session_token', 'pass', 'db.password', 'private-key', 'secretKey'])
    expect(protectedValue({ name, label: name })).toBe(true);
  expect(protectedValue({ name: 'customer', label: '客户令牌' })).toBe(true);
  expect(protectedValue({ name: 'env', label: '环境' })).toBe(false);
});
