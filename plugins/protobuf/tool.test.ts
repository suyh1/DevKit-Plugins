import { expect, it } from 'vitest';
import { create, toBinary } from '@bufbuild/protobuf';
import { FileDescriptorSetSchema } from '@bufbuild/protobuf/wkt';
import { base64Encode } from '@bufbuild/protobuf/wire';
import { proto } from './tool';

const user = 'syntax="proto3"; message User { string name=1; int32 age=2; }';
const data = '{"name":"Ada","age":42}';
const base64 = 'CgNBZGEQKg==';

it('compares wire compatibility by qualified name and field number and distinguishes reserved numbers', () => {
  const report = proto(user, { target: 'syntax="proto3"; message User { bytes nickname=1; reserved 2; }' });
  expect(report).toMatch(/字段号复用或重命名、类型变化[\s\S]*已保留编号/);
  expect(proto(user, { target: 'message User {}' })).toContain('编号未保留');
  expect(proto(user, { target: 'package new_api; message User {}' })).toContain('消息删除');
  expect(() => proto(user, { target: '' })).toThrow('新版');
});

it('encodes and decodes known protobuf wire bytes', () => {
  expect(proto(user, { mode: 'encode', target: data })).toBe(base64);
  expect(JSON.parse(proto(user, { mode: 'decode', target: base64 }))).toEqual(JSON.parse(data));
});

it('supports nested messages, enums, oneofs, optional fields, maps, packed numbers and lossless int64 strings', () => {
  const source = 'syntax="proto3"; package dev; enum State { OFF=0; ON=1; } message Order { message Item { string sku=1; } repeated Item items=1; int64 order_id=2; map<string, int32> quantities=3; optional string note=4; oneof status { State state=5; string error=6; } repeated sint32 indexes=7; }';
  const record = { items: [{ sku: '商品1' }], order_id: '9007199254740993', quantities: { count: 3 }, note: '', state: 'ON', indexes: [1, -1, 6] };
  const encoded = proto(source, { mode: 'encode', messageType: '.dev.Order', target: JSON.stringify(record) });
  expect(JSON.parse(proto(source, { mode: 'decode', messageType: 'Order', target: encoded }))).toEqual(record);
  expect(() => proto(source, { mode: 'encode', target: '{"state":"ON","error":"failed"}' })).toThrow();
});

it('accepts a binary FileDescriptorSet supplied as Base64', () => {
  const descriptor = create(FileDescriptorSetSchema, { file: [{ name: 'user.proto', syntax: 'proto3', messageType: [
    { name: 'User', field: [{ name: 'name', number: 1, type: 9 }, { name: 'age', number: 2, type: 5 }] },
  ] }] });
  const source = base64Encode(toBinary(FileDescriptorSetSchema, descriptor));
  expect(proto(source, { mode: 'encode', target: data })).toBe(base64);
});

it('rejects missing dependencies, ambiguous names, unknown fields and bad input', () => {
  expect(() => proto('import "other.proto"; message Other {}', { mode: 'encode', target: '{}' })).toThrow('依赖');
  expect(() => proto(user + ' message Team {}', { mode: 'encode', target: data })).toThrow('消息全名');
  expect(() => proto(user, { mode: 'encode', target: '{"unknown":1}' })).toThrow();
  expect(() => proto(user, { mode: 'decode', target: '$$$' })).toThrow();
  expect(() => proto(user, { mode: 'invalid', target: '' })).toThrow('编码');
});

it('reports complete map definitions, keys, values and map-to-scalar changes at the exact field number', () => {
  const message = (definition: string) => `syntax="proto3"; package sample; message T { ${definition} data=7; }`;
  const original = message('map<string,string>');
  const key = message('map<int32,string>');
  const value = message('map<string,int32>');
  const scalar = message('string');
  const diff = proto(original, { target: key });
  expect(diff).toContain('.sample.T,7,');
  expect(diff).toContain('map<string, string> data');
  expect(diff).toContain('map<int32, string> data');
  expect(diff).toContain('映射键类型变化');
  expect(proto(original, { target: value })).toContain('映射值类型变化');
  expect(proto(original, { target: scalar })).toContain('映射与普通字段互换');
  expect(proto(scalar, { target: original })).toContain('映射与普通字段互换');
  expect(proto(original, { target: original }).split('\r\n')).toHaveLength(1);

  const convert = (from: string, to: string, data: object) => {
    const encoded = proto(from, { mode: 'encode', target: JSON.stringify({data}) });
    return JSON.parse(proto(to, { mode: 'decode', target: encoded }));
  };
  expect(() => convert(original, key, { id: 'text' })).toThrow();
  expect(() => convert(key, original, { 36: 'text' })).toThrow();
  expect(() => convert(original, value, { id: 'text' })).toThrow();
  expect(() => convert(value, original, { id: 36 })).toThrow();
  expect(convert(original, original, { id: 'text' })).toEqual({ data: { id: 'text' } });
});

it('reports required fields in both directions, additions and proto3 explicit presence', () => {
  const optional = 'syntax="proto2"; message T { optional string data=1; }';
  const required = 'syntax="proto2"; message T { required string data=1; }';
  const report = proto(optional, { target: required });
  expect(report).toContain('.T,1,optional string data,required string data,改为必填');
  expect(proto(required, { target: optional })).toContain('取消必填');
  expect(proto('syntax="proto2"; message T {}', { target: required })).toContain('新增必填字段');
  expect(proto(required, { target: required }).split('\r\n')).toHaveLength(1);
  expect(proto('syntax="proto3"; message T {string data=1;}', { target: optional.replace('proto2', 'proto3') })).toContain('字段规则变化');
  for (const [from, to] of [[required, optional], [optional, required]]) {
    const encoded = proto(from, { mode: 'encode', target: '{"data":"ok"}' });
    expect(JSON.parse(proto(to, { mode: 'decode', target: encoded }))).toEqual({data: 'ok'});
  }
  expect(() => proto(required, { mode: 'encode', target: '{}' })).toThrow();
  expect(proto(optional, { mode: 'encode', target: '{}' })).toBe('');
});
