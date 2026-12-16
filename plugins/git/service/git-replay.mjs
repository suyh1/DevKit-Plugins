import { createHash, randomUUID } from 'node:crypto';
import { lstat, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { atomicFile } from 'devkit:service';
import { git, fail, patches } from './git-command.mjs';
import { conflictContents } from './git-review.mjs';

const stamp = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const activeFile = journal => journal + '.replay';
const completedFile = journal => journal + '.completed';
export async function ensureReplayClosed(journal) {
  try {
    await lstat(activeFile(journal));
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  fail(409, '本机变基尚未结束。请在原仓库继续或中止变基，再发布或移除登记。');
}
const read = async file => readFile(file, 'utf8').then(JSON.parse).catch(error => {
  if (error.code !== 'ENOENT') fail(409, '无法核对变基记录，请先在原工作树检查。');
  return null;
});
const save = (file, record) => atomicFile(file, JSON.stringify(record), 0o600);
const validId = value => typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);
const ref = branch => 'refs/heads/' + branch;
const oid = async (root, name) => (await git(root, ['rev-parse', '--verify', name])).trim();
const tree = (root, commit) => oid(root, commit + '^{tree}');
const branchName = async root =>
  (await git(root, ['symbolic-ref', '-q', 'HEAD'], { allowOne: true }))?.trim() || '';
const refs = async root =>
  (await git(root, ['for-each-ref', '--format=%(refname)%00%(objectname)'])).trim().split('\n');

export async function replayState(root, current, journal, privateAccess) {
  const record = await read(activeFile(journal));
  if (!record) return;
  current.operation = { kind: 'external' };
  if (!await privateAccess()) return;
  current.operation = await describe(root, record).catch(() => ({ kind: 'external' }));
  current.revision = stamp(current.revision, current.operation);
}

const changed = () => fail(409, '仓库状态或变基记录已变化，请刷新并核对原工作树和恢复引用。');
const dirty = async root => git(root, [
  'status', '--porcelain=v2', '-z', '--ignored=matching', '--ignore-submodules=none', '--untracked-files=all',
]);
// Status and diff can both omit assume-unchanged and skip-worktree entries.
const masked = async root => (await git(root, ['ls-files', '-v', '-z'])).split('\0')
  .some(entry => /^[a-zS] /.test(entry));
async function identity(root) {
  const dir = (await git(root, ['rev-parse', '--absolute-git-dir'])).replace(/\r?\n$/, '');
  const info = await lstat(dir, { bigint: true });
  if (!info.isDirectory() || info.isSymbolicLink() || !info.ino) changed();
  return stamp(dir, String(info.dev), String(info.ino), String(info.birthtimeNs));
}
const otherRefs = (list, branch) => stamp(list.filter(line => !line.startsWith(ref(branch) + '\0')).sort());
async function restrictions(root, branch) {
  const version = /version (\d+)\.(\d+)/.exec(await git(root, ['--version']));
  if (!version || +version[1] < 2 || (+version[1] === 2 && +version[2] < 38))
    return '执行需 Git 2.38 或更新版本。';
  if (!branch || branch.startsWith('-') || /^(?:main|master|trunk)$/i.test(branch) ||
      (await git(root, ['config', '--get', 'init.defaultBranch'], { allowOne: true }))?.trim() === branch)
    return '不允许改写主分支。';
  if ((await git(root, ['rev-parse', '--is-shallow-repository'])).trim() !== 'false')
    return '浅历史仅支持预演。';
  if (await git(root, ['remote']) ||
      await git(root, ['config', '--get-regexp', '^branch\\..*\\.(remote|pushremote|merge)$'], { allowOne: true }) ||
      await git(root, ['for-each-ref', '--format=%(refname)', 'refs/remotes', 'refs/replace']))
    return '存在远端、上游或替换引用，无法确认历史仅在本机。';
  const worktrees = await git(root, ['worktree', 'list', '--porcelain', '-z']);
  if (worktrees.split('\0\0').filter(Boolean).length !== 1)
    return '存在关联工作树，请只在独立仓库预演。';
  if (await masked(root)) return '索引含跳过检查或稀疏检出文件，无法确认其本地内容。';
  return '';
}

export async function guardedPlan(root, current, plan) {
  const blocked = await restrictions(root, plan.branch) ||
    (await dirty(root) ? '工作树含本地文件或忽略项，无法安全切换。' : '');
  return {
    ...plan, head: current.head, blocked,
    token: stamp(current.revision, plan, await identity(root), await refs(root), blocked),
  };
}

async function recovery(root, point, authorize) {
  const name = 'refs/devkit/recovery/rebase-' + randomUUID();
  authorize();
  await git(root, ['update-ref', '-m', 'DevKit: preserve local history', name, point, '0'.repeat(point.length)]);
  if (await oid(root, name + '^{commit}') !== point) changed();
  return name;
}
async function scope(root, data, allowPublished = false) {
  if (data.version !== 1 || !/^refs\/devkit\/recovery\/rebase-[\da-f-]{36}$/.test(data.backup) ||
      await identity(root) !== data.identity || await oid(root, data.backup) !== data.original) changed();
  if (![data.base, data.original, data.tip, data.tree].every(validId) ||
      (data.phase === 'fold' && !validId(data.candidate)) ||
      !Array.isArray(data.rows) || data.rows.length < 2 || data.rows.length > 20 ||
      data.rows.some(row => !validId(row?.id) || !validId(row?.parent) || typeof row?.merged !== 'boolean') ||
      !Number.isInteger(data.position) || data.position < 0 || data.position > data.rows.length) changed();
  const all = await refs(root);
  if (otherRefs(all, data.branch) !== data.others) changed();
  const actual = await oid(root, ref(data.branch));
  if (actual !== data.original && !(allowPublished && actual === data.tip)) changed();
  return actual;
}
async function fingerprint(root) {
  const [index, diff, other] = await Promise.all([
    git(root, ['ls-files', '-s', '-z']),
    git(root, ['diff', ...patches, '--ignore-submodules=none', '--binary', '--full-index', '--'], { bytes: true }),
    git(root, ['ls-files', '--others', '-z']),
  ]);
  return createHash('sha256').update(index).update(diff).update(other)
    .update(await conflictContents(root, index)).digest('hex');
}

// A single detached --onto replay never has a second todo command. Do not
// continue a replaced tracker or execute instructions added by a second client.
async function nativeStep(root, data) {
  const dir = (await git(root, ['rev-parse', '--absolute-git-dir'])).replace(/\r?\n$/, '');
  const folder = path.join(dir, 'rebase-merge');
  for (const marker of ['rebase-apply', 'sequencer', 'MERGE_HEAD', 'REVERT_HEAD', 'CHERRY_PICK_HEAD',
    'rebase-merge/update-refs', 'rebase-merge/autostash']) {
    if (await lstat(path.join(dir, marker)).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    })) changed();
  }
  const marker = await lstat(folder, { bigint: true }).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!marker) return '';
  if (!marker.isDirectory() || marker.isSymbolicLink()) changed();
  const get = async name => (await readFile(path.join(folder, name), 'utf8')).trim();
  const row = data.rows[data.position];
  if (!row || await get('orig-head') !== row.id || await get('onto') !== data.tip ||
      await get('head-name') !== 'detached HEAD' || await get('git-rebase-todo') ||
      await oid(root, 'REBASE_HEAD') !== row.id) changed();
  return stamp(String(marker.dev), String(marker.ino), String(marker.birthtimeNs), await get('done'));
}
// An external Git client can abort a detached step and switch back to the
// original branch. Only close our receipt, never perform a second checkout.
async function verifyRestored(root, data) {
  if (data.phase !== 'conflict' || await scope(root, data) !== data.original ||
      await branchName(root) !== ref(data.branch) || await oid(root, 'HEAD') !== data.original ||
      await tree(root, 'HEAD') !== data.tree || await nativeStep(root, data) ||
      await dirty(root) || await masked(root) || await restrictions(root, data.branch)) changed();
  const dir = (await git(root, ['rev-parse', '--absolute-git-dir'])).trimEnd();
  for (const marker of ['BISECT_START', 'REBASE_HEAD', 'AUTO_MERGE', 'index.lock']) {
    if (await lstat(path.join(dir, marker)).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    })) changed();
  }
  // Do not rely on the index stat cache. Re-read regular files through
  // Git's own path filters without writing objects. Reject ambiguous inputs.
  const entries = (await git(root, ['ls-files', '--stage', '-z'])).split('\0').filter(Boolean);
  const paths = [], ids = [];
  for (const entry of entries) {
    const match = /^100(?:644|755) ([a-f0-9]+) 0\t([^"\r\n\ufffd]+)$/.exec(entry);
    if (!match) changed();
    ids.push(match[1]);
    paths.push(match[2]);
  }
  const actual = await git(root, ['hash-object', '--stdin-paths'], { input: paths.map(p => p + '\n').join('') });
  if (actual.trimEnd() !== ids.join('\n') || await git(root, ['diff-index', '--cached', '--name-only', data.original, '--']) ||
      await dirty(root) || await nativeStep(root, data) || await branchName(root) !== ref(data.branch) ||
      await scope(root, data) !== data.original) changed();
}

async function describe(root, data) {
  const active = await scope(root, data, data.phase === 'publish');
  const [head, branch, native, status, digest] = await Promise.all([
    oid(root, 'HEAD'), branchName(root), nativeStep(root, data), dirty(root), fingerprint(root),
  ]);
  const row = data.rows[data.position] || data.rows.at(-1);
  let canAbort = false, canContinue = false, closeOnly = false, reason = '';
  const attached = branch === ref(data.branch);
  const moved = active !== data.original;
  if (branch && !attached) changed();
  if (native) {
    if (branch || head !== data.tip || data.phase !== 'conflict' || data.native !== native) changed();
    // Choosing the current side for every conflict can leave a clean index
    // identical to detached HEAD. No local edits would be discarded on abort.
    canAbort = (data.before === digest || !status) && !await masked(root);
    canContinue = !await git(root, ['ls-files', '--unmerged', '-z']) &&
      !await git(root, ['diff', ...patches, '--name-only', '--']) &&
      !await git(root, ['ls-files', '--others', '-z']) &&
      !!await git(root, ['diff', ...patches, '--cached', '--name-only', '--']);
    reason = canContinue ? '核对全部暂存改动后继续。'
      : !status && canAbort ? '解决冲突后没有新的改动，请中止变基并返回原分支。'
      : '请先解决冲突并暂存。';
    if (!canAbort) reason += ' 文件或索引已变化，不能自动中止。';
  } else if (data.phase === 'conflict' && attached && head === data.original) {
    await verifyRestored(root, data);
    canAbort = closeOnly = true;
    reason = '已在其他工具中恢复原分支。核对后可结束本次变基记录，不修改文件和分支。';
  } else if (data.phase === 'fold' && !branch && head === data.tip && data.foldIndex === digest) {
    canContinue = canAbort = true;
    reason = '并入操作尚未提交，请核对暂存内容。';
  } else {
    if (status || (attached && head !== active)) changed();
    const start = data.position === 0 && attached && head === data.original;
    if (data.phase === 'publish') {
      if (head !== data.tip) changed();
      canContinue = true;
      canAbort = !moved;
    } else if (data.phase === 'abort') {
      canAbort = true;
    } else if (data.phase === 'review') {
      canAbort = true;
      reason = '最终文件树与原提交不同，未移动原分支。请中止并重新核对。';
    } else if (data.phase === 'fold' && head === data.candidate) {
      canAbort = canContinue = true;
    } else if (start || (!branch && head === data.tip && ['ready', 'running'].includes(data.phase))) {
      canAbort = canContinue = true;
    } else {
      // A process may have ended between a Git update and the durable receipt.
      // Never infer success from an unrecorded detached commit or replay it.
      if (branch) changed();
      canAbort = true;
      reason = '发现未核实的分离提交，不会自动重放。中止前将另存恢复引用。';
    }
  }
  if (!reason) reason = moved ? '分支已更新，继续完成状态核对。' : '原分支仍保留。请核对后继续或中止。';
  return {
    kind: 'rebase', branch: data.branch, source: row.id, subject: row.subject,
    index: stamp(data, head, branch, active, digest, native), step: Math.min(data.position + 1, data.rows.length),
    total: data.rows.length, canContinue, canAbort, closeOnly, reason,
  };
}

async function detached(root, expected) {
  if (await branchName(root) || await oid(root, 'HEAD') !== expected) changed();
}
async function switchBack(root, data, tip, authorize) {
  if (await dirty(root) || await oid(root, ref(data.branch)) !== tip) changed();
  const name = await branchName(root);
  if (!name) {
    authorize();
    await git(root, ['switch', '--no-guess', '--', data.branch]);
  }
  if (await branchName(root) !== ref(data.branch) || await oid(root, 'HEAD') !== tip || await dirty(root))
    changed();
}
async function abort(root, data, file, authorize) {
  const active = await nativeStep(root, data);
  if (data.phase === 'fold' && !active && await oid(root, 'HEAD') === data.tip) {
    await detached(root, data.tip);
    if (await fingerprint(root) !== data.foldIndex || await oid(root, data.candidate + '^') !== data.tip)
      changed();
    authorize();
    await git(root, ['update-ref', '--no-deref', 'HEAD', data.candidate, data.tip]);
  }
  if (active) {
    await detached(root, data.tip);
    if (active !== data.native || await masked(root) ||
        (data.before !== await fingerprint(root) && await dirty(root))) changed();
    authorize();
    await git(root, ['rebase', '--abort']);
  }
  if (await dirty(root)) changed();
  const checkout = await oid(root, 'HEAD');
  if (checkout !== data.original && checkout !== data.tip && !data.rows.some(row => row.id === checkout)) {
    await recovery(root, checkout, authorize);
    data.others = otherRefs(await refs(root), data.branch);
  }
  await scope(root, data);
  data.phase = 'abort';
  await save(file, data);
  await switchBack(root, data, data.original, authorize);
  await rm(file);
  return { notice: '已中止变基并返回原分支 ' + data.branch + '。恢复引用仍保留。' };
}

async function publish(root, data, journal, authorize) {
  const active = await scope(root, data, true);
  if (await dirty(root) || await tree(root, data.tip) !== data.tree ||
      await tree(root, data.original) !== data.tree) changed();
  const blocked = await restrictions(root, data.branch);
  if (blocked) fail(409, blocked);
  if (active === data.original) {
    await detached(root, data.tip);
    authorize();
    await git(root, ['update-ref', '-m', 'DevKit: local rebase', ref(data.branch), data.tip, data.original]);
  }
  await switchBack(root, data, data.tip, authorize);
  if (await scope(root, data, true) !== data.tip) changed();
  await save(completedFile(journal), data);
  await rm(activeFile(journal));
  return { notice: '已在本地整理 ' + data.branch + '，未推送。原提交保留在 ' + data.backup + '。' };
}

// Fold only after the replay has produced an independently verified commit.
// A compare-and-swap on detached HEAD leaves its tree in the index. Amending
// the preceding commit keeps that commit's message and runs normal Git hooks.
async function fold(root, data, authorize) {
  const head = await oid(root, 'HEAD');
  await detached(root, head);
  if (head === data.candidate) {
    if (await dirty(root) || await oid(root, head + '^') !== data.tip) changed();
    authorize();
    await git(root, ['update-ref', '--no-deref', 'HEAD', data.tip, head]);
  }
  await detached(root, data.tip);
  if (await fingerprint(root) !== data.foldIndex || await oid(root, data.candidate + '^') !== data.tip)
    changed();
  authorize();
  await git(root, ['commit', '--amend', '--no-edit']);
  const combined = await oid(root, 'HEAD');
  if (await tree(root, combined) !== await tree(root, data.candidate) ||
      await oid(root, combined + '^') !== await oid(root, data.tip + '^')) changed();
  return combined;
}

async function run(root, data, journal, authorize) {
  const file = activeFile(journal);
  if (data.phase === 'publish') return publish(root, data, journal, authorize);
  while (data.position < data.rows.length) {
    const row = data.rows[data.position];
    await scope(root, data);
    const blocked = await restrictions(root, data.branch);
    if (blocked) fail(409, blocked);
    if (data.phase !== 'fold') {
      const continuing = data.phase === 'conflict';
      if (continuing) {
        if (await nativeStep(root, data) !== data.native) changed();
        await detached(root, data.tip);
      } else {
        if (await dirty(root)) changed();
        if (!data.position) {
          if (await branchName(root) !== ref(data.branch) || await oid(root, 'HEAD') !== data.original)
            changed();
        } else await detached(root, data.tip);
        data.phase = 'running';
        await save(file, data);
      }
      authorize();
      try {
        // Replay exactly one vetted object, with an explicit parent and a
        // detached target. Never accept a todo list, command or editor path.
        await git(root, continuing ? ['rebase', '--continue'] : [
          'rebase', '--merge', '--no-update-refs', '--no-rebase-merges', '--no-autostash',
          '--no-autosquash', '--onto', data.tip, row.parent, row.id,
        ]);
      } catch (error) {
        const native = await nativeStep(root, data);
        if (!native || continuing) throw error;
        data.phase = 'conflict';
        data.native = native;
        data.before = await fingerprint(root);
        await save(file, data);
        return { notice: '变基暂停在 ' + row.subject + '。请检查冲突或空结果，再继续或中止。' };
      }
      const candidate = await oid(root, 'HEAD');
      await detached(root, candidate);
      if (await dirty(root) || await oid(root, candidate + '^') !== data.tip)
        fail(409, '重放结果为空或与预期不一致。原分支未更新，请刷新并中止。');
      if (row.merged) {
        data.phase = 'fold';
        data.candidate = candidate;
        data.foldIndex = await fingerprint(root);
        await save(file, data);
      } else data.tip = candidate;
    }
    if (data.phase === 'fold') data.tip = await fold(root, data, authorize);
    data.phase = 'ready';
    data.position++;
    await save(file, data);
  }
  await detached(root, data.tip);
  const count = Number(await git(root, ['rev-list', '--count', data.base + '..' + data.tip]));
  if (count !== data.rows.filter(r => !r.merged).length ||
      await tree(root, data.tip) !== data.tree || data.tip === data.original) {
    data.phase = 'review';
    await save(file, data);
    fail(409, '最终文件树、提交数量或尖端与预期不同，原分支未更新。请刷新并中止。');
  }
  data.phase = 'publish';
  await save(file, data);
  return publish(root, data, journal, authorize);
}

function payload(value, allowed) {
  if (Object.keys(value).some(key => !['id', 'revision', ...allowed].includes(key)))
    fail(400, '变基只接受预演中的提交与指定操作。');
}
async function undo(root, current, value, action, file, authorize) {
  const data = await read(file);
  if (!data || current.operation || current.mergeHead || data.tip !== current.head || current.branch !== data.branch ||
      await scope(root, data, true) !== data.tip || await dirty(root) ||
      await tree(root, data.tip) !== data.tree || await tree(root, data.original) !== data.tree)
    fail(409, '当前分支没有可直接撤销的本机变基，请核对分支、文件和恢复引用。');
  const blocked = await restrictions(root, data.branch);
  const token = stamp(data, current.revision, blocked);
  if (action === 'rebase-undo-plan')
    return { branch: data.branch, head: data.tip, original: data.original, token, blocked };
  payload(value, ['token', 'privateConfirmed']);
  if (blocked) fail(409, blocked);
  if (value.privateConfirmed !== true || value.token !== token) changed();
  const point = await recovery(root, data.tip, authorize);
  const after = (await refs(root)).filter(line => line !== point + '\0' + data.tip);
  if (otherRefs(after, data.branch) !== data.others || await branchName(root) !== ref(data.branch) ||
      await dirty(root)) changed();
  authorize();
  await git(root, ['update-ref', '-m', 'DevKit: undo local rebase', ref(data.branch), data.original, data.tip]);
  if (await oid(root, 'HEAD') !== data.original || await dirty(root)) changed();
  await rm(file);
  return { notice: '已恢复原分支。整理后的提交仍保留在 ' + point + '。' };
}

export async function replay(root, current, action, value, authorize, journal, plan) {
  const file = activeFile(journal);
  if (action === 'rebase-undo-plan' || action === 'rebase-undo')
    return undo(root, current, value, action, completedFile(journal), authorize);
  if (action !== 'rebase-execute') {
    payload(value, ['index']);
    const data = await read(file);
    if (!data || current.operation?.kind !== 'rebase') changed();
    const state = await describe(root, data);
    if (state.index !== value.index) changed();
    if (action === 'rebase-abort' && state.closeOnly) {
      authorize();
      await verifyRestored(root, data);
      if (stamp(await read(file)) !== stamp(data)) changed();
      authorize();
      await rm(file);
      return { notice: '已结束本机变基记录。原分支和恢复引用均保留。' };
    }
    if (action === 'rebase-abort' && state.canAbort) return abort(root, data, file, authorize);
    if (action === 'rebase-continue' && state.canContinue)
      return run(root, data, journal, authorize);
    fail(409, state.reason);
  }

  payload(value, ['count', 'token', 'order', 'merged', 'privateConfirmed']);
  if (plan.blocked) fail(409, plan.blocked);
  if (value.token !== plan.token || value.privateConfirmed !== true || await read(file)) changed();
  const { order, merged } = value;
  const byId = new Map(plan.rows.map(r => [r.id, r]));
  if (!Array.isArray(order) || order.length !== byId.size || new Set(order).size !== byId.size ||
      order.some(id => !byId.has(id)) || !Array.isArray(merged) || merged.length >= byId.size ||
      merged.some(id => !byId.has(id) || id === order[0]) || new Set(merged).size !== merged.length ||
      (!merged.length && order.every((id, i) => id === plan.rows[i].id)))
    fail(400, '请核对完整提交顺序。不能漏项、重复、并入首条或原样执行。');
  const rows = order.map(id => ({ ...byId.get(id), merged: merged.includes(id) }));
  const original = current.head;
  if (await branchName(root) !== ref(plan.branch) || await oid(root, 'HEAD') !== original || await dirty(root))
    changed();
  const list = await refs(root);
  const backup = await recovery(root, original, authorize);
  const data = {
    version: 1, identity: await identity(root), branch: plan.branch, original, base: plan.base,
    backup, others: otherRefs([...list, backup + '\0' + original].sort(), plan.branch),
    tree: await tree(root, original), rows, tip: plan.base, position: 0, phase: 'ready',
  };
  await scope(root, data);
  await save(file, data);
  return run(root, data, journal, authorize);
}
