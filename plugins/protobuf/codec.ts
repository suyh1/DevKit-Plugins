import { parse, Type, Enum, MapField, type Field, type NamespaceBase } from 'protobufjs';
import { create, createFileRegistry, fromBinary, fromJsonString, toBinary, toJsonString } from '@bufbuild/protobuf';
import {
  DescriptorProtoSchema, FileDescriptorProtoSchema, FileDescriptorSetSchema,
  FieldDescriptorProto_Label as Label, FieldDescriptorProto_Type as Kind, type DescriptorProto,
} from '@bufbuild/protobuf/wkt';
import { base64Decode, base64Encode } from '@bufbuild/protobuf/wire';
import type { Opt } from '../../sdk/tool';

// protobuf.js parses source without fetching imports. Use Protobuf-ES descriptors
// for the wire codec so workers never need to generate or execute JS from a schema.
function scalar(type: string) {
  const key = type.toUpperCase() as keyof typeof Kind;
  if (typeof Kind[key] !== 'number') throw Error('不支持的字段类型：' + type);
  return Kind[key];
}

function fieldType(field: Field) {
  if (!field.resolvedType) return { type: scalar(field.type) };
  return { type: field.resolvedType instanceof Enum ? Kind.ENUM : Kind.MESSAGE, typeName: field.resolvedType.fullName };
}

function enums(scope: NamespaceBase) {
  return scope.nestedArray.filter(item => item instanceof Enum).map(item => ({
    name: item.name,
    value: Object.entries(item.values).map(([name, number]) => ({ name, number })),
  }));
}

function message(type: Type): DescriptorProto {
  const nestedType = type.nestedArray.filter(item => item instanceof Type).map(message);
  const fields = type.fieldsArray.map(field => {
    const detail = { name: field.name, number: field.id, jsonName: field.jsonName };
    if (field instanceof MapField) {
      const name = 'MapEntry' + field.id;
      nestedType.push(create(DescriptorProtoSchema, {
        name, options: { mapEntry: true },
        field: [
          { name: 'key', number: 1, type: scalar(field.keyType), label: Label.OPTIONAL },
          { name: 'value', number: 2, ...fieldType(field), label: Label.OPTIONAL },
        ],
      }));
      return { ...detail, type: Kind.MESSAGE, typeName: type.fullName + '.' + name, label: Label.REPEATED };
    }
    return {
      ...detail, ...fieldType(field),
      label: field.repeated ? Label.REPEATED : field.required ? Label.REQUIRED : Label.OPTIONAL,
      oneofIndex: field.partOf ? type.oneofsArray.indexOf(field.partOf) : undefined,
      proto3Optional: !!field.options?.proto3_optional,
      options: field.repeated ? { packed: field.packed } : undefined,
    };
  });
  return create(DescriptorProtoSchema, {
    name: type.name, nestedType, enumType: enums(type), field: fields,
    oneofDecl: type.oneofsArray.map(group => ({ name: group.name })),
  });
}

function schema(source: string) {
  if (!source.trim()) throw Error('请先提供 .proto 消息定义或 Base64 描述符集。');
  if (!source.includes('{')) {
    return createFileRegistry(fromBinary(FileDescriptorSetSchema, base64Decode(source)));
  }
  const parsed = parse(source, { keepCase: true });
  if (parsed.imports?.length || parsed.weakImports?.length)
    throw Error('请合并外部定义，或提供包含全部依赖的 Base64 FileDescriptorSet。');
  const root = parsed.root.resolveAll();
  const scope = parsed.package ? root.lookup(parsed.package) : root;
  if (!scope || !('nestedArray' in scope)) throw Error('无法读取消息所在的包。');
  const items = (scope as NamespaceBase).nestedArray.filter(item => item instanceof Type);
  if (!items.length) throw Error('未找到 message 消息定义。');
  const syntax = items[0].toJSON().edition || 'proto3';
  if (syntax !== 'proto3' && syntax !== 'proto2') throw Error('请提供 proto2 或 proto3 消息定义。');
  const file = create(FileDescriptorProtoSchema, {
    name: 'data.proto', package: parsed.package, syntax,
    messageType: items.map(message), enumType: enums(scope as NamespaceBase),
  });
  return createFileRegistry(file, () => undefined);
}

export function codec(input: string, options: Opt) {
  const registry = schema(input);
  const name = options.messageType?.trim().replace(/^\./, '');
  const types = [...registry].filter(item => item.kind === 'message');
  const selected = name ? types.filter(t => t.typeName === name || t.name === name) : types.filter(t => !t.parent);
  const type = selected.length === 1 ? selected[0] : undefined;
  if (!type) throw Error('请填写消息全名，例如 ' + types.slice(0, 5).map(t => t.typeName).join('、'));
  const data = options.target ?? '';
  if (options.mode === 'encode') {
    return base64Encode(toBinary(type, fromJsonString(type, data, { registry })));
  }
  return toJsonString(type, fromBinary(type, base64Decode(data)), { registry, prettySpaces: 2, useProtoFieldName: true });
}
