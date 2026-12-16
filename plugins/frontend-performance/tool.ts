import { csv, register, type Opt } from '../../sdk/tool';
import { TraceMap, originalPositionFor, sourceContentFor } from '@jridgewell/trace-mapping';

export function sourceMap(input: string, o: Opt) {
  const raw = JSON.parse(input),
    map = new TraceMap(raw);
  const rows: unknown[][] = [['堆栈帧', '状态', '源文件', '行', '列', '符号', '附近源码']];
  for (const frame of o.target.split(/\r?\n/).filter(Boolean)) {
    const m = /([^\s()@]+):(\d+):(\d+)\)?\s*$/.exec(frame);
    if (!m || (raw.file && m[1].split(/[?#]/)[0].split(/[/\\]/).at(-1) !== raw.file.split(/[/\\]/).at(-1))) {
      rows.push([frame, '未匹配']);
      continue;
    }
    const p = originalPositionFor(map, { line: Number(m[2]), column: Math.max(0, Number(m[3]) - 1) });
    if (!p.source || p.line == null) {
      rows.push([frame, '无映射']);
      continue;
    }
    const content = sourceContentFor(map, p.source)?.split(/\r?\n/) ?? [],
      line = p.line;
    const start = Math.max(0, line - 3);
    rows.push([
      frame,
      '已定位',
      p.source,
      line,
      (p.column ?? 0) + 1,
      p.name,
      content
        .slice(start, line + 2)
        .map((s, i) => (i + start + 1 === line ? '▶ ' : '  ') + (i + start + 1) + ' ' + s)
        .join('\n'),
    ]);
  }
  return csv(rows);
}
type Frame = {
  id: number;
  callFrame: { functionName: string; url?: string; lineNumber?: number };
  children?: number[];
};
export function profile(input: string, o: Opt) {
  const data = JSON.parse(input),
    nodes = new Map<number, Frame>(),
    parents = new Map<number, number>();
  for (const n of data.nodes as Frame[]) {
    nodes.set(n.id, n);
    for (const c of n.children ?? []) parents.set(c, n.id);
  }
  const samples: number[] = data.samples ?? [],
    deltas: number[] = data.timeDeltas ?? [];
  if (!samples.length || samples.length !== deltas.length) throw Error('需要对应的 samples 和 timeDeltas');
  const cumulative=new Map<number,number>();
  const sums = new Map<number, number>(),
    rows: unknown[][] = [],
    paths = new Map<number, string>();
  let us = 0;
  function stack(id: number) {
    let path = paths.get(id);
    if (path) return path;
    const seen = new Set<number>(),
      names: string[] = [];
    let cur: number | undefined = id;
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur);
      names.unshift(nodes.get(cur)?.callFrame.functionName || '(anonymous)');
      cur = parents.get(cur);
    }
    path = names.join(' → ');
    paths.set(id, path);
    return path;
  }
  for (const [i, id] of samples.entries()) {
    const delta = deltas[i];
    if (!nodes.has(id) || !Number.isFinite(delta) || delta < 0) throw Error('无效采样：' + (i + 1));
    sums.set(id, (sums.get(id) ?? 0) + delta);
    if (o.mode === 'timeline') {
      const last = rows.at(-1);
      if (last && last[3] === id) last[1] = Number(last[1]) + delta / 1000;
      else rows.push([us / 1000, delta / 1000, stack(id), id]);
    }
    us += delta;
  }
  if (o.mode === 'timeline') return csv([['起点 ms', '时长 ms', '调用栈', '节点'], ...rows]);
  for (const [leaf,duration] of sums) {
    const seen=new Set<number>();
    let id:number|undefined=leaf;
    while(id!==undefined&&!seen.has(id)){
      seen.add(id);cumulative.set(id,(cumulative.get(id)??0)+duration);id=parents.get(id);
    }
  }
  return csv([
    ['函数', '自身毫秒', '占比', '调用栈', '源码','累计毫秒'],
    ...[...sums]
      .sort((a, b) => b[1] - a[1])
      .map(([id, n]) => {
        const f = nodes.get(id)!.callFrame;
        return [
          f.functionName || '(anonymous)',
          n / 1000,
          (us ? (100 * n) / us : 0).toFixed(2) + '%',
          stack(id),
          f.url ? f.url + ':' + ((f.lineNumber ?? 0) + 1) : '',
          (cumulative.get(id)??0)/1000,
        ];
      }),
  ]);
}
type BuildModule = { name?: string; size: number; modules?: BuildModule[] };
export function bundles(input: string, o: Opt) {
  function measure(text: string) {
    const data = JSON.parse(text),
      map = new Map<string, number>(),
      add = (k: string, v: number) => map.set(k, (map.get(k) ?? 0) + v);
    const pkg = (s: string) =>
      s.replace(/\\/g, '/').match(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)(?!.*\/node_modules\/)/)?.[1] ??
      '项目源码';
    if (data.outputs) {
      for (const [name, out] of Object.entries(data.outputs) as [
        string,
        { bytes: number; inputs: Record<string, { bytesInOutput: number }> },
      ][]) {
        if (o.mode === 'output') add(name, out.bytes);
        else {
          let assigned = 0;
          for (const [key, node] of Object.entries(out.inputs ?? {})) {
            add(pkg(key), node.bytesInOutput);
            assigned += node.bytesInOutput;
          }
          if (out.bytes > assigned) add('产物包装与其他', out.bytes - assigned);
        }
      }
    } else if (data.assets || data.modules) {
      if (o.mode === 'output') for (const asset of data.assets ?? []) add(asset.name, asset.size);
      else {
        const walk = (mods: BuildModule[]) => {
          for (const m of mods)
            if (m.modules?.length) walk(m.modules);
            else add(pkg(m.name ?? ''), m.size);
        };
        walk(data.modules ?? []);
      }
    } else throw Error('需要 esbuild metafile 或 webpack stats');
    return map;
  }
  const a = measure(input),
    b = measure(o.target);
  return csv([
    ['归属', '原字节', '新字节', '增减字节'],
    ...[...new Set([...a.keys(), ...b.keys()])]
      .map((k) => [k, a.get(k) ?? 0, b.get(k) ?? 0, (b.get(k) ?? 0) - (a.get(k) ?? 0)])
      .sort((x, y) => Number(y[3]) - Number(x[3])),
  ]);
}

