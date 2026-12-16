import { fileWorker, localFiles } from '../../../tool-ui/LocalFiles';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = {
  [meta.id]: localFiles(
    meta,
    '.csv,.parquet',
    async (args) => {
      const stamp = JSON.stringify(args.options);
      const confirmed = args.slot.confirm === stamp;
      args.slot.confirm = undefined;
      return fileWorker(meta, { ...args, options: { ...args.options, confirm: confirmed ? 'yes' : 'no' } });
    },
    Preview,
    { second: '右表 CSV 或 Parquet' },
  ),
};
