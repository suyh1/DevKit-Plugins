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
      status: (report) =>
        report.blocked
          ? '请核对字段'
          : !report.details
            ? report.blob
              ? report.summary
              : '请核对联接计划'
            : report.blob
              ? '生成 ' + report.details.actual + ' 行'
              : '联接预计 ' + report.details.pairs + ' 行',
      directory: { section: 'files', position: 15, purpose: '按键关联 CSV 或 Parquet 表' },
      second: '右表 CSV 或 Parquet',
      samples: () => [
        new File(['id,name\n001,A\n002,B'], 'left.csv'),
        new File(['id,amount\n001,2\n001,3'], 'right.csv'),
      ],
      reset: (_o, right) => (right ? { rightKey: '', metric: '' } : { leftKey: '', filterKey: '' }),
    },
  ),
};