function preview(text: string, limit: number) {
  let quoted = false,
    lines = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') {
      if (quoted && text[i + 1] === '"') i++;
      else quoted = !quoted;
    }
    if (!quoted && text[i] === '\n' && ++lines === limit) return text.slice(0, i).trimEnd();
  }
  return text;
}
import {lighthouse} from './lighthouse';
const handlers = { 'lighthouse-compare':lighthouse, 'source-map': sourceMap, 'cpu-profile': profile, 'bundle-size': bundles };
export async function analyze(id: string, input: string, options: Opt, file?: File, right?: File) {
  const run = handlers[id as keyof typeof handlers];
  const opts = right ? { ...options, target: await right.text() } : options;
  if (id === 'bundle-size' && !opts.target?.trim()) throw Error('请补充新版构建统计');
  if (id === 'source-map' && !opts.target?.trim()) throw Error('请补充异常堆栈');
  const data = run(file ? await file.text() : input, opts);
  if (!file) return data;
  if(id==='lighthouse-compare')return {summary:'Lighthouse · 一次采样不代表长期趋势。环境不一致或缺少必要字段时不判定退化。',rows:data,ext:'csv'};
  if (data.length > 40_000_000) throw Error('报告超过 4000 万字符，请减少采样范围或选择汇总视图');
  const rows = preview(data, 501);
  return {
    summary: file.name + ' · ' + (rows === data ? '全部记录' : '预览前 500 条，下载包含完整报告'),
    rows,
    data,
    ext: 'csv',
  };
}

register(Object.keys(handlers), ({ id, input, options, file, right }) => analyze(id, input, options, file, right));
