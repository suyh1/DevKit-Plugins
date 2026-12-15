import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { access, lstat, open, readFile, readdir, realpath, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fail, parse, supportedRemote, overlaps, targetName } from './rules.mjs';

const execute = promisify(execFile);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
Object.assign(env, {
  GIT_TERMINAL_PROMPT: '0',
  GIT_OPTIONAL_LOCKS: '0',
  GIT_NO_LAZY_FETCH: '1',
  LC_ALL: 'C',
});
let binary;
export async function gitReady() {
  if (binary) return;
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!path.isAbsolute(dir)) continue;
    const file = path.join(dir, process.platform === 'win32' ? 'git.exe' : 'git');
    try {
      await access(file, 1);
      const { stdout } = await execute(file, ['--version'], { env, windowsHide: true, timeout: 5000 });
      const [, major, minor] = /version (\d+)\.(\d+)/.exec(stdout) ?? [];
      if (+major > 2 || (+major === 2 && +minor >= 30)) {
        binary = file;
        return;
      }
    } catch {}
  }
  fail('请在共享主机安装 Git 2.30 或更高版本，并检查 PATH。', 503);
}
async function git(cwd, args, optional = false) {
  try {
    const { stdout } = await execute(binary, ['--no-pager', ...args], {
      cwd,
      env,
      windowsHide: true,
      timeout: 10000,
      maxBuffer: 1024 * 1024,
    });
    return stdout;
  } catch (error) {
    if (optional && error.code === 1) return '';
    fail('Git 读取或写入失败，请检查配置、仓库所有权和权限。');
  }
}
const stat = async (file) =>
  lstat(file).catch((e) => {
    if (e.code !== 'ENOENT') throw e;
  });
const identity = (info) => [info.dev, info.ino, info.birthtimeMs].join('/');
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const inside = (root, file) => {
  const relative = path.relative(root, file);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};
export async function checkRoot(location) {
  if (!path.isAbsolute(location)) fail('请选择主机上的绝对路径。');
  const root = await realpath(location);
  const info = await lstat(root);
  if (
    !info.isDirectory() ||
    root === path.parse(root).root ||
    root.split(path.sep).some((p) => p.toLowerCase() === '.git')
  )
    fail('请选择项目父目录，不能授权磁盘根目录或 Git 内部目录。');
  return { path: root, identity: identity(info) };
}
async function resolve(root, relative) {
  const folder = path.resolve(root.path, relative);
  if (
    !inside(root.path, folder) ||
    (await realpath(folder)) !== folder ||
    identity(await lstat(root.path)) !== root.identity
  )
    fail('目录已移动或超出授权范围，请重新授权。');
  return folder;
}
async function configInfo(root, relative) {
  const folder = await resolve(root, relative),
    dot = path.join(folder, '.git');
  const info = await lstat(dot);
  if (!info.isDirectory() || info.isSymbolicLink() || (await realpath(dot)) !== dot)
    fail('跳过子模块、关联工作树或链接。');
  for (const name of ['commondir', 'worktrees', 'config.worktree'])
    if (await stat(path.join(dot, name))) fail('跳过共用配置或关联工作树。');
  const file = path.join(dot, 'config'),
    meta = await lstat(file);
  if (!meta.isFile() || meta.nlink !== 1 || meta.size > 1024 * 1024 || (await realpath(file)) !== file)
    fail('跳过链接或异常配置文件。');
  const bytes = await readFile(file);
  return { folder, file, bytes, mode: meta.mode & 0o777, repo: identity(info), hash: digest(bytes) };
}
function values(text) {
  return text ? text.slice(0, -1).split('\0') : [];
}
export const maxRows = 2000;

// Only enumerate remotes stored directly in this repository. Included or
// inherited settings must never become new write targets.
async function readRemotes(root, relative) {
  const info = await configInfo(root, relative);
  const { folder, file } = info;
  const top = (await git(folder, ['rev-parse', '--show-toplevel'])).replace(/\r?\n$/, '');
  if (path.resolve(top) !== folder) fail('不是独立仓库的根目录。');
  const entries = values(
    await git(
      folder,
      ['config', '--file', file, '--no-includes', '-z', '--get-regexp', '^remote\\..*\\.[^.]+$'],
      true,
    ),
  );
  const remotes = new Map();
  for (const entry of entries) {
    const split = entry.indexOf('\n');
    const key = split < 0 ? entry : entry.slice(0, split);
    const dot = key.lastIndexOf('.');
    const name = key.slice('remote.'.length, dot);
    if (!remotes.has(name)) remotes.set(name, { urls: [], push: [], fetch: [] });
    const value = split < 0 ? '' : entry.slice(split + 1);
    if (key.slice(dot + 1) === 'url') remotes.get(name).urls.push(value);
    if (key.slice(dot + 1) === 'fetch') remotes.get(name).fetch.push(value);
    if (key.slice(dot + 1) === 'pushurl') remotes.get(name).push.push(value);
  }
  return { folder, repo: info.repo, hash: info.hash, remotes };
}

