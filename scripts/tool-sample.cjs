module.exports = async (id,find,wait) => {
  if (id === 'proto-diff') await wait(find('.output-card') + '?.textContent.includes("已保留编号")', 'Protobuf 示例缺少保留字段的兼容性结果');
};
