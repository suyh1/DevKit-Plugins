import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { access, lstat, open, readFile, readdir, realpath, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fail, parse } from './rules.mjs';

const execute = promisify(execFile);
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
Object.assign(env, { GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C' });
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
export async function inspect(root, relative, remote) {
  const { folder, repo, hash, file } = await configInfo(root, relative);
  const top = (await git(folder, ['rev-parse', '--show-toplevel'])).replace(/\r?\n$/, '');
  if (path.resolve(top) !== folder) fail('不是独立仓库的根目录。');
  const key = 'remote.' + remote;
  const local = async (name) =>
    values(await git(folder, ['config', '--file', file, '--no-includes', '-z', '--get-all', key + '.' + name], true));
  const urls = await local('url');
  if (!urls.length) fail('没有本地远端 ' + remote);
  if (urls.length !== 1) fail('存在多个远端地址。');
  const old = urls[0];
  try {
    parse(old);
  } catch {
    fail('地址含凭据或格式不支持，已隐藏。');
  }
  const remotes = (await git(folder, ['remote']))
    .trim()
    .split(/\r?\n/)
    .filter((s) => /^[\w.-]{1,100}$/.test(s));
  const push = await local('pushurl');
  if (push.length) {
    let pushUrl;
    try {
      if (push.length === 1) pushUrl = parse(push[0]).full;
    } catch {}
    return { old, remotes, push: pushUrl || '已隐藏', reason: '独立推送地址，已跳过' };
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
  return { repo, hash, old, remotes };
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
    lastCheck = 0;
  for (let i = 0; i < queue.length; i++) {
    // The host revalidates the signed package on each authorization.
    if (Date.now() - lastCheck >= 250) {
      authorize();
      lastCheck = Date.now();
    }
    if (rows.length > 500) fail('项目超过 500 个，请选择更小的目录。');
    const relative = queue[i];
    let files;
    try {
      files = await readdir(await resolve(root, relative), { withFileTypes: true });
    } catch (e) {
      rows.push({ relative, reason: reason(e) });
      continue;
    }
    const names = new Set(files.map((f) => f.name));
    if (names.has('.git')) {
      try {
        rows.push({ relative, ...(await inspect(root, relative, rule.remote)) });
      } catch (e) {
        rows.push({ relative, reason: reason(e) });
      }
    } else if (names.has('HEAD') && names.has('objects') && names.has('refs')) {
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
  if (rows.length > 500) fail('项目超过 500 个，请选择更小的目录。');
  return { rows, ignored, skipped };
}

// Hold Git's config.lock while Git edits the private copy, then publish
// atomically only if the exact previewed repository and config still match.
export async function writeRemote(root, row, remote, authorize) {
  const current = await inspect(root, row.relative, remote);
  if (current.repo !== row.repo || current.hash !== row.hash || current.old !== row.old || current.reason)
    fail('预览后配置已变更，请重新预览。');
  const info = await configInfo(root, row.relative),
    lock = info.file + '.lock';
  if (info.repo !== row.repo || info.hash !== row.hash) fail('配置已变化。');
  authorize();
  const handle = await open(lock, 'wx', info.mode);
  let replaced = false;
  try {
    try {
      await handle.writeFile(info.bytes);
    } finally {
      await handle.close();
    }
    const key = 'remote.' + remote + '.url';
    await git(info.folder, ['config', '--file', lock, '--fixed-value', '--replace-all', key, row.next, row.old]);
    const checked = await git(info.folder, ['config', '--file', lock, '-z', '--get-all', key]);
    const latest = await configInfo(root, row.relative);
    if (checked !== row.next + '\0' || latest.hash !== row.hash || latest.repo !== row.repo)
      fail('核对配置失败，请重新预览。');
    authorize();
    await rename(lock, info.file);
    replaced = true;
    const result = await inspect(root, row.relative, remote);
    if (result.old !== row.next || result.reason) fail('写入后核验失败，请核对当前配置。');
  } catch (error) {
    error.replaced = replaced;
    throw error;
  } finally {
    if (!replaced) await unlink(lock).catch(() => {});
  }
}