async function inspectRemote({ folder, repo, hash, remotes }, remote) {
  if (!remote || !supportedRemote(remote)) fail('远端名称无效。');
  const key = 'remote.' + remote;
  const { urls = [], push } = remotes.get(remote) ?? {};
  if (!urls.length) fail('没有本地远端 ' + remote);
  if (urls.length !== 1) fail('存在多个远端地址。');
  const old = urls[0];
  try {
    parse(old);
  } catch {
    fail('地址含凭据或格式不支持，已隐藏。');
  }
  if (push.length) {
    let pushUrl;
    try {
      if (push.length === 1) pushUrl = parse(push[0]).full;
    } catch {}
    return { old, push: pushUrl || '已隐藏', reason: '独立推送地址，已跳过' };
  }
  // Reject inherited remotes and rewrite rules even if only the NEW address
  // would be rewritten. No network or credential helper is invoked.
  const config = await git(
    folder,
    [
      'config',
      '-z',
      '--get-regexp',
      '^(url\\..*\\.(insteadof|pushinsteadof)|remote\\..*\\.pushurl|core\\.(worktree|bare))$',
    ],
    true,
  );
  if (
    values(config).some((entry) => {
      const [name, value] = entry.split('\n');
      return (
        name.startsWith('url.') ||
        name === key + '.pushurl' ||
        name === 'core.worktree' ||
        (name === 'core.bare' && value !== 'false')
      );
    })
  )
    fail('存在地址重写、独立推送或特殊工作树配置。');
  for (const args of [[], ['--push']]) {
    const actual = await git(folder, ['remote', 'get-url', '--all', ...args, remote]);
    if (actual.replace(/\r?\n$/, '') !== old) fail('生效地址与仓库配置不一致。');
  }
  return { repo, hash, old };
}
export async function inspect(root, relative, remote, alternate) {
  const info = await readRemotes(root, relative);
  if (alternate && info.remotes.has(alternate)) {
    if (info.remotes.has(remote)) fail('新旧远端同时存在，请核对名称。');
    remote = alternate;
  }
  return { ...(await inspectRemote(info, remote)), remote };
}
export function reason(error) {
  return error.display
    ? error.message
    : error.code === 'EEXIST'
      ? '配置已锁定，请稍后重试。'
      : '目录或配置不可访问，请检查权限。';
}
export async function scan(root, rule, authorize) {
  await gitReady();
  const queue = ['.'],
    rows = [];
  let skipped = 0,
    ignored = 0,
    lastCheck = 0,
    projects = 0;
  const remotes = new Set();
  function checkAccess() {
    // The host revalidates the signed package on each authorization.
    if (Date.now() - lastCheck >= 250) {
      authorize();
      lastCheck = Date.now();
    }
  }
  for (let i = 0; i < queue.length; i++) {
    checkAccess();
    const relative = queue[i];
    let files;
    try {
      files = await readdir(await resolve(root, relative), { withFileTypes: true });
    } catch (e) {
      if (++projects > 500) fail('项目超过 500 个，请选择更小的目录。');
      rows.push({ relative, reason: reason(e) });
      continue;
    }
    const names = new Set(files.map((f) => f.name));
    const bare = names.has('HEAD') && names.has('objects') && names.has('refs');
    if ((names.has('.git') || bare) && ++projects > 500) fail('项目超过 500 个，请选择更小的目录。');
    if (names.has('.git')) {
      let info;
      try {
        info = await readRemotes(root, relative);
      } catch (e) {
        rows.push({ relative, reason: reason(e) });
      }
      if (info) {
        const available = [...info.remotes.keys()];
        const targets = rule.remote ? [rule.remote] : available;
        if (rows.length + targets.length > maxRows) fail('远端超过 2000 个，请缩小扫描范围或指定远端名称。');
        for (const name of available) if (supportedRemote(name)) remotes.add(name);
        if (!targets.length) rows.push({ relative, reason: '未配置本地远端' });
        for (const remote of targets) {
          checkAccess();
          if (!supportedRemote(remote)) {
            rows.push({ relative, reason: '远端名称格式不支持，已隐藏。' });
            continue;
          }
          try {
            rows.push({ relative, remote, ...(await inspectRemote(info, remote)) });
          } catch (e) {
            rows.push({ relative, remote, reason: reason(e) });
          }
        }
      }
    } else if (bare) {
      rows.push({ relative, reason: '裸仓库，已跳过' });
      continue;
    } else ignored++;

    if (i > 0 && !rule.recursive) continue;
    for (const file of files) {
      if (file.isSymbolicLink()) {
        skipped++;
        continue;
      }
      if (!file.isDirectory() || file.name.toLowerCase() === '.git') continue;
      if (['node_modules', '.venv', 'vendor', 'target', 'dist', 'build'].includes(file.name)) {
        skipped++;
        continue;
      }
      if (queue.length >= 20000) fail('目录超过 20000 个，请缩小扫描范围。');
      queue.push(path.join(relative, file.name));
    }
  }
  if (rows.length > maxRows) fail('远端超过 2000 个，请缩小扫描范围或指定远端名称。');
  return { rows, ignored, skipped, remotes: [...remotes] };
}

