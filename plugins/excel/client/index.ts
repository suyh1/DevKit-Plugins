import type { Opt } from '../../../sdk/tool';
import Workbook from './Workbook';
import Comparison from './Comparison';
import { Fields, CompareFields } from './fields';
export const tools = {
  'excel-inspect': {
    directory: { section: 'tables', position: 60, purpose: '查看 XLSX 工作表' },
    file: {
      Workbench: Workbook,
      accept: '.xlsx',
      table: true,
      ResultFields: Fields,
      onPick: () => ({ sheet: '' }),
      exportSuffix: (o: Opt, names: string[]) => o.sheet || names[0],
      hint: '检查一份工作簿。对比两份文件可在工具库打开「Excel 双簿逐格对比」。',
    },
  },
  'excel-compare': {
    directory: { section: 'tables', position: 70, purpose: '逐格对比两份 XLSX' },
    file: {
      Workbench: Comparison,
      accept: '.xlsx',
      Fields: CompareFields,
      source: '基准工作簿',
      second: '待查工作簿',
      title: '双簿逐格对比',
      hint: '按工作表名与坐标对齐，不重算公式。下载当前筛选的全部差异 CSV。',
      exportSuffix: () => '差异',
    },
  },
};
