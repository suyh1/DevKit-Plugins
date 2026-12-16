import { fileWorker, localFiles } from '../../../tool-ui/LocalFiles';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = {
  [meta.id]: localFiles(
    meta,
    '.csv,.parquet',
    async (args) => {
      const stamp = JSON.stringify(args.options);
      const confirmed = args.slot.confirm === stamp && args.slot.report?.plan;
      const proof = confirmed ? args.slot.report.plan : '';
      args.slot.confirm = undefined;
      const result = await fileWorker(meta, {
        ...args,
        options: { ...args.options, confirm: confirmed ? 'yes' : 'no', proof },
      });
      args.slot.columns = result.columns;
      return result;
    },
    Preview,
    {
      second: '右表 CSV 或 Parquet',
      reset: () => ({ leftKey: '', rightKey: '', metric: '', filterKey: '' }),
      hide: (f, o) =>
        (f.key === 'metric' && !['sum', 'min', 'max'].includes(o.aggregate)) ||
        (f.key === 'value' && ['empty', 'filled'].includes(o.filterMode)),
    },
  ),
};
