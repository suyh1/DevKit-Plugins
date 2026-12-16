import { it, expect } from 'vitest';
import actions from '../service/actions.json';
import descriptor from '../plugin.json';

it('分人复核须单独授权，跨插件只开放审计读取，成员管理只允许桌面', () => {
  const rules = actions['workspaces/audit-release'];
  expect(rules['approve reject'].permission).toBe('review-release');
  expect(rules['approve reject'].surfaces).toEqual(['desktop', 'portal']);
  expect(descriptor.permissions.find(grant => grant.id === 'review-release')?.presets).toBeUndefined();
  expect(rules['manage-member'].surfaces).toEqual(['desktop']);
  expect(Object.keys(rules).filter(name => rules[name as keyof typeof rules].surfaces.includes('plugin'))).toEqual(['get']);
});
