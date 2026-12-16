import { register } from '../../sdk/tool';
type Span = {
  id: string;
  service: string;
  op: string;
  parent: string;
  start: number;
  end: number;
  issues: string[];
  tags: string[];
  children: Span[];
  failed: boolean;
};
const valid = (x: unknown): x is string => typeof x === 'string' && !!x.trim() && x.length <= 128;
function selfTime(s: Span) {
  let end = s.start,
    total = 0;
  for (const c of s.children.sort((a, b) => a.start - b.start)) {
    if (c.start < s.start || c.end > s.end) {
      s.issues.push('子区间越界');
      return null;
    }
    total += Math.max(0, c.end - Math.max(end, c.start));
    end = Math.max(end, c.end);
  }
  return s.issues.length ? null : s.end - s.start - total;
}
export function traces(source: string) {
  if (!source.trim() || source.length > 4000000) throw Error('请选择含有效内容的 Jaeger JSON，最多 400 万字符。');
  let root;
  try { root = JSON.parse(source); } catch { throw Error('请检查 Jaeger 导出文件的 JSON 格式。'); }
  if (!Array.isArray(root?.data) || !root.data.length)
    throw Error('需要 Jaeger 导出 JSON，包含非空 data 数组。');
  const groups = new Map<string, Map<string, Span>>();
  let bad = 0,
    count = 0;
  for (const t of root.data) {
    if (!Array.isArray(t?.spans)) {
      bad++;
      continue;
    }
    for (const s of t.spans) {
      if (++count > 4000) throw Error('最多读取 4000 个 Span。');
      const trace = s?.traceID ?? t.traceID;
      if (
        !valid(trace) ||
        !valid(s?.spanID) ||
        !Number.isSafeInteger(s.startTime) ||
        s.startTime < 0 ||
        !Number.isSafeInteger(s.duration) ||
        s.duration < 0 ||
        !Number.isSafeInteger(s.startTime + s.duration)
      ) {
        bad++;
        continue;
      }
      const index = groups.get(trace) ?? new Map<string, Span>();
      groups.set(trace, index);
      if (index.has(s.spanID)) {
        bad++;
        index.get(s.spanID)!.issues.push('重复 ID');
        continue;
      }
      const refs = Array.isArray(s.references)
        ? s.references.filter((r: { refType?: string }) => r?.refType === 'CHILD_OF')
        : [];
      const p = refs[0],
        parent = p && (p.traceID ?? trace) === trace && valid(p.spanID) ? p.spanID : '';
      const service = t.processes?.[s.processID]?.serviceName;
      const tags: Array<{ key?: string; value?: unknown }> = Array.isArray(s.tags)
        ? s.tags.filter(Boolean)
        : [];
      index.set(s.spanID, {
        id: s.spanID,
        service: valid(service) ? service : '未知服务',
        op: valid(s.operationName) ? s.operationName : '未命名',
        parent,
        start: s.startTime,
        end: s.startTime + s.duration,
        issues: refs.length > 1 ? ['多个父节点'] : p && !parent ? ['跨链或无效引用'] : [],
        children: [],
        failed: tags.some(
          (x) =>
            (x.key === 'error' && String(x.value) === 'true') ||
            (x.key === 'http.status_code' && Number(x.value) >= 400),
        ),
        tags: tags
          .filter(
            (t) =>
              ['http.method', 'http.status_code', 'error', 'span.kind', 'db.system'].includes(t.key ?? '') &&
              /^[\w.-]{1,24}$/.test(String(t.value)),
          )
          .map((x) => x.key + '=' + x.value)
          .slice(0, 8),
      });
    }
  }
  if (!groups.size) throw Error('未找到时间和 ID 均有效的 Span。');
  const timelines = [];
  for (const [trace, index] of groups) {
    const all = Array.from(index.values()).sort((a, b) => a.start - b.start);
    const start = all[0].start;
    const visited = new Set<string>();
    for (const s of all) {
      const parent = index.get(s.parent);
      if (s.parent && !parent) s.issues.push('缺少父节点');
      if (parent) {
        parent.children.push(s);
        if (s.start < parent.start || s.end > parent.end) s.issues.push('时钟异常');
      }
      const stack = new Set<string>();
      for (let node: Span | undefined = s; node; node = index.get(node.parent)) {
        if (visited.has(node.id)) {
          // A later span can join a parent chain already known to be cyclic.
          if (node.issues.includes('循环引用') || node.issues.includes('父链含循环'))
            for (const id of stack) index.get(id)!.issues.push('父链含循环');
          break;
        }
        if (stack.has(node.id)) {
          let withinCycle = false;
          for (const id of stack) {
            if (id === node.id) withinCycle = true;
            index.get(id)!.issues.push(withinCycle ? '循环引用' : '父链含循环');
          }
          break;
        }
        stack.add(node.id);
      }
      for (const id of stack) visited.add(id);
    }
    const roots = all.filter((s) => !s.parent).length;
    const spans = all.map((s) => ({
      id: s.id,
      parent: s.parent,
      service: s.service,
      op: s.op,
      offset: s.start - start,
      duration: s.end - s.start,
      self: selfTime(s),
      issues: s.issues,
      failed: s.failed,
      tags: s.tags,
    }));
    timelines.push({ trace, roots, duration: Math.max(...all.map((s) => s.end)) - start, spans });
  }
  return {
    summary: groups.size + ' 条调用链 · 隔离 ' + bad + ' 条无效或重复记录',
    message: '单位为微秒。仅保留状态码等允许展示的标签，其他标签已省略。展开查看父节点和自身耗时。',
    timelines,
  };
}
register(['trace-view'], ({ input }) => JSON.stringify(traces(input)));
