import { git, fail, patches } from './git-command.mjs';
import { visibleCommit } from './git-operations.mjs';

const traceLimit = 384 * 1024;

// Count oversized text files across all pages without reading any file bodies.
// Deleted files use the old blob. A change can exceed the limit on either side.
async function classifyFiles(root, files) {
  const ids = new Set();
  for (const file of files) {
    if (file.binary) continue;
    if (/^100(?:644|755)$/.test(file.oldMode)) ids.add(file.before);
    if (/^100(?:644|755)$/.test(file.newMode)) ids.add(file.after);
  }
  if (!ids.size) return;
  const sizes = (
    await git(root, ['cat-file', '--batch-check=%(objectsize)'], {
      input: [...ids].join('\n') + '\n',
    })
  )
    .trimEnd()
    .split('\n');
  if (sizes.length !== ids.size || sizes.some((size) => !/^\d+$/.test(size)))
    fail(409, '部分文件对象不可用，无法准确统计大小。请补全本地对象后重试。');
  const large = new Set([...ids].filter((_, i) => Number(sizes[i]) > traceLimit));
  for (const file of files) {
    file.oversized = !file.binary && (large.has(file.before) || large.has(file.after));
  }
}

function checkedPath(file) {
  if (
    typeof file !== 'string' ||
    !file ||
    file.length > 4096 ||
    file.includes('\0') ||
    file.split('/').some((part) => !part || part === '.' || part === '..')
  )
    fail(400, '请选择一个提交中的文件。');
  return file;
}

async function reviewEndpoints(root, head, { base, target, mode }) {
  await visibleCommit(root, head, target);
  if (mode === 'commit') {
    const parents = (await git(root, ['log', '-1', '--format=%P', target, '--'])).trim();
    if (!parents && (await git(root, ['cat-file', 'commit', target])).split('\n\n')[0].includes('\nparent '))
      fail(409, '浅克隆缺少上一个版本，请补全历史。');
    return { from: parents.split(' ')[0], target };
  }
  await visibleCommit(root, head, base);
  if (mode === 'direct') return { from: base, target };
  if (mode !== 'fork') fail(400, '请选择比较方式。');
  if ((await git(root, ['rev-parse', '--is-shallow-repository'])).trim() === 'true')
    fail(409, '浅克隆无法确认分叉点，请切换到两个版本的差异。');
  const result = await git(root, ['merge-base', '--all', base, target], {
    allowOne: true,
  });
  const ancestors = result?.trim().split('\n');
  if (ancestors?.length !== 1) fail(409, '没有唯一共同祖先，请切换到两个版本的差异。');
  return { from: ancestors[0], target };
}

export async function compareFiles(root, head, value) {
  const { from, target } = await reviewEndpoints(root, head, value);
  const range = from
    ? ['diff', ...patches, from, target]
    : ['diff-tree', '-r', '--root', '--no-commit-id', ...patches, target];
  if (value.path !== undefined) {
    const text = await git(root, [...range, '--patch', '--', checkedPath(value.path)], { preview: true });
    return {
      from,
      target,
      text,
      truncated: text.endsWith('… 差异较大，仅显示前段。'),
    };
  }
  const fields = (await git(root, [...range, '--raw', '--numstat', '--no-abbrev', '-z', '--'])).split('\0');
  let i = 0;
  const files = [];
  while (fields[i]?.startsWith(':')) {
    const [oldMode, newMode, before, after, status] = fields[i++].slice(1).split(' ');
    const path = fields[i++];
    files.push({ path, status, before, after, oldMode, newMode });
  }
  for (const file of files) {
    const stat = /^([0-9]+|-)\t([0-9]+|-)\t([\s\S]+)$/.exec(fields[i++]);
    if (!stat || stat[3] !== file.path) fail(409, '文件统计与差异不一致，请刷新后重试。');
    file.binary = stat[1] === '-';
    if (!file.binary) {
      file.added = Number(stat[1]);
      file.removed = Number(stat[2]);
    }
  }
  await classifyFiles(root, files);
  return { from, target, files };
}

export async function traceLine(root, head, { commit, path, line }) {
  await visibleCommit(root, head, commit);
  checkedPath(path);
  if (!Number.isSafeInteger(line) || line < 1 || line > 400000) fail(400, '请选择有效行号。');
  const entry = await git(root, ['ls-tree', '-z', '--long', commit, '--', path]);
  const match = /^100(?:644|755) blob ([a-f0-9]+) +(\d+)\t/.exec(entry);
  if (!match || entry.slice(match[0].length) !== path + '\0') fail(400, '仅能追溯普通文件。');
  if (Number(match[2]) > traceLimit) fail(413, '此文件超过 384 KiB，请查看文件提交历史。');
  const bytes = await git(root, ['cat-file', 'blob', match[1]], {
    bytes: true,
    limit: traceLimit,
  });
  if (bytes.includes(0) || !Buffer.from(bytes.toString('utf8')).equals(bytes))
    fail(400, '仅支持 UTF-8 文本。');
  let lines = bytes.length && bytes.at(-1) !== 10 ? 1 : 0;
  for (const byte of bytes) if (byte === 10) lines++;
  if (line > lines) fail(400, '此版本中没有所选行，请检查文件历史。');
  const output = await git(root, [
    'blame',
    '--no-textconv',
    '--line-porcelain',
    '-L',
    line + ',' + line,
    commit,
    '--',
    path,
  ]);
  const field = (key) =>
    output
      .split('\n')
      .find((s) => s.startsWith(key + ' '))
      ?.slice(key.length + 1);
  const [id, original] = output.split(' ', 2);
  const previous = field('previous');
  // Git quotes paths containing tabs, quotes or control characters. Do not guess their encoded forms.
  const decode = (s) => {
    if (!s?.startsWith('"')) return s;
    try {
      return JSON.parse(s);
    } catch {
      return undefined;
    }
  };
  return {
    id,
    line: Number(original),
    author: field('author'),
    time: Number(field('author-time')) * 1000,
    subject: field('summary'),
    path: decode(field('filename')),
    previous: previous
      ? {
          commit: previous.split(' ')[0],
          path: decode(previous.slice(previous.indexOf(' ') + 1)),
        }
      : null,
  };
}

export async function fileHistory(root, head, { commit, path }) {
  await visibleCommit(root, head, commit);
  checkedPath(path);
  const raw = await git(root, [
    'log',
    '--follow',
    '--topo-order',
    '--no-show-signature',
    '--format=%H%x00%an%x00%aI%x00%s',
    '--name-status',
    '-z',
    '-51',
    commit,
    '--',
    path,
  ]);
  const fields = raw.split('\0'),
    rows = [];
  let i = 0;
  while (fields[i] && rows.length <= 50) {
    const [id, author, date, subject] = fields.slice(i, i + 4);
    i += 4;
    const status = fields[i++]?.trim();
    if (!/^[a-f0-9]{40,64}$/.test(id) || !status) break;
    const old = fields[i++];
    const file = /^[RC]/.test(status) ? fields[i++] : old;
    // --follow can return C100 even when the original file still exists.
    // A copied file starts a new history. Do not present it as a rename.
    const copied = status.startsWith('C');
    rows.push({
      id,
      author,
      date,
      subject,
      path: file,
      ...(copied ? { copiedFrom: old } : old !== file ? { renamedFrom: old } : {}),
    });
    if (status === 'A' || copied) break;
  }
  return { rows: rows.slice(0, 50), more: rows.length > 50 };
}
