import { register, type Opt } from '../../sdk/tool';
const timestamp = /\b\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:[.,]\d+)?(?:Z|[+-]\d\d:?\d\d)?/i;
function hideHeader(_match: string, prefix: string, tail: string) {
  // Header values can contain spaces, commas and semicolons. Never re-emit
  // an arbitrary suffix. Keep only explicit HTTP error codes outside quoted
  // credentials, so a changed response does not vanish from the comparison.
  const outside = tail.replace(/"(?:[^"\\]|\\.)*(?:"|$)|'(?:[^'\\]|\\.)*(?:'|$)/g, '');
  const codes = outside.match(/\bHTTP(?:\/\d(?:\.\d)?)?[ \t]+[45]\d{2}(?=$|[\s,;)}\]])/gi);
  return prefix + '[隐藏]' + (codes ? ' ' + codes.join(' ') : '');
}
function mask(s: string) {
  return s
    .replace(/((?:authorization|cookie|set-cookie|proxy-authorization)["']?\s*[=:]\s*)(.*)/gi, hideHeader)
    .replace(
      /((?:password|passwd|token|secret|api[-_]?key|access[-_]?key)["']?\s*[=:]\s*)(?:"(?:[^"\\]|\\.)*(?:"|$)|'(?:[^'\\]|\\.)*(?:'|$)|[^\s,;&]+)/gi,
      '$1[隐藏]',
    )
    .replace(/\b(?:Bearer|Basic)\s+\S+/gi, '[隐藏]')
    .replace(/:\/\/[^/\s@]+@/g, '://[隐藏]@')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, '[隐藏]');
}
type Event = { count: number; line: number; sample: string };
export function summarize(input: string, o: Opt) {
  if (input.length > 1800000) throw Error('每份日志最多 180 万字符，请缩小时段。');
  const patterns = new Map<string, Event>();
  let line = 0,
    start = 0,
    first = '',
    last = '',
    current = '';
  function flush() {
    if (!current) return;
    let k = current.trim();
    if (o.time === 'yes') k = k.replace(timestamp, '<时间>');
    if (o.request === 'yes')
      k = k.replace(/\b((?:request|req|trace)[_-]?id["']?\s*[=:]\s*["']?)[a-z0-9_.:-]+/gi, '$1<ID>');
    const event = patterns.get(k);
    if (event) event.count++;
    else patterns.set(k, { count: 1, line: start, sample: current.slice(0, 256) });
    if (patterns.size > 1800) throw Error('已读至第 ' + line + ' 行，错误模式超过 1800 种，请缩小时段。');
    current = '';
  }
  // A line at a block boundary is not emitted until the remainder arrives.
  let tail = '';
  for (let p = 0; p < input.length; p += 16384) {
    const rows = (tail + input.slice(p, p + 16384)).split('\n');
    tail = rows.pop()!;
    if (p + 16384 >= input.length) rows.push(tail);
    for (const raw of rows) {
      line++;
      if (raw.length > 8192) throw Error('第 ' + line + ' 行过长，请缩小日志。');
      const s = mask(raw.trimEnd()),
        t = timestamp.exec(s)?.[0];
      if (t) {
        first ||= t;
        last = t;
      }
      if (current && /^\s*(?:at |Caused by:|Suppressed:|\.\.\. \d+ more|File "|Traceback )/.test(s)) {
        if (current.length + s.length > 12000) throw Error('第 ' + start + ' 行堆栈过长，请缩小时段。');
        current += '\n' + s;
        continue;
      }
      flush();
      if (/\b(?:ERROR|ERR|FATAL|PANIC|WARN(?:ING)?|HTTP\s+[45]\d\d)\b|\b\w*(?:Exception|Error)\b/i.test(s)) {
        current = s;
        start = line;
      }
    }
  }
  flush();
  return { patterns, window: first ? first + ' 至 ' + last : '无时间基准' };
}
export function compare(left: string, right: string, o: Opt) {
  if (!left.trim() || !right.trim()) throw Error('请提供前后两份日志。');
  const a = summarize(left, o),
    b = summarize(right, o);
  let total = 0;
  const rows = Array.from(new Set([...a.patterns.keys(), ...b.patterns.keys()]), (key) => {
    const x = a.patterns.get(key),
      y = b.patterns.get(key),
      before = x?.count ?? 0,
      after = y?.count ?? 0;
    total += key.length;
    if (total > 600000) throw Error('模式总长度过大，请缩小时间窗口。');
    return [
      !x ? '新增' : !y ? '消失' : after > before ? '增加' : after < before ? '减少' : '不变',
      before,
      after,
      after - before,
      key,
      x?.line ?? '',
      x?.sample ?? '',
      y?.line ?? '',
      y?.sample ?? '',
    ];
  }).sort((a, b) => Number(b[3]) - Number(a[3]));
  return {
    summary: rows.length + ' 种模式 · 仅比较次数',
    message: '前 ' + a.window + '。后 ' + b.window + '。导出前仍需核对自定义敏感字段。',
    headings: ['变化', '前', '后', '差值', '模式', '前行号', '前样例', '后行号', '后样例'],
    counts: Object.fromEntries(['新增','增加','减少','消失','不变'].map(k=>[k,rows.filter(row=>row[0]===k).length])),
    rows,
    lineColumn: 5,
    rightColumn: 7,
  };
}
register(['log-patterns'], ({ input, options }) =>
  JSON.stringify(compare(input, options.target ?? '', options)),
);
