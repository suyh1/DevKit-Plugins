// Keep original service offsets intact. Patch operations and paired replacements refer to these offsets.
export function diffRows(text: string) {
  let old = 0,
    next = 0,
    inside = false,
    added = 0,
    removed = 0,
    first = -1;
  const rows = text.split('\n').map((line, i) => {
    const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (header) {
      if (first < 0) first = i;
      inside = true;
      old = Number(header[1]);
      next = Number(header[2]);
      return { line, tone: 'hunk', number: '' };
    }
    if (line.startsWith('diff --git ')) inside = false;
    if (inside) {
      if (line.startsWith('+')) {
        added++;
        return { line, tone: 'added', number: String(next++) };
      }
      if (line.startsWith('-')) {
        removed++;
        return { line, tone: 'removed', number: String(old++) };
      }
      if (line.startsWith(' ')) {
        old++;
        return { line, tone: '', number: String(next++) };
      }
    }
    return { line, tone: /^(diff --git|index |--- |\+\+\+ |\\ )/.test(line) ? 'meta' : '', number: '' };
  });
  return { rows, added, removed, first };
}

export function pickedFiles(checked: string[], key: string, value: boolean) {
  return value ? [...new Set([...checked, key])] : checked.filter((path) => path !== key);
}
