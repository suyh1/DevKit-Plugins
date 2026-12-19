import { csv, register, type Opt } from '../../sdk/tool';
import { inspectJar } from './jar';

export function threads(input: string) {
  const blocks = input.replace(/\r/g, '').split(/^(?="[^"\n]+")/m),
    owners = new Map<string, string>(),
    groups = new Map<string, { state: string; stack: string; names: string[]; wait: Set<string> }>();
  for (const block of blocks) {
    const name = /^"([^"]+)"/.exec(block)?.[1];
    if (!name) continue;
    const state = /java\.lang\.Thread\.State:\s*(\w+)/.exec(block)?.[1] ?? '未知';
    const stack = block
        .split('\n')
        .filter((l) => /^\s+at\s/.test(l))
        .map((l) => l.trim())
        .join('\n'),
      key = state + '\n' + stack;
    const g = groups.get(key) ?? { state, stack, names: [], wait: new Set<string>() };
    g.names.push(name);
    for (const m of block.matchAll(/-\s+locked <([^>]+)>/g)) owners.set(m[1], name);
    for (const m of block.matchAll(/-\s+(?:waiting to lock|waiting on|parking to wait for)\s+<([^>]+)>/g))
      g.wait.add(m[1]);
    groups.set(key, g);
  }
  if (!groups.size) throw Error('没有找到以双引号线程名开头的线程记录');
  return csv([
    ['状态', '同栈线程数', '线程名', '等待锁 → 持有者', '调用栈'],
    ...[...groups.values()]
      .sort((a, b) => b.names.length - a.names.length)
      .map((g) => [
        g.state,
        g.names.length,
        g.names.join('\n'),
        [...g.wait].map((id) => id + ' → ' + (owners.get(id) ?? '未知')).join('\n'),
        g.stack,
      ]),
  ]);
}
export function gc(input: string) {
  const rows: { line: number; t: string; event: string; ms: number; heap: string }[] = [];
  let skipped=0;
  input.split(/\r?\n/).forEach((l, i) => {
    if (!/Pause |\[(?:Full )?GC\b/.test(l)) return;
    const pause = l.split(/\s*\[Times:/i, 1)[0];
    const duration = /([\d.]+)\s*(ms|secs?|s|us|µs|ns)\s*\]?\s*$/.exec(pause);
    if (!duration || !Number.isFinite(Number(duration[1]))) {skipped++;return;}
    const factor =
      duration[2] === 'ms' ? 1 : duration[2] === 'ns' ? 1e-6 : /[uµ]s/.test(duration[2]) ? 0.001 : 1000;
    const heap = /([\d.]+[BKMG])->([\d.]+[BKMG])(?:\(([^)]+)\))?/i.exec(l);
    rows.push({
      line: i + 1,
      t: /^\[([\d.]+s)\]|^([\d.]+):/.exec(l)?.slice(1).find(Boolean) ?? '',
      event: /Pause (.+?)(?:\s+\d+[\d.]*[BKMG]->|\s+[\d.]+\s*(?:ms|s)$)/.exec(l)?.[1] ?? l.slice(0, 90),
      ms: Number(duration[1]) * factor,
      heap: heap?.[0] ?? '',
    });
  });
  if (!rows.length) throw Error('未找到带持续时间的 GC 停顿记录');
  const sorted = Float64Array.from(rows,r=>r.ms).sort(),
    p = (q: number) => sorted[Math.ceil(q * sorted.length) - 1];
  return csv([
    ['行', '运行时间', '停顿类型', '停顿毫秒', '堆变化', '分布'],
    ...rows.map((r) => [
      r.line,
      r.t,
      r.event,
      r.ms,
      r.heap,
      r.ms === p(1) ? '最长' : r.ms >= p(0.95) ? 'P95 以上' : '',
    ]),
    ['', '', 'P50', p(0.5)],
    ['', '', 'P95', p(0.95)],
    ['', '', 'P99', p(0.99)],
    ...(skipped ? [['','','疑似停顿但未识别时长', '', '', skipped+' 行']] : []),
  ]);
}
export function maven(input: string, o: Opt) {
  const stack: string[] = [],
    rows: unknown[][] = [];
  const needle=o.query?.toLowerCase();
  for (const line of input.split(/\r?\n/)) {
    const raw = line.replace(/^\[INFO\]\s?/, '');
    const m = /^((?:\|  |   )*)(?:[+\\]- )?(\(?[\w.-]+:[\w.-]+:[^\s)]+)(.*)$/.exec(raw);
    if (!m) continue;
    const depth = m[1].length / 3 + (/[+\\]- /.test(raw) ? 1 : 0),
      coordinate = m[2].replace(/^\(/, '');
    if(depth>1000)throw Error('依赖路径层级过深，请缩小范围。');
    while(stack.length<depth)stack.push('（上级未提供）');
    stack.splice(depth);
    stack[depth] = coordinate;
    if (!needle || raw.toLowerCase().includes(needle))
      rows.push([coordinate, depth, stack.join(' → '), m[3].trim().replace(/^\s*-\s*|\)$/g, '')]);
  }
  if (!stack.length) throw Error('没有找到 Maven 坐标，请粘贴 dependency:tree 输出');
  return csv([['依赖坐标', '深度', '引入路径', '说明'], ...rows]);
}

register(['thread-dump', 'gc-pauses', 'jar-inspect', 'maven-path'], ({ id, input, options, file }) => {
  if (id === 'thread-dump') return threads(input);
  if (id === 'gc-pauses') return gc(input);
  if (id === 'maven-path') return maven(input, options);
  if (!file) throw Error('请先选择 JAR、WAR 或 ZIP 文件');
  return inspectJar(file);
});
