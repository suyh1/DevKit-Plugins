import { register } from '../../sdk/tool';

register(['demo-upper'], ({ input, options }) => {
  const count = Number(options?.count ?? 1);
  if (!Number.isInteger(count) || count < 1 || count > 5) throw Error('重复次数须为 1 至 5');
  return input.toUpperCase().repeat(count);
});
