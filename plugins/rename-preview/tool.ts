import { register, type Opt } from '../../sdk/tool';
import { key, permitted, namesFor } from './names.mjs';
export function preview(input: string, o: Opt) {
  const names = input.split(/\r?\n/).filter(Boolean);
  if (!names.length || names.length > 2000 || names.some((n) => n.length > 255))
    throw Error('请选择 1 至 2000 个文件名，每个名称不超过 255 字符。');
  const long = new Set<number>();
  const outputs = namesFor(names, o, (i:number)=>{long.add(i);return '';});
  function index(items: string[]) {
    const counts = new Map<string, number>();
    for (const n of items) counts.set(key(n), (counts.get(key(n)) ?? 0) + 1);
    return counts;
  }
  const from = index(names),
    to = index(outputs);
  const rows = names.map((raw, i) => {
    if(long.has(i))return [raw,'','替换后名称过长，请缩短替换文本'];
    const out = outputs[i],
      a = key(raw),
      b = key(out);
    const state =
      !permitted(raw) || !permitted(out)
        ? '非法名称或平台保留名'
        : from.get(a)! > 1
          ? '原名冲突'
          : to.get(b)! > 1
            ? '目标重名'
            : raw === out
              ? '不变'
              : from.has(b)
                ? '名称占用或大小写冲突'
                : '候选 · 未检查磁盘';
    return [raw, out, state];
  });
  return {
    summary: names.length + ' 项预演 · 0 项写入'+(long.size?' · '+long.size+' 个名称过长':''),
    columns: ['原文件名', '拟用名称', '结果'],
    rows,
    message: '清单只包含已选择的名称，无法核实磁盘占用、链接和身份变化。执行与撤回请在桌面打开「本机文件批量改名」。',
  };
}
register(['rename-preview'], ({ input, options }) => JSON.stringify(preview(input, options)));
