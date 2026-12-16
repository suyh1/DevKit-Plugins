module.exports = async (id, find, wait, context) => {
  if (id === 'proto-diff') await wait(find('.output-card') + '?.textContent.includes("已保留编号")', 'Protobuf 示例缺少保留字段的兼容性结果');
  if (context) await require('./offline-tools-smoke.cjs')({
    ...context,
    id: id.split('/').at(-1),
    waitFor: condition => wait(condition, id + ' 文件回归超时 ' + condition.slice(0, 140), 22_000),
  });
};
