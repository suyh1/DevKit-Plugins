import { expect, it } from 'vitest';
import { allowed, parse, ruleOf, replace, selectionProblem } from './service/rules.mjs';

const old = 'https://old.example/team/sub/Api.git';
const apply = (mode, from, to, url = old) => replace(url, ruleOf({ mode, from, to, remote: 'origin' }));
it('preserves case, path boundaries and nested repository names in all modes', () => {
  expect(apply('prefix', 'https://old.example/team', 'git@new.example:org')).toBe(
    'git@new.example:org/sub/Api.git',
  );
  expect(apply('prefix', 'https://old.example/tea', 'https://new.example')).toBeUndefined();
  expect(apply('host', 'old.example', 'new.example:8443')).toBe('https://new.example:8443/team/sub/Api.git');
  expect(apply('group', 'team', 'team2', 'git@old.example:team/sub/Api.git')).toBe(
    'git@old.example:team2/sub/Api.git',
  );
  expect(apply('protocol', 'https', 'ssh')).toBe('old.example:team/sub/Api.git');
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
    'C:/local/project',
    'https://dev@host/team/repo',
    'ssh://dev:password@host/team/repo',
    'ssh://dev%3Apassword@host/team/repo',
    'ssh://dev@other@host/team/repo',
    'dev:secret@host:team/repo',
    '-option@host:team/repo',
    'dev@host:team/repo?token=secret',
    'dev@host:team/repo#secret',
    'dev@host:team/../repo',
    'dev@host:team//repo',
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

it('keeps each SSH login, separator, port and repository path during host changes', () => {
  for (const url of [
    'ops.user+1@old.example:Team/sub/Repo.git',
    'dev-team@old.example:/srv/Team/Repo',
    'old.example:Team/Repo',
    'ssh://dev_2@old.example:2222/Team/Repo.git',
    'ssh://old.example/Repo.git',
    'https://old.example:8443/Repo.git',
  ]) {
    const { server, full } = parse(url);
    expect(full).toBe(url);
    expect(apply('host', server, 'new.example', url)).toBe(url.replace('old.example', 'new.example'));
  }
  const scp = 'build@old.example:team/api.git';
  expect(apply('group', 'team', 'org', scp)).toBe('build@old.example:org/api.git');
  expect(apply('protocol', 'ssh', 'https', scp)).toBe('https://old.example/team/api.git');
  expect(apply('protocol', 'ssh', 'ssh', scp)).toBe(scp);
  expect(() => apply('host', 'old.example', 'new:2222', scp)).toThrow(/端口/);
  expect(apply('prefix', 'build@old.example:team/', 'ops@new:org/', scp)).toBe('ops@new:org/api.git');
  expect(apply('template', 'build@old.example:', 'ops@new:org/{path}', scp)).toBe('ops@new:org/team/api.git');
  expect(() => allowed(scp, ['other@old.example:team/'], false)).toThrow();
  expect(() => allowed('build@old.example:/srv/a', ['build@old.example:'], false)).toThrow();
  expect(() => allowed(scp, ['build@old.example:team/'], false)).not.toThrow();
});

it('uses the chosen login or the SSH configuration when converting from HTTP', () => {
  const convert = (sshUser) => replace(old, ruleOf({ mode: 'protocol', from: 'https', to: 'ssh', sshUser }));
  expect(convert('')).toBe('old.example:team/sub/Api.git');
  expect(convert('git')).toBe('git@old.example:team/sub/Api.git');
  expect(convert('dev-ops')).toBe('dev-ops@old.example:team/sub/Api.git');
  expect(() => convert('user:password')).toThrow();
});

it('checks remote names and reference collisions per repository', () => {
  for (const nextRemote of ['--help', '../other', 'a/hidden.lock', 'a/.private', 'a//b', 'a.', 'a b'])
    expect(() => ruleOf({ mode: 'rename', nextRemote })).toThrow();
  const rule = ruleOf({ mode: 'rename', nextRemote: '研发/primary' });
  expect(replace(old, rule)).toBe(old);
  const row = { relative: 'project', nextRemote: 'mirror', old, next: old };
  expect(selectionProblem([row, { ...row, relative: 'copy' }])).toBe('');
  expect(selectionProblem([row, { ...row, nextRemote: 'MIRROR/team' }])).toMatch(/冲突/);
  expect(selectionProblem([row, { ...row, nextRemote: 'other' }])).toBe('');
});
