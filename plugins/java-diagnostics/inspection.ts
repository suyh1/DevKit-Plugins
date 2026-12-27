type Origin = { name: string; line: number; end: number; start: number; lines: string[]; locks: string[] };
export function threadIndex(input: string, rows: string[][]) {
  const origins: Origin[] = [],
    byKey = new Map<string, Map<string, Origin[]>>(),
    byGroup = new Map<Origin, number>();
  const raw = input.replaceAll('\r', '').split('\n');
  let active: Origin | undefined;
  let offset = 0;
  const owners = new Map<string, Origin>();
  raw.forEach((line, i) => {
    const name = /^"([^"]+)"/.exec(line)?.[1];
    if (name) {
      active = { name, line: i + 1, end: i + 1, start: offset, lines: [], locks: [] };
      origins.push(active);
    }
    if (active) {
      active.end = i + 1;
      active.lines.push(line);
      for (const m of line.matchAll(/-\s+locked <([^>]+)>/g)) owners.set(m[1], active);
      for (const m of line.matchAll(/-\s+(?:waiting to lock|waiting on|parking to wait for)\s+<([^>]+)>/g))
        active.locks.push(m[1]);
    }
    offset += line.length + 1;
  });
  for (const origin of origins) {
    const state = origin.lines.join('\n').match(/java\.lang\.Thread\.State:\s*(\w+)/)?.[1] ?? '未知';
    const stack = origin.lines
      .filter((line) => /^\s+at\s/.test(line))
      .map((line) => line.trim())
      .join('\n');
    const key = state + '\n' + stack;
    if (!byKey.has(key)) byKey.set(key, new Map());
    const names = byKey.get(key)!;
    if (!names.has(origin.name)) names.set(origin.name, []);
    names.get(origin.name)!.push(origin);
  }
  const groups = rows.map(([state, count, list, wait, stack], index) => {
    const names = list.split('\n');
    const records = byKey.get(state + '\n' + stack);
    const threads = [...new Set(names)].flatMap((name) => records?.get(name) ?? []);
    for (const t of threads) byGroup.set(t, index);
    return { state, count: +count, names, wait, stack, index, threads };
  });
  return groups.map((group) => ({
    ...group,
    locks: group.wait
      ? group.wait.split('\n').map((raw) => {
          const [id, ...rest] = raw.split(' → ');
          const owner = rest.join(' → ');
          const found = owners.get(id);
          const target = found?.name === owner ? byGroup.get(found) : undefined;
          return {
            id,
            owner,
            target: target === group.index ? undefined : target,
            waiter: group.threads.find((t) => t.locks.includes(id))?.name,
          };
        })
      : [],
  }));
}

export function pauses(data: string[][]) {
  const summary = data.filter((row) => !row[0]);
  const events = data
    .filter((row) => !!row[0])
    .map(([line, uptime, type, value, heap, sign], i) => ({
      line: +line,
      uptime,
      type,
      ms: Number(value),
      heap,
      sign,
      index: i,
    }));
  const peak = events.reduce((max, e) => (max.ms >= e.ms ? max : e), events[0]);
  return { summary, events, peak };
}

export function mavenVersions(rows: string[][], input: string, query: string) {
  const lines = input.split(/\r?\n/);
  const needle = query.toLowerCase();
  const records: { line: number; pos: number }[] = [];
  let offset = 0;
  for (const [i, line] of lines.entries()) {
    const raw = line.replace(/^\[INFO\]\s?/, '');
    if (
      /^((?:\|  |   )*)(?:[+\\]- )?(\(?[\w.-]+:[\w.-]+:[^\s)]+)/.test(raw) &&
      (!needle || raw.toLowerCase().includes(needle))
    )
      records.push({ line: i + 1, pos: offset });
    offset += line.length + 1;
  }
  return rows.map(([coordinate, depth, path, note], index) => {
    const fields = coordinate.split(':');
    const scoped = /^(?:compile|provided|runtime|test|system|import)$/.test(fields.at(-1) ?? '');
    const version = fields.at(scoped ? -2 : -1) ?? '';
    const scope = scoped ? fields.at(-1) : '';
    const conflict = /omitted for conflict with\s+([^\s)]+)/i.exec(note)?.[1];
    const status = conflict ? '冲突省略' : /omitted/i.test(note) ? '已省略' : +depth === 0 ? '根项目' : '已采用';
    return {
      coordinate,
      index,
      depth: +depth,
      path,
      note,
      status,
      conflict,
      scope,
      version,
      name: fields.slice(0, 2).join(':'),
      ...records[index],
    };
  });
}
