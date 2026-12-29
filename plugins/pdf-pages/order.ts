export function parsePages(raw: string, a: number, b: number) {
  const order: { file: 'A' | 'B'; page: number; angle: number }[] = [];
  const seen = new Set<string>();
  if (raw.length > 4000) throw Error('页码表达式过长。');
  const expression = raw.trim().toUpperCase();
  if (expression === 'A:*,B:*' && !b) throw Error('合并全部页前请选择 PDF B。');
  const plan = expression === 'A:*,B:*' ? 'A:1-' + a + ',B:1-' + b : expression || 'A:1-' + a;
  for (const part of plan.split(/[,，]/)) {
    const match = /^(?:([AB]):)?([1-9]\d{0,3})(?:-([1-9]\d{0,3}))?(?:@(0|90|180|270))?$/.exec(part.trim());
    if (!match) throw Error('页码格式无效，例如 A:3-1,B:2@90。');
    const file = match[1] === 'B' ? 'B' : 'A',
      start = Number(match[2]),
      end = Number(match[3] || match[2]);
    if (Math.max(start, end) > (file === 'A' ? a : b)) throw Error(file + ' 文件的页码越界或未选择该文件。');
    for (let i = start; ; i += end > start ? 1 : -1) {
      if (seen.has(file + i)) throw Error('页码重复，请核对 ' + file + ' 第 ' + i + ' 页。');
      if (order.length >= 250) throw Error('每次最多输出 250 页。');
      order.push({ file, page: i, angle: Number(match[4] ?? 0) });
      seen.add(file + i);
      if (i === end) break;
    }
  }
  return order;
}

// Older workers only recorded the selected pages. Do not infer a source
// page count from a subset, or reuse a result once the input has changed.
export function previewOrder(
  raw: string,
  counts: { A: number; B: number } | undefined,
  rendered: ReturnType<typeof parsePages>,
  current: boolean,
) {
  if (counts) return parsePages(raw, counts.A, counts.B);
  return current ? rendered : [];
}

// Consecutive pages of a source can use the same forward/reverse range
// notation as a manually entered plan. Preserve separate rotation groups.
export function changeOrder(rows: ReturnType<typeof parsePages>, selected: number, operation: 'rotate' | 1 | -1) {
  const items = rows.slice();
  let target = selected;
  if (operation === 'rotate') {
    const page = items[selected];
    items[selected] = { ...page, angle: (page.angle + 90) % 360 };
  } else {
    target += operation;
    if (target < 0 || target >= items.length) throw Error('页码越界。');
    [items[selected], items[target]] = [items[target], items[selected]];
  }
  const ranges = [];
  for (let i = 0; i < items.length; i++) {
    const { file, page, angle } = items[i];
    const step = (items[i + 1]?.page ?? page) - page;
    while (
      Math.abs(step) === 1 &&
      items[i + 1]?.file === file &&
      items[i + 1].angle === angle &&
      items[i + 1].page - items[i].page === step
    )
      i++;
    ranges.push(
      file + ':' + page + (items[i].page === page ? '' : '-' + items[i].page) + (angle ? '@' + angle : ''),
    );
  }
  return { pages: ranges.join(','), selected: target };
}
