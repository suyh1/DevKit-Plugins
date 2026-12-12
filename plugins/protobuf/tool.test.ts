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
