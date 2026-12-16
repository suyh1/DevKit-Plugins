import { createHash } from 'node:crypto';
import { realpath, access, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { atomicFile } from 'devkit:service';
import { git, fail, patches } from './git-command.mjs';
import { visibleCommit } from './git-operations.mjs';
import { guardedPlan, replay } from './git-replay.mjs';
import { conflictContents } from './git-review.mjs';

export const localReads = ['recovery-list', 'recovery-preview', 'apply-commit-plan', 'worktrees', 'rebase-plan', 'rebase-undo-plan'];
export const localWrites = ['recovery-branch', 'apply-commit', 'apply-continue', 'apply-abort', 'rebase-execute', 'rebase-continue', 'rebase-abort', 'rebase-undo'];
const stamp = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');

export async function commonDirectory(root) {
  const base = (await git(root, ['rev-parse', '--git-common-dir'])).replace(/\r?\n$/, '');
  const resolved = await realpath(path.resolve(root, base));
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}
export async function checkPrivate(repo, repositories) {
  const base = await commonDirectory(repo.root);
  for (const r of repositories) {
    if (!r.published) continue;
    const other = await commonDirectory(r.root).catch(() => null);
    if (!other || other === base) fail(403, '本机工具仅适用于未共享的独立仓库。请先检查关联工作树与已发布登记。');
  }
}

export async function pendingOperation(root) {
  const dir = (await git(root, ['rev-parse', '--absolute-git-dir'])).replace(/\r?\n$/, '');
  const exists = async (marker) =>
    access(path.join(dir, marker)).then(
      () => true,
      (error) => {
        if (error.code !== 'ENOENT') throw error;
        return false;
      },
    );
  if ((await exists('rebase-merge')) || (await exists('rebase-apply')) || (await exists('sequencer')))
    return { kind: 'external' };
  for (const [marker, kind] of [
    ['CHERRY_PICK_HEAD', 'cherry-pick'],
    ['REVERT_HEAD', 'revert'],
  ]) {
    if (await exists(marker))
      return { kind, source: (await git(root, ['rev-parse', '--verify', marker + '^{commit}'])).trim() };
  }
  return null;
}

async function records(root, scope) {
  if (!['head', 'branches'].includes(scope)) fail(400, '请选择工作树或本地分支记录。');
  const output = await git(root, [
    'reflog',
    'show',
    scope === 'branches' ? '--branches' : 'HEAD',
    '-100',
    '--no-show-signature',
    '--date=iso-strict',
    '--format=%H%x00%gD%x00%gs',
    '-z',
  ]);
  const cols = output.split('\0'),
    entries = [];
  for (let i = 0; i + 2 < cols.length; i += 3) {
    const [commit, ref, description] = cols.slice(i, i + 3);
    const split = ref.lastIndexOf('@{');
    if (split <= 0) continue;
    const label = ref.slice(0, split).replace(/^refs\/heads\//, '');
    if (scope === 'branches' && ref.startsWith('HEAD@{')) continue;
    entries.push({
      commit,
      reference: label,
      time: ref.slice(split + 2, -1),
      description: description.replace(/(?:https?|ssh):\/\/\S+/gi, '[远端地址]'),
      key: stamp(scope, commit, ref, description),
    });
  }
  return entries;
}

async function restore(root, current, action, value, authorize) {
  if (!current.head) fail(409, '当前仓库还没有提交。');
  const rows = await records(root, value.recordScope ?? 'head');
  if (action === 'recovery-list') return rows;
  const row = rows.find((x) => x.key === value.key);
  if (!row) fail(409, '记录已过期，请重新加载。');
  const commit = (await git(root, ['rev-parse', '--verify', row.commit + '^{commit}'])).trim();
  const token = stamp(row.key, current.head, commit);
  if (action === 'recovery-preview') {
    const diff = await git(root, ['diff', ...patches, '--stat', '--patch', current.head, commit, '--'], {
      preview: true,
    });
    return { token, diff, commit, head: current.head };
  }
  if (value.token !== token) fail(409, '恢复目标或当前分支已更新，请重新预览。');
  if (
    typeof value.name !== 'string' ||
    !value.name ||
    value.name.length > 200 ||
    value.name.startsWith('-') ||
    value.name === 'HEAD'
  )
    fail(400, '请填写新的本地分支名。');
  const ref = 'refs/heads/' + value.name;
  await git(root, ['check-ref-format', ref]);
  authorize();
  await git(root, ['update-ref', '-m', 'DevKit: create recovery branch', ref, commit, '0'.repeat(commit.length)]);
  return { notice: '已新建恢复分支 ' + value.name + '，当前分支未切换。' };
}

// The general workspace hides submodule content changes. Local history workflows
// require the stronger condition, including nested changes and untracked files.
async function requireClean(root) {
  if (await git(root, ['status', '--porcelain=v2', '-z', '--ignore-submodules=none', '--untracked-files=all']))
    fail(409, '工作树或子模块有未提交的更改，请先核对。');
}

async function planApply(root, current, { source, kind }) {
  if (!['cherry-pick', 'revert'].includes(kind)) fail(400, '请选择挑选或反做。');
  if (
    !current.head ||
    current.branch === '(detached)' ||
    current.mergeHead ||
    current.operation ||
    current.files.length
  )
    fail(409, '请先完成当前操作并保持本地分支干净。');
  await requireClean(root);
  await visibleCommit(root, current.head, source);
  const commit = await git(root, ['cat-file', 'commit', source]);
  const parents = commit.split('\n\n')[0].match(/^parent /gm) || [];
  if (parents.length > 1) fail(409, '不支持挑选或反做合并提交。');
  const included =
    (await git(root, ['merge-base', '--is-ancestor', source, current.head], { allowOne: true })) !== null;
  if (kind === 'revert' && !included) fail(409, '只能反做当前分支历史中的提交。');
  if (kind === 'cherry-pick' && included) fail(409, '当前分支已包含此提交。');
  const subject = (await git(root, ['log', '-1', '--format=%s', source, '--'])).trim();
  const files = await git(root, ['show', '--format=', '--stat', ...patches, source, '--'], { preview: true });
  const token = stamp(source, kind, current.revision, current.head, current.branch);
  return {
    subject,
    files,
    token,
    head: current.head,
    source,
    branch: current.branch,
    message: kind === 'revert' ? 'Revert "' + subject + '"' : subject,
  };
}

// This fingerprint protects a conflicted worktree against changes between preview and abort.
async function fingerprint(root) {
  const entries = await git(root, ['ls-files', '-s', '-z']);
  const unstaged = await git(
    root,
    ['diff', ...patches, '--ignore-submodules=none', '--binary', '--full-index', '--'],
    { bytes: true },
  );
  const other = await git(root, ['ls-files', '--others', '--exclude-standard', '-z']);
  return createHash('sha256').update(entries).update(unstaged).update(other)
    .update(await conflictContents(root, entries)).digest('hex');
}
export async function matchingOperation(current, journal) {
  const saved = await readFile(journal, 'utf8')
    .then(JSON.parse)
    .catch(() => null);
  const { operation } = current;
  return saved &&
    operation &&
    operation.kind !== 'external' &&
    saved.kind === operation.kind &&
    saved.source === operation.source &&
    saved.head === current.head &&
    saved.branch === current.branch
    ? saved
    : null;
}
async function apply(root, current, action, value, authorize, journal) {
  const { operation } = current;
  if (action === 'apply-continue' || action === 'apply-abort') {
    if (!operation || operation.kind === 'external' || current.mergeHead)
      fail(409, '没有可继续或中止的单次操作。');
    const saved = await matchingOperation(current, journal);
    if (!saved) fail(409, '未找到匹配的本机操作记录，请在原工作树中核对。');
    if (action === 'apply-abort') {
      if (saved.before !== (await fingerprint(root)))
        fail(409, '操作开始后文件或索引已有变化。为保留修改，请在主机确认后中止。');
    } else {
      if (current.files.some((f) => f.conflict || f.work !== '.')) fail(409, '请先解决冲突并核对全部暂存内容。');
      const index = await git(root, ['ls-files', '--stage', '-z']);
      if (value.index !== stamp(index)) fail(409, '暂存内容已更新，请刷新后重新核对。');
    }
    authorize();
    await git(root, [operation.kind, action === 'apply-abort' ? '--abort' : '--continue']);
    await rm(journal, { force: true });
    return;
  }
  const preview = await planApply(root, current, value);
  if (action === 'apply-commit-plan') return preview;
  if (value.token !== preview.token) fail(409, '提交或目标分支已变化，请重新预览。');
  await requireClean(root);
  authorize();
  await rm(journal, { force: true });
  try {
    await git(root, [value.kind, '--no-edit', preview.source]);
  } catch (error) {
    const pending = await pendingOperation(root);
    if (pending?.source !== preview.source || pending.kind !== value.kind) throw error;
    const data = {
      kind: pending.kind,
      source: pending.source,
      branch: current.branch,
      head: current.head,
      before: await fingerprint(root),
    };
    await atomicFile(journal, JSON.stringify(data), 0o600);
    return { notice: '操作尚未完成。请检查冲突、空结果或提交钩子，再继续或中止。' };
  }
}

export async function operationState(root) {
  const operation = await pendingOperation(root);
  if (operation && operation.kind !== 'external')
    operation.index = stamp(await git(root, ['ls-files', '--stage', '-z']));
  return operation;
}

async function worktrees(root) {
  let result;
  try {
    result = await git(root, ['worktree', 'list', '--porcelain', '-z']);
  } catch {
    fail(409, '当前 Git 无法读取工作树清单，普通仓库功能仍可使用。');
  }
  const rows = [];
  for (const block of result.split('\0\0').filter(Boolean)) {
    const fields = block.split('\0');
    const folder = fields[0].slice(9);
    const branch = fields.find((f) => f.startsWith('branch '))?.slice(7);
    rows.push({
      folder,
      branch: branch?.replace(/^refs\/heads\//, '') || '分离 HEAD',
      current: path.relative(root, folder) === '',
      locked: fields.some((f) => /^locked( |$)/.test(f)),
      missing: fields.some((f) => /^prunable( |$)/.test(f)),
    });
  }
  return rows;
}

async function rebasePlan(root, current, { count }) {
  if (!Number.isInteger(count) || count < 2 || count > 20) fail(400, '请选择 2 至 20 个提交。');
  if (
    !current.head ||
    current.branch === '(detached)' ||
    ['main', 'master', 'trunk'].includes(current.branch.toLowerCase()) ||
    current.files.length ||
    current.mergeHead ||
    current.operation
  )
    fail(409, '仅支持干净的非主分支，请先完成未结束操作。');
  await requireClean(root);
  const primary = (await git(root, ['config', '--get', 'init.defaultBranch'], { allowOne: true }))?.trim();
  if (primary === current.branch) fail(409, '当前分支与配置的默认分支同名，不支持变基预演。');
  if ((await git(root, ['rev-parse', '--is-shallow-repository'])).trim() !== 'false')
    fail(409, '浅克隆不支持变基预演。');
  const raw = await git(root, [
    'log',
    '--first-parent',
    '--no-show-signature',
    '--format=%H%x00%P%x00%s',
    '-z',
    '-' + count,
    current.head,
    '--',
  ]);
  const parts = raw.split('\0'),
    rows = [];
  for (let i = 0; i + 2 < parts.length; i += 3) {
    const [id, parent, subject] = parts.slice(i, i + 3);
    if (!parent || parent.includes(' ')) fail(409, '请选择不含根提交和合并提交的线性历史。');
    rows.unshift({ id, parent, subject });
  }
  if (rows.length !== count) fail(409, '分支历史不足，请缩小范围。');
  const shared = await git(root, [
    'for-each-ref',
    '--contains=' + rows[0].id,
    '--format=%(refname)',
    'refs/heads',
    'refs/remotes',
    'refs/tags',
  ]);
  if (
    shared
      .trim()
      .split('\n')
      .some((ref) => ref !== 'refs/heads/' + current.branch)
  )
    fail(409, '范围包含其他分支、标签或远端已引用的提交。');
  return { branch: current.branch, base: rows[0].parent, rows };
}
export async function localAction(root, current, action, value, authorize, journal) {
  if (action.startsWith('recovery-')) return restore(root, current, action, value, authorize);
  if (action === 'worktrees') return worktrees(root);
  if (action.startsWith('rebase-')) {
    const plan = ['rebase-plan', 'rebase-execute'].includes(action)
      ? await guardedPlan(root, current, await rebasePlan(root, current, value))
      : undefined;
    if (action === 'rebase-plan') return plan;
    return replay(root, current, action, value, authorize, journal, plan);
  }
  return apply(root, current, action, value, authorize, journal);
}