// Ask Git to move remote-tracking refs, symbolic HEAD, fetch refspecs and
// upstream configuration together. No repository hook is needed for this.
async function renameState(info) {
  const names = new Set([...info.remotes.keys(), ...lines(await git(info.folder, ['remote']))]);
  const refs = lines(
    await git(info.folder, [
      'for-each-ref',
      '--format=%(refname:strip=2) %(objectname) %(symref)',
      'refs/remotes/',
    ]),
  );
  const tracking = values(
    await git(
      info.folder,
      ['config', '-z', '--get-regexp', '^(branch\\..*\\.(remote|pushremote)|remote\\.pushdefault)$'],
      true,
    ),
  );
  return { names, refs, tracking };
}
const lines = (s) => s.split(/\r?\n/).filter(Boolean);

function checkRename({ names, refs, tracking }, { remote, nextRemote }) {
  targetName(remote);
  if (!names.has(remote)) fail('原远端已不存在，请重新预览。');
  for (const name of names) {
    if (overlaps(name, nextRemote)) fail('新远端名称已存在或与现有名称冲突，请另选名称。');
    if (name !== remote && overlaps(name, remote)) fail('原远端与其他远端共用跟踪分支路径，请单独核对。');
  }
  if (refs.some((ref) => overlaps(ref.split(' ')[0], nextRemote)))
    fail('新名称下已有远端跟踪分支，请另选名称。');
  if (tracking.some((entry) => entry.endsWith('\n' + nextRemote)))
    fail('已有分支或推送配置使用该名称，请先核对。');
}

export async function checkRenames(root, rows, authorize) {
  const changes = rows.filter((row) => row.nextRemote && !row.reason);
  for (const [relative, group] of Map.groupBy(changes, (row) => row.relative)) {
    authorize();
    try {
      const info = await readRemotes(root, relative);
      const state = await renameState(info);
      for (const row of group) {
        try {
          if (row.repo !== info.repo || row.hash !== info.hash) fail('配置已变化，请重新预览。');
          checkRename(state, row);
        } catch (error) {
          row.reason = reason(error);
        }
      }
    } catch (error) {
      for (const row of group) row.reason = reason(error);
    }
  }
}

async function renameRemote(info, from, to) {
  await git(info.folder, [
    '-c',
    'core.hooksPath=' + path.join(info.folder, '.git', 'config'),
    '-c',
    'core.fsmonitor=false',
    'remote',
    'rename',
    '--',
    from,
    to,
  ]);
}

function verifyTracking(before, after, from, to) {
  const refs = new Set(after.refs);
  const tracking = new Set(after.tracking);
  for (const ref of before.refs) {
    if (!ref.startsWith(from + '/')) continue;
    const moved = (to + ref.slice(from.length)).replace(
      ' refs/remotes/' + from + '/',
      ' refs/remotes/' + to + '/',
    );
    if (!refs.has(moved) || (from !== to && refs.has(ref))) fail('远端跟踪分支未完整迁移。');
  }
  for (const entry of before.tracking) {
    if (entry.endsWith('\n' + from) && !tracking.has(entry.slice(0, -from.length) + to))
      fail('分支的上游或推送设置未完整迁移。');
  }
}

