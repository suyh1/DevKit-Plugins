import { LighthouseFields } from './LighthouseFields';
import * as reports from './reports';
export const tools={
  'lighthouse-compare':{file:{accept:'.json',Fields:LighthouseFields,source:'基准报告',second:'待查报告',
   hint:'仅分析本地 JSON。环境不同只展示读数。下载 CSV 不含 URL 查询串。',exportSuffix:()=> 'Lighthouse-差异'}},
  'source-map':{Report:reports.Frames},
  'bundle-size':{Report:reports.BundleChanges},
  'cpu-profile':{Report:reports.Samples},
};
