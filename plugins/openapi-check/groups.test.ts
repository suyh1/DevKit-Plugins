import { expect, it } from 'vitest';
import { groupRules } from './groups';

it('groups by operation and keeps escaped pointers unchanged across repeated locations', () => {
  const group = groupRules([
    ['规范错误', 'PATH002', 5, '/paths/~1order~0~1{id}/get', '参数未声明', '检查参数'],
    ['团队建议', 'OP002', 8, '/paths/~1order~0~1{id}/post', '缺少操作 ID', '检查名称'],
    ['规范错误', 'RESP002', 12, '/paths/~1order~0~1{id}/get/responses/200', '未填写说明', '补充描述'],
    ['未核实', 'REF002', 19, '/components/schemas/A/$ref', '外部引用', '检查依赖'],
  ]);
  expect(group.map((g) => g.title)).toEqual(['GET /order~/{id}', 'POST /order~/{id}', '组件 / schemas']);
  expect(group[0].rows.map((r) => r.id)).toEqual([0, 2]);
  expect(group[0].rows[1]).toMatchObject({ line: 12, pointer: '/paths/~1order~0~1{id}/get/responses/200' });
});