export async function writeRemotes(root, rows, authorize) {
  const changes = rows.filter((row) => row.nextRemote);
  if (!changes.length) return writeAddresses(root, rows, authorize);
  const { relative, repo, hash } = rows[0];
  let current = await readRemotes(root, relative);
  if (current.repo !== repo || current.hash !== hash) fail('预览后配置已变更，请重新预览。');
  const before = await renameState(current);
  for (const row of rows) {
    const checked = await inspectRemote(current, row.remote);
    if (checked.old !== row.old || checked.reason || row.hash !== hash || row.repo !== repo)
      fail('预览后配置已变更，请重新预览。');
    if (row.nextRemote) checkRename(before, row);
  }
  const completed = [];
  try {
    for (const row of changes) {
      const latest = await configInfo(root, relative);
      if (latest.repo !== repo || latest.hash !== current.hash) fail('配置已变化，请重新预览。');
      if (await stat(latest.file + '.lock')) fail('配置已锁定，请稍后重试。');
      authorize();
      const fetch = current.remotes
        .get(row.remote)
        .fetch.map((spec) =>
          spec.replace(':refs/remotes/' + row.remote + '/', ':refs/remotes/' + row.nextRemote + '/'),
        );
      await renameRemote(current, row.remote, row.nextRemote);
      completed.push(row);
      current = await readRemotes(root, relative);
      if (current.repo !== repo || current.remotes.has(row.remote)) fail('远端改名后核验失败。');
      if (JSON.stringify(current.remotes.get(row.nextRemote)?.fetch) !== JSON.stringify(fetch))
        fail('远端跟踪分支的拉取规则未完整迁移。');
      const renamed = await inspectRemote(current, row.nextRemote);
      if (renamed.old !== row.old || renamed.reason) fail('远端改名后地址不一致。');
      verifyTracking(before, await renameState(current), row.remote, row.nextRemote);
    }
    const updates = rows
      .filter((row) => row.old !== row.next)
      .map((row) => ({
        ...row,
        remote: row.nextRemote ?? row.remote,
        hash: current.hash,
      }));
    if (updates.length) await writeAddresses(root, updates, authorize);
  } catch (error) {
    // Git acquires its own config locks. Reverse completed renames only if
    // nothing else changed and the URL transaction hasn't been published.
    if (error.replaced) throw error;
    try {
      for (const row of completed.reverse()) {
        const latest = await readRemotes(root, relative);
        if (latest.repo !== repo || latest.hash !== current.hash || latest.remotes.has(row.remote))
          throw error;
        await renameRemote(latest, row.nextRemote, row.remote);
        current = await readRemotes(root, relative);
      }
      const restored = await readRemotes(root, relative);
      if (restored.repo !== repo || restored.hash !== current.hash) throw error;
      const after = await renameState(restored);
      for (const row of changes) {
        if (!restored.remotes.has(row.remote) || restored.remotes.has(row.nextRemote)) throw error;
        verifyTracking(before, after, row.remote, row.remote);
      }
    } catch {
      error.replaced = true;
      error.display = true;
      error.message = '改名未完整完成，请核对远端名称、地址和分支跟踪设置。';
    }
    throw error;
  }
}

// Hold Git's config.lock while Git edits the private copy, then publish
// atomically only if the exact previewed repository and config still match.
async function writeAddresses(root, rows, authorize) {
  const [first] = rows;
  const current = await readRemotes(root, first.relative);
  for (const row of rows) {
    if (current.repo !== row.repo || current.hash !== row.hash) fail('预览后配置已变更，请重新预览。');
    const checked = await inspectRemote(current, row.remote);
    if (checked.old !== row.old || checked.reason) fail('预览后配置已变更，请重新预览。');
  }
  const info = await configInfo(root, first.relative),
    lock = info.file + '.lock';
  if (info.repo !== first.repo || info.hash !== first.hash) fail('配置已变化。');
  authorize();
  const handle = await open(lock, 'wx', info.mode);
  let replaced = false;
  try {
    try {
      await handle.writeFile(info.bytes);
    } finally {
      await handle.close();
    }
    for (const row of rows) {
      const key = 'remote.' + row.remote + '.url';
      await git(info.folder, [
        'config',
        '--file',
        lock,
        '--fixed-value',
        '--replace-all',
        key,
        row.next,
        row.old,
      ]);
      const checked = await git(info.folder, ['config', '--file', lock, '-z', '--get-all', key]);
      if (checked !== row.next + '\0') fail('核对配置失败，请重新预览。');
    }
    const latest = await configInfo(root, first.relative);
    if (latest.hash !== first.hash || latest.repo !== first.repo) fail('核对配置失败，请重新预览。');
    authorize();
    await rename(lock, info.file);
    replaced = true;
    const updated = await readRemotes(root, first.relative);
    for (const row of rows) {
      const result = await inspectRemote(updated, row.remote);
      if (result.old !== row.next || result.reason) fail('写入后核验失败，请核对当前配置。');
    }
  } catch (error) {
    error.replaced = replaced;
    throw error;
  } finally {
    if (!replaced) await unlink(lock).catch(() => {});
  }
}
