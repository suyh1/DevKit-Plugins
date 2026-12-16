import { fail, git } from './git-command.mjs';

// All offsets are line numbers in the exact server-issued patch. Use latin1 as a byte mapping.
export function parseLines(raw, file, staged) {
  if (
    raw.length > 384 * 1024 ||
    file.submodule ||
    (staged ? file.index : file.work) !== 'M' ||
    !Buffer.from(raw.toString('utf8')).equals(raw)
  )
    return null;
  const rows = raw.toString('latin1').match(/[^\n]*\n/g) || [];
  const first = rows.findIndex((s) => s.startsWith('@@ '));
  if (first < 1) return null;
  const header = rows.slice(0, first).join('');
  if (
    !/^index [a-f0-9]+\.\.[a-f0-9]+ 100(?:644|755)$/m.test(header) ||
    /^(old mode|new mode|deleted file mode|new file mode) /m.test(header)
  )
    return null;
  const groups = [],
    hunks = [];
  let current;
  for (let i = first; i < rows.length; i++) {
    const row = rows[i];
    if (row.startsWith('@@ ')) {
      const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(row);
      if (!m) return null;
      current = { before: Number(m[1]), after: Number(m[2]), lines: [] };
      hunks.push(current);
      continue;
    }
    if (!current || !' +-'.includes(row[0])) return null;
    const index = i;
    const content = row + (rows[i + 1]?.startsWith('\\ ') ? rows[++i] : '');
    current.lines.push({ content, index, type: row[0] });
  }
  for (const h of hunks) {
    for (let i = 0; i < h.lines.length;) {
      if (h.lines[i].type === ' ') {
        i++;
        continue;
      }
      const deleted = [],
        added = [];
      while (h.lines[i]?.type === '-') deleted.push(h.lines[i++].index);
      while (h.lines[i]?.type === '+') added.push(h.lines[i++].index);
      // Treat the changed portion as one replacement. Extra insertions/deletions remain independent.
      const n = Math.min(deleted.length, added.length);
      if (n) groups.push([...deleted.slice(0, n), ...added.slice(0, n)]);
      for (const index of deleted.slice(n)) groups.push([index]);
      for (const index of added.slice(n)) groups.push([index]);
    }
  }
  return { groups, header, hunks };
}

export async function prepareLines(root, raw, file, staged, selection) {
  const parsed = parseLines(raw, file, staged);
  if (!parsed || !Array.isArray(selection) || !selection.length || selection.length > parsed.groups.length)
    fail(400, '请选择完整文本预览中的行。');
  const ids = new Set(selection),
    chosen = new Set();
  for (const group of parsed.groups) if (ids.delete(group[0])) for (const i of group) chosen.add(i);
  if (ids.size || !chosen.size) fail(400, '选择范围已变化，请重新核对。');
  let patch = parsed.header,
    offset = 0;
  for (const hunk of parsed.hunks) {
    if (!hunk.lines.some((row) => chosen.has(row.index))) continue;
    let body = '',
      left = 0,
      right = 0;
    for (const { type, content, index } of hunk.lines) {
      if (type === ' ' || chosen.has(index)) {
        body += content;
        if (type !== '+') left++;
        if (type !== '-') right++;
      } else if (type === (staged ? '+' : '-')) {
        body += ' ' + content.slice(1);
        left++;
        right++;
      }
    }
    // A zero-length side starts immediately before the first insertion/deletion.
    const ref = staged ? hunk.after : hunk.before;
    const origin = ref + ((staged ? right : left) === 0 ? 1 : 0);
    const old = origin + (staged ? offset : 0) - (left ? 0 : 1);
    const next = origin + (staged ? 0 : offset) - (right ? 0 : 1);
    patch += '@@ -' + old + ',' + left + ' +' + next + ',' + right + ' @@\n' + body;
    offset += staged ? left - right : right - left;
  }
  const input = Buffer.from(patch, 'latin1');
  await git(root, ['apply', '--cached', '--check', '--whitespace=nowarn', ...(staged ? ['--reverse'] : []), '-'], {
    input,
  });
  return input;
}
