import { csv, register, type Opt } from '../../sdk/tool';
import { TraceMap, originalPositionFor, sourceContentFor } from '@jridgewell/trace-mapping';

function reportCsv(header: string[], limit: number) {
  const lines = [csv([header])];
  let size = lines[0].length;
  return {
    add(row: unknown[]) {
      const line = csv([row]);
      size += line.length + 2;
      if (size > limit) throw Error('报告超过 ' + limit.toLocaleString() + ' 字符，请减少采样范围或选择汇总视图');
      lines.push(line);
    },
    finish: () => lines.join('\r\n'),
  };
}

export function sourceMap(input: string, o: Opt, limit = 40_000_000) {
  const sources = new Map<string, string[]>();
  const raw = JSON.parse(input),
    map = new TraceMap(raw);
  const report = reportCsv(['堆栈帧', '状态', '源文件', '行', '列', '符号', '附近源码'], limit);
  for (const frame of o.target.split(/\r?\n/).filter(Boolean)) {
    const m = /([^\s()@]+):(\d+):(\d+)\)?\s*$/.exec(frame);
    if (!m || (raw.file && m[1].split(/[?#]/)[0].split(/[/\\]/).at(-1) !== raw.file.split(/[/\\]/).at(-1))) {
      report.add([frame, '未匹配']);
      continue;
    }
    const p = originalPositionFor(map, { line: Number(m[2]), column: Math.max(0, Number(m[3]) - 1) });
    if (!p.source || p.line == null) {
      report.add([frame, '无映射']);
      continue;
    }
    let content = sources.get(p.source);
    if (!content) {
      content = sourceContentFor(map, p.source)?.split(/\r?\n/) ?? [];
      sources.set(p.source, content);
    }
    const line = p.line;
    const start = Math.max(0, line - 3);
    const expected = raw.file?.replaceAll('\\', '/');
    const script = m[1].split(/[?#]/)[0].replaceAll('\\', '/');
    const uncertain = expected?.includes('/') && script !== expected && !script.endsWith('/' + expected);
    report.add([
      frame,
      uncertain ? '已定位（同名脚本，请核对路径）' : '已定位',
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
  return report.finish();
}
type Frame = {
  id: number;
  callFrame: { functionName: string; url?: string; lineNumber?: number };
  children?: number[];
};
export function profile(input: string, o: Opt, limit = 40_000_000) {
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
    timeline = o.mode === 'timeline' ? reportCsv(['起点 ms', '时长 ms', '调用栈', '节点'], limit) : null,
    paths = new Map<number, string>();
  let us = 0, runStart = 0, last: number | undefined;
  function stack(id: number) {
    let path = paths.get(id);
    if (path) return path;
    const seen = new Set<number>(),
      names: string[] = [];
    let cur: number | undefined = id;
    while (cur !== undefined && !seen.has(cur)) {
      seen.add(cur);
      names.push(nodes.get(cur)?.callFrame.functionName || '(anonymous)');
      cur = parents.get(cur);
    }
    path = names.reverse().join(' → ');
    paths.set(id, path);
    return path;
  }
  for (const [i, id] of samples.entries()) {
    const delta = deltas[i];
    if (!nodes.has(id) || !Number.isFinite(delta) || delta < 0) throw Error('无效采样：' + (i + 1));
    sums.set(id, (sums.get(id) ?? 0) + delta);
    if (timeline && last !== id) {
      if (last !== undefined) timeline.add([runStart / 1000, (us - runStart) / 1000, stack(last), last]);
      runStart = us;
      last = id;
    }
    us += delta;
  }
  if (timeline) {
    if (last !== undefined) timeline.add([runStart / 1000, (us - runStart) / 1000, stack(last), last]);
    return timeline.finish();
  }
  // Fold each child into its parent exactly once. Broken parent cycles cannot yield reliable totals.
  const remaining = new Map<number, number>();
  for (const id of nodes.keys()) {
    cumulative.set(id, sums.get(id) ?? 0);
    const parent = parents.get(id);
    if (parent !== undefined) remaining.set(parent, (remaining.get(parent) ?? 0) + 1);
  }
  const ready = Array.from(nodes.keys()).filter(id => !remaining.has(id));
  for (const id of ready) {
    const parent = parents.get(id);
    if (parent === undefined) continue;
    cumulative.set(parent, cumulative.get(parent)! + cumulative.get(id)!);
    const n = remaining.get(parent)! - 1;
    remaining.set(parent, n);
    if (!n) ready.push(parent);
  }
  if (ready.length !== nodes.size) throw Error('调用树含循环引用，请检查采样文件');
  const report = reportCsv(['函数', '自身毫秒', '占比', '调用栈', '源码','累计毫秒'],limit);
  for (const [id,n] of [...sums].sort((a,b)=>b[1]-a[1])) {
    const f = nodes.get(id)!.callFrame;
    report.add([f.functionName || '(anonymous)', n / 1000,
      (us ? (100 * n) / us : 0).toFixed(2) + '%',stack(id),
      f.url ? f.url + ':' + ((f.lineNumber ?? 0) + 1) : '', cumulative.get(id)!/1000]);
  }
  return report.finish();
}
type BuildModule = { name?: string; size: number; modules?: BuildModule[] };
export function bundles(input: string, o: Opt) {
  const packages=new Map<string,string>();
  function measure(text: string) {
    const data = JSON.parse(text),
      map = new Map<string, number>(),
      add = (k: string, v: number) => map.set(k, (map.get(k) ?? 0) + v);
    const pkg = (s: string) => {
      const hit=packages.get(s);
      if(hit)return hit;
      const name = s.replace(/\\/g, '/').match(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+)(?!.*\/node_modules\/)/)?.[1] ??
      '项目源码';
      packages.set(s,name);
      return name;
    };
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
      if(o.mode==='output' && !Array.isArray(data.assets))throw Error('按产物比较需要 webpack assets 列表，请切换到按依赖比较。');
      if (o.mode === 'output') for (const asset of data.assets ?? []) add(asset.name, asset.size);
      else {
        const todo:BuildModule[]=(data.modules??[]).slice().reverse();
        while(todo.length){
          const m=todo.pop()!;
          if(m.modules?.length)for(let i=m.modules.length-1;i>=0;i--)todo.push(m.modules[i]);
          else add(pkg(m.name ?? ''),m.size);
        }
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
  const data = run(file ? await file.text() : input, opts, file ? 40_000_000 : 4_000_000);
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
