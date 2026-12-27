import { Lighthouse } from './Lighthouse';
import { Bundles } from './Bundles';
import { Profile } from './Profile';
import { SourceMap } from './SourceMap';
import { LighthouseFields } from './LighthouseFields';
import * as reports from './reports';
export const tools = {
  'lighthouse-compare': {
    directory: { section: 'diagnostics', position: 70, purpose: '对照两份 Lighthouse 报告' },
    file: {
      accept: '.json',
      Fields: LighthouseFields,
      Workbench: Lighthouse,
      source: '基准报告',
      second: '待查报告',
      hint: '仅分析本地 JSON。环境不同只展示读数。下载 CSV 不含 URL 查询串。',
      exportSuffix: () => 'Lighthouse-差异',
    },
  },
  'source-map': { directory: { section: 'diagnostics', position: 40, purpose: '从堆栈和映射表定位源码' }, Report: reports.Frames, Document: SourceMap },
  'bundle-size': { directory: { section: 'diagnostics', position: 60, purpose: '对比两次构建的体积' }, Report: reports.BundleChanges, Document: Bundles },
  'cpu-profile': { directory: { section: 'diagnostics', position: 50, purpose: '从 CPU 采样查找热点' }, Report: reports.Samples, Document: Profile },
};
