import { randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { git, fail } from './git-command.mjs';
import { checkPrivate, commonDirectory } from './git-local.mjs';

const same = (a, b) => path.relative(a, b) === '';
const changed = () => fail(409, '工作树目录、分支或归属已有变化。请重新选择父目录并核对。');
const optional = async (name) =>
  lstat(name, { bigint: true }).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
async function directory(name) {
  const info = await optional(name);
  if (!info?.isDirectory() || info.isSymbolicLink() || !info.ino || !same(await realpath(name), name))
    changed();
  return info.dev + ':' + info.ino + ':' + info.birthtimeNs;
}

// Desktop supplies the native selection. The remote admin's selection is untrusted
// until all path and identity checks below pass, both at preview and execution.
async function parentIdentity(parent, repositories) {
  if (
    typeof parent !== 'string' ||
    !path.isAbsolute(parent) ||
    /[\x00-\x1f]/.test(parent) ||
    same(parent, path.parse(parent).root) ||
    (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(parent))
  )
    fail(400, '请选择本机的独立父目录，不能使用磁盘根目录或网络路径。');
  const identity = await directory(parent);
  const info = await lstat(parent);
  if (process.getuid && (info.uid !== process.getuid() || info.mode & 0o022))
    fail(403, '请选择本人拥有且其他用户不能写入的父目录。');
  for (let p = parent; ; p = path.dirname(p)) {
    if (
      repositories.some((r) => same(r.root, p)) ||
      path.basename(p).toLowerCase() === '.git' ||
      (await optional(path.join(p, '.git'))) ||
      ((await optional(path.join(p, 'HEAD'))) && (await optional(path.join(p, 'objects'))))
    )
      fail(409, '不能在现有仓库或 Git 管理目录内创建工作树。请选择其他父目录。');
    if ((await lstat(p)).isSymbolicLink()) changed();
    if (p === path.dirname(p)) break;
  }
  return identity;
}

async function planIdentity(repo, repositories, parent, branch, createBranch) {
  const parentId = await parentIdentity(parent, repositories);
  const common = await commonDirectory(repo.root);
  const [rootId, commonId] = await Promise.all([directory(repo.root), directory(common)]);
  await checkPrivate(repo, repositories);
  if (
    !branch ||
    typeof branch !== 'string' ||
    branch.startsWith('-') ||
    /[\x00-\x1f]/.test(branch) ||
    branch === 'HEAD' ||
    branch.length > 255
  )
    fail(400, '请填写有效的本地分支名称。');
  const checked = await git(repo.root, ['check-ref-format', '--branch', branch]).catch(() => null);
  if (checked?.trim() !== branch) fail(400, '分支名称无效。');
  const refs = await git(repo.root, [
    'for-each-ref',
    '--format=%(refname)%00%(objectname)',
    'refs/heads',
    'refs/tags',
    'refs/remotes',
  ]);
  const indexes = new Map(
    refs
      .trimEnd()
      .split('\n')
      .map((line) => line.split('\0')),
  );
  const ref = 'refs/heads/' + branch;
  const tip = indexes.get(ref);
  if (createBranch ? !!tip : !tip) fail(409, createBranch ? '同名分支已存在。' : '请选择现有本地分支。');
  if (indexes.has('refs/tags/' + branch) || indexes.has('refs/remotes/' + branch))
    fail(409, '该分支与标签或远端名称冲突，请选择其他分支。');
  const trees = await git(repo.root, ['worktree', 'list', '--porcelain', '-z']).catch(() => {
    fail(409, '本机 Git 尚不支持安全识别工作树，普通仓库入口仍可使用。');
  });
  if (trees.split('\0').includes('branch ' + ref)) fail(409, '目标分支已被工作树占用，请选择其他分支。');
  const head = (await git(repo.root, ['rev-parse', '--verify', 'HEAD'])).trim();
  return { parentId, rootId, common, commonId, head, tip: tip || head, trees };
}

async function verifyCreated(plan, repo, repositories) {
  const { target, branch, identity } = plan;
  if (
    (await directory(target)) !== plan.targetId ||
    (await directory(repo.root)) !== identity.rootId ||
    (await parentIdentity(plan.parent, repositories)) !== identity.parentId ||
    (await commonDirectory(repo.root)) !== identity.common ||
    (await directory(identity.common)) !== identity.commonId
  )
    changed();
  const marker = path.join(target, '.git');
  if (!(await optional(marker))?.isFile()) changed();
  const admin = (await readFile(marker, 'utf8')).replace(/^gitdir: /, '').trimEnd();
  if (!path.isAbsolute(admin) || !same(path.dirname(admin), path.join(identity.common, 'worktrees')))
    changed();
  await directory(admin);
  const backlink = path.join(admin, 'gitdir');
  if (!(await optional(backlink))?.isFile() || !same((await readFile(backlink, 'utf8')).trimEnd(), marker))
    changed();
  const actual = (await git(target, ['rev-parse', '--show-toplevel'])).trimEnd();
  if (
    !same(target, actual) ||
    (await commonDirectory(target)) !== identity.common ||
    (await git(target, ['symbolic-ref', 'HEAD'])).trim() !== 'refs/heads/' + branch ||
    (await git(target, ['rev-parse', 'HEAD'])).trim() !== identity.tip
  )
    changed();
  await checkPrivate(repo, repositories);
}

export function worktreeSession() {
  const plans = new Map();
  return async function handle({
    repo,
    repositories,
    current,
    action,
    value,
    parent,
    owner,
    verify,
    register,
  }) {
    const id = repo.id;
    if (action === 'worktree-plan') {
      plans.delete(id);
      const { name, branch, createBranch = false } = value;
      if (
        typeof name !== 'string' ||
        name.trim() !== name ||
        !name ||
        name.length > 100 ||
        /[. ]$|[\\/:*?"<>|\x00-\x1f]|^\.git$|^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) ||
        typeof createBranch !== 'boolean'
      )
        fail(400, '请填写单个文件夹名，不能包含路径、保留名、末尾空格或句点。');
      if (current.operation || current.mergeHead || !current.head) fail(409, '请先完成当前操作或首次提交。');
      const identity = await planIdentity(repo, repositories, parent, branch, createBranch);
      const target = path.join(parent, name);
      if (
        !same(path.dirname(target), parent) ||
        (await optional(target)) ||
        repositories.some((r) => same(r.root, target))
      )
        fail(409, '目标目录已存在或已登记。请核对已有目录，或使用新的目录名。');
      const token = randomUUID();
      for (const [key, item] of plans) if (item.expires <= Date.now()) plans.delete(key);
      if (plans.size >= 24) plans.delete(plans.keys().next().value);
      plans.set(id, {
        registry: repositories,
        owner,
        identity,
        token,
        target,
        parent,
        branch,
        createBranch,
        revision: current.revision,
        expires: Date.now() + 600000,
      });
      return { token, target, branch, createBranch, tip: identity.tip };
    }
    const plan = plans.get(id);
    if (
      !plan ||
      plan.owner !== owner ||
      plan.registry !== repositories ||
      plan.token !== value.token ||
      plan.expires <= Date.now()
    )
      fail(409, '请重新预览工作树。');
    const { target, branch, createBranch, identity } = plan;
    if (action === 'worktree-create') {
      if (
        plan.targetId ||
        plan.revision !== current.revision ||
        identity.commonId !== (await directory(identity.common)) ||
        JSON.stringify(identity) !==
          JSON.stringify(await planIdentity(repo, repositories, plan.parent, branch, createBranch))
      )
        changed();
      verify();
      if (identity.parentId !== (await parentIdentity(plan.parent, repositories))) changed();
      await mkdir(target, { mode: 0o700 }).catch((error) => {
        if (error.code === 'EEXIST') fail(409, '目标目录已被占用，未覆盖原有内容。');
        throw error;
      });
      try {
        plan.targetId = await directory(target);
        verify();
        if (
          identity.parentId !== (await parentIdentity(plan.parent, repositories)) ||
          (await directory(target)) !== plan.targetId ||
          (await readdir(target)).length
        )
          changed();
        // Never force, remove or prune. Separate metadata creation and checkout to verify both links first.
        const safe = ['-c', 'core.hooksPath=' + path.join(target, '.git'), '-c', 'submodule.recurse=false'];
        await git(repo.root, [
          ...safe,
          // The ownership check validates absolute forward and backward links.
          // Override only this invocation, leaving the user's preference intact.
          '-c',
          'worktree.useRelativePaths=false',
          'worktree',
          'add',
          '--no-checkout',
          ...(createBranch ? ['-b', branch] : []),
          '--',
          target,
          createBranch ? identity.tip : branch,
        ]);
        verify();
        await verifyCreated(plan, repo, repositories);
        if ((await readdir(target)).some((name) => name !== '.git')) changed();
        await git(target, [...safe, 'read-tree', '-m', '-u', 'HEAD']);
        await verifyCreated(plan, repo, repositories);
        if (await git(target, ['status', '--porcelain', '-z', '--untracked-files=all'])) changed();
        plan.complete = true;
      } catch (error) {
        fail(
          error.status || 409,
          '创建未完成，请核对 ' + target + '。保留现场，未自动删除目录。' + error.message,
        );
      }
    }
    if (!plan.complete) fail(409, '只允许补登记已经完整创建的工作树。');
    await verifyCreated(plan, repo, repositories);
    verify();
    if (repositories.some((r) => same(r.root, target))) fail(409, '工作树已登记。');
    try {
      await register(target, () => verifyCreated(plan, repo, repositories));
    } catch (error) {
      verify();
      fail(409, '工作树已创建，登记失败。请补登记或通过“登记仓库”选择 ' + target + '。' + error.message);
    }
    plans.delete(id);
    return { notice: '已私有登记工作树 ' + target + '。可在顶部切换仓库。' };
  };
}
