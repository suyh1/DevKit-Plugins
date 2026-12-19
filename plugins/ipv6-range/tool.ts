import { register } from '../../sdk/tool';
const mask = (1n << 128n) - 1n;
function format(ip: bigint, expand = false) {
  const parts = ip.toString(16).padStart(32, '0').match(/.{4}/g)!;
  if (expand) return parts.join(':');
  const a = parts.map((x) => parseInt(x, 16).toString(16));
  let start = -1,
    n = 1;
  for (let i = 0; i < 8;) {
    if (a[i] !== '0') {
      i++;
      continue;
    }
    let j = i;
    while (a[j] === '0') j++;
    if (j - i > n) {
      start = i;
      n = j - i;
    }
    i = j;
  }
  return start < 0 ? a.join(':') : a.slice(0, start).join(':') + '::' + a.slice(start + n).join(':');
}
export function parse(text: string) {
  if (text.length > 160) throw Error('输入过长');
  const match = /^([a-fA-F0-9:.]+)(?:%([\w.-]{1,64}))?(?:\/(0|[1-9]\d{0,2}))?$/.exec(text.trim());
  if (!match || Number(match[3]) > 128) throw Error('请核对地址、范围标识和 0–128 前缀');
  const [, raw, zone = '', prefix = '128'] = match;
  let addr = raw;
  if (raw.includes('.')) {
    const last = raw.lastIndexOf(':');
    const tail = raw.slice(last + 1).split('.');
    if (last < 0 || tail.length !== 4 || tail.some((x) => !/^(?:0|[1-9]\d{0,2})$/.test(x) || Number(x) > 255))
      throw Error('末尾 IPv4 混写无效');
    const hex = tail.map((x) => Number(x).toString(16).padStart(2, '0')).join('');
    addr = raw.slice(0, last + 1) + hex.slice(0, 4) + ':' + hex.slice(4);
  }
  const parts = addr.split('::');
  const left = parts[0] ? parts[0].split(':') : [],
    right = parts[1] ? parts[1].split(':') : [];
  const gap = 8 - left.length - right.length;
  if (
    parts.length > 2 ||
    (parts.length === 2 ? gap <= 0 : gap !== 0) ||
    [...left, ...right].some((x) => !/^[\da-fA-F]{1,4}$/.test(x))
  )
    throw Error('地址段数量或压缩符错误');
  const ip = BigInt(
    '0x' + [...left, ...Array(gap).fill('0'), ...right].map((s) => s.padStart(4, '0')).join(''),
  );
  const count = 1n << BigInt(128 - Number(prefix)),
    first = ip & (mask ^ (count - 1n)),
    last = first + count - 1n;
  return { ip, zone, prefix, count, first, last, full: format(ip, true), short: format(ip) };
}
export function ranges(input: string, other = '') {
  let compare:ReturnType<typeof parse>|null=null, warning='';
  if(other.trim())try{compare=parse(other);}catch{warning='比较范围无效，已保留地址规范化结果。';}
  const lines = input.split(/\r?\n/);
  let bad = 0, count=0;
  const rows = lines.flatMap((s, i) => {
    if (!s.trim()) return [];
    if(++count>3000)throw Error('最多一次检查 3000 行非空地址。');
    try {
      const a = parse(s);
      const contains = !compare
        ? '—'
        : compare.zone !== a.zone
          ? '范围标识不同'
          : compare.first >= a.first && compare.last <= a.last
            ? '包含'
            : '不包含';
      return [
        [
          i + 1,
          a.short,
          a.full,
          a.zone,
          a.prefix,
          format(a.first),
          format(a.last),
          String(a.count),
          contains,
        ],
      ];
    } catch (e) {
      bad++;
      return [[i + 1, (e as Error).message, '', '', '', '', '', '', '']];
    }
  });
  return {
    summary: warning+rows.length + ' 行 · ' + bad + ' 行需修正',
    lineColumn: 0,
    columns: ['行号', '压缩或错误', '完整地址', '范围标识', '前缀', '首地址', '末地址', '地址数', '包含关系'],
    rows,
  };
}
register(['ipv6-range'], ({ input, options }) => JSON.stringify(ranges(input, options.contains)));
