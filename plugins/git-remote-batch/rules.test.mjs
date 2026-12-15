import { expect, it } from 'vitest';
import { allowed, parse, ruleOf, replace } from './service/rules.mjs';

const old = 'https://old.example/team/sub/Api.git';
const apply = (mode, from, to, url = old) => replace(url, ruleOf({ mode, from, to, remote: 'origin' }));
it('preserves case, path boundaries and nested repository names in all modes', () => {
  expect(apply('prefix', 'https://old.example/team', 'git@new.example:org')).toBe('git@new.example:org/sub/Api.git');
  expect(apply('prefix', 'https://old.example/tea', 'https://new.example')).toBeUndefined();
  expect(apply('host', 'old.example', 'new.example:8443')).toBe('https://new.example:8443/team/sub/Api.git');
  expect(apply('group', 'team', 'team2', 'git@old.example:team/sub/Api.git')).toBe(
    'git@old.example:team2/sub/Api.git',
  );
  expect(apply('protocol', 'https', 'ssh')).toBe('git@old.example:team/sub/Api.git');
  expect(apply('protocol', 'ssh', 'https', 'ssh://git@old.example/team/sub/Api.git')).toBe(old);
  expect(apply('template', 'https://old.example/team/', 'git@new.example:org/{path}')).toBe(
    'git@new.example:org/sub/Api.git',
  );
  expect(apply('template', 'https://old.example/team/', 'git@new.example:org/{repo}')).toBe(
    'git@new.example:org/Api.git',
  );
});
it('rejects unsafe destinations, embedded credentials and invalid rules', () => {
  for (const value of [
    'file:///tmp/x',
    'ext::example',
    'https://user:password@example.com/path',
    'https://x/path?token=secret',
    'git@example.com:team/../other',
    'git@example.com:team/%2e%2e/repo',
    'git@example.com:team//repo',
    '-host:path',
    'ssh://host:65536/team/repo',
  ])
    expect(() => parse(value)).toThrow();
  expect(() => allowed('git@example.com:team2/repo', ['git@example.com:team/'], false)).toThrow();
  expect(() => ruleOf({ mode: 'host', from: 'old', to: 'new', remote: '--push' })).toThrow();
  expect(() => apply('protocol', 'https', 'ssh', 'https://example.com:8443/team/repo')).toThrow();
});
