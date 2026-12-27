import { expect, it } from 'vitest';
import { captureScope, scopeFor } from './archive-scope';

const selection = () => ({
  rootId: 'source',
  mode: 'children' as const,
  folder: ['order'],
  projects: ['src', 'docs'],
});

it('keeps a preview summary without retaining file paths, live rules or nested totals', () => {
  const rule = { ...selection(), password: 'not retained' };
  const scope = captureScope(rule, 42, [
    { name: 'src', directory: true, parent: -1, bytes: 9 },
    { name: 'nested', directory: true, parent: 0, bytes: 7 },
    { name: 'script', parent: 1, bytes: 7 },
    { name: 'readme', parent: 0, bytes: 2 },
    { name: 'docs', directory: true, parent: -1, bytes: 0 },
  ]);
  rule.folder.length = 0;
  rule.projects.reverse();
  expect(scope).toEqual({
    rootId: 'source',
    mode: 'children',
    created: 42,
    folder: ['order'],
    projects: [
      { name: 'src', files: 2, bytes: 9 },
      { name: 'docs', files: 0, bytes: 0 },
    ],
  });
});

it('never invents totals for saved rules executed directly or remote hosts without preview items', () => {
  const rule = selection();
  const saved = captureScope(rule, 1);
  rule.projects.length = 0;
  expect(saved.projects).toEqual([{ name: 'src' }, { name: 'docs' }]);
  expect(captureScope({ ...selection(), mode: 'current' }, 1).projects).toEqual([]);
});

it('does not reuse the selection for a different result or grant', () => {
  const job = { id: 'a', rootId: 'source', created: 1 };
  const summary = captureScope(selection(), job.created);
  const scopes = new Map([[job.id, summary]]);
  expect(scopeFor(scopes, job)).toBe(summary);
  expect(scopeFor(scopes, { ...job, rootId: 'reconnected' })).toBeUndefined();
  expect(scopeFor(scopes, { ...job, id: 'b' })).toBeUndefined();
  expect(scopeFor(scopes, { ...job, created: 2 })).toBeUndefined();
});
