import { register, type Opt } from '../../sdk/tool';
const key = (n: string) =>
  n
    .normalize('NFC')
    .toUpperCase()
    .replace(/[. ]+$/, '');
function permitted(n: string) {
  return (
    n.length > 0 &&
    n.normalize('NFD').length <= 255 &&
    new TextEncoder().encode(n).length <= 255 &&
    !/[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(n) &&
    !/^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(n)
  );
}
export function preview(input: string, o: Opt) {
  const names = input.split(/\r?\n/).filter(Boolean);
  if (!names.length || names.length > 2000 || names.some((n) => n.length > 255))
    throw Error('请选择 1 至 2000 个文件名，每个名称不超过 255 字符。');
  if (!o.find && !o.start) throw Error('请填写查找原文或编号起点。');
  if (
    (o.replace?.length ?? 0) > 255 ||
    (o.start && (!/^\d{1,8}$/.test(o.start) || !/^[1-8]$/.test(o.width || '3')))
  )
    throw Error('请检查替换文本和编号范围。');
  const outputs = names.map((raw, i) => {
    let out = o.find ? raw.replaceAll(o.find, () => o.replace ?? '') : raw;
    if (o.start) {
      const where = out.lastIndexOf('.') > 0 ? out.lastIndexOf('.') : out.length;
      out =
        out.slice(0, where) +
        '-' +
        String(Number(o.start) + i).padStart(Number(o.width || 3), '0') +
        out.slice(where);
    }
    if (out.length > 500) throw Error('替换后名称过长，请缩短替换文本。');
    return out;
  });
  function index(items: string[]) {
    const counts = new Map<string, number>();
    for (const n of items) counts.set(key(n), (counts.get(key(n)) ?? 0) + 1);
    return counts;
  }
  const from = index(names),
    to = index(outputs);
  const rows = names.map((raw, i) => {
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
    summary: names.length + ' 项预演 · 0 项写入',
    columns: ['原文件名', '拟用名称', '结果'],
    rows,
    message: '清单只包含已选择的名称，无法核实磁盘占用、链接和身份变化。未开放执行与撤回。',
  };
}
register(['rename-preview'], ({ input, options }) => JSON.stringify(preview(input, options)));
