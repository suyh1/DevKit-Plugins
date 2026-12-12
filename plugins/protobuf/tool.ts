import { parse, Type, Namespace, MapField, type Field } from 'protobufjs';
import { csv, register, type Opt } from '../../sdk/tool';
import { codec } from './codec';

function describe(field: Field, edition: string) {
  // The diff also accepts files with unresolved imports. Before resolveAll(),
  // protobuf.js exposes proto2 required through rule, not the required getter.
  const required = field.rule === 'required' || field.required;
  const keyType = field instanceof MapField ? field.keyType : undefined;
  const rule = field.map ? '' : required ? 'required' : field.repeated ? 'repeated'
    : field.options?.proto3_optional ? 'optional'
    : field.partOf ? 'oneof ' + field.partOf.name
    : edition === 'proto2' ? 'optional' : '';
  const type = field.map ? `map<${keyType}, ${field.type}>` : field.type;
  return { map: field.map, keyType, type: field.type, required, repeated: field.repeated, name: field.name, rule,
    text: [rule, type, field.name].filter(Boolean).join(' ') };
}

function messages(source: string) {
  const root = parse(source, { keepCase: true }).root;
  const map = new Map<string, { type: Type; fields: Map<number, ReturnType<typeof describe>> }>();
  function walk(ns: Namespace, inherited = 'proto3') {
    for (const obj of ns.nestedArray) {
      if (obj instanceof Type) {
        const edition = obj.toJSON().edition || inherited;
        map.set(obj.fullName, {
          type: obj,
          fields: new Map(obj.fieldsArray.map(field => [field.id, describe(field, edition)])),
        });
        walk(obj, edition);
      } else if (obj instanceof Namespace) walk(obj, inherited);
    }
  }
  walk(root);
  if (!map.size) throw Error('未找到 message 消息定义。');
  return map;
}

export function proto(input: string, o: Opt) {
  if (o.mode === 'encode' || o.mode === 'decode') return codec(input, o);
  if (o.mode && o.mode !== 'diff') throw Error('请选择兼容性检查、编码或解码。');
  if (!input.trim() || !o.target?.trim()) throw Error('请提供基准和新版 .proto 消息定义。');
  const a = messages(input), b = messages(o.target);
  const rows: unknown[][] = [['消息', '字段号', '原字段', '新字段', '变化']];
  for (const [name, old] of a) {
    const next = b.get(name);
    if (!next) {
      rows.push([name, '', '', '', '消息删除']);
      continue;
    }
    for (const [id, field] of old.fields) {
      const n = next.fields.get(id);
      if (!n) {
        const removed = next.type.isReservedId(id) ? '字段删除（已保留编号）' : '字段删除但编号未保留';
        rows.push([name, id, field.text, '', removed + (field.required ? '（旧版要求必填，可能拒绝新数据）' : '')]);
        continue;
      }
      const changes = [
        n.name !== field.name ? '字段号复用或重命名' : '',
        n.map !== field.map ? '映射与普通字段互换（编码结构不兼容）' : '',
        n.map && field.map && n.keyType !== field.keyType ? '映射键类型变化（可能丢失键或解码失败）' : '',
        n.type !== field.type ? (n.map && field.map ? '映射值类型变化' : '类型变化') + '（需核对双向解码）' : '',
        n.repeated !== field.repeated ? '重复性变化（可能丢失多值）' : '',
        n.required !== field.required ? (n.required ? '改为必填（新版可能拒绝缺少该字段的旧数据）' : '取消必填（旧版可能拒绝缺少该字段的新数据）') : '',
        !n.map && !field.map && n.repeated === field.repeated && n.required === field.required && n.rule !== field.rule
          ? '字段规则变化（存在性或互斥语义改变）' : '',
      ].filter(Boolean);
      if (changes.length) rows.push([name, id, field.text, n.text, changes.join('、')]);
    }
    for (const [id, field] of next.fields) {
      if (field.required && !old.fields.has(id)) rows.push([name, id, '', field.text, '新增必填字段（新版可能拒绝旧数据）']);
    }
  }
  return csv(rows);
}

register(['proto-diff'], ({ input, options }) => proto(input, options));
