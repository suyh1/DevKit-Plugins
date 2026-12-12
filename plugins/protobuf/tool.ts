import { parse, Type, Namespace } from 'protobufjs';
import { csv, register, type Opt } from '../../sdk/tool';
import { codec } from './codec';

export function proto(input: string, o: Opt) {
  if (o.mode === 'encode' || o.mode === 'decode') return codec(input, o);
  if (o.mode && o.mode !== 'diff') throw Error('请选择兼容性检查、编码或解码。');
  if (!input.trim() || !o.target?.trim()) throw Error('请提供基准和新版 .proto 消息定义。');
  const types = (source: string) => {
    const root = parse(source, { keepCase: true }).root,
      map = new Map<string, InstanceType<typeof Type>>();
    const walk = (ns: InstanceType<typeof Namespace>) => {
      for (const obj of ns.nestedArray) {
        if (obj instanceof Type) map.set(obj.fullName, obj);
        if (obj instanceof Namespace) walk(obj);
      }
    };
    walk(root);
    if (!map.size) throw Error('未找到 message 消息定义。');
    return map;
  };
  const a = types(input),
    b = types(o.target),
    rows: unknown[][] = [['消息', '字段号', '原字段', '新字段', '变化']];
  for (const [name, old] of a) {
    const next = b.get(name);
    if (!next) {
      rows.push([name, '', '', '', '消息删除']);
      continue;
    }
    for (const field of old.fieldsArray) {
      const n = next.fieldsById[field.id],
        show = (f: typeof field) => [f.rule, f.type, f.name].filter(Boolean).join(' ');
      const status = !n
        ? next.isReservedId(field.id)
          ? '字段删除（已保留编号）'
          : '字段删除但编号未保留'
        : [
            n.name !== field.name ? '字段号复用或重命名' : '',
            n.type !== field.type ? '类型变化' : '',
            n.repeated !== field.repeated ? '重复性变化' : '',
          ]
            .filter(Boolean)
            .join('、');
      if (status) rows.push([name, field.id, show(field), n ? show(n) : '', status]);
    }
  }
  return csv(rows);
}

register(['proto-diff'], ({ input, options }) => proto(input, options));
