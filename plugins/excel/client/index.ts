import {Fields, CompareFields} from './fields';
export const tools={
  'excel-inspect':{file:{accept:'.xlsx',table:true,ResultFields:Fields,
    onPick:()=>({sheet:''}),exportSuffix:(o,names)=>o.sheet||names[0],
    hint:'检查一份工作簿。对比两份文件可在工具库打开「Excel 双簿逐格对比」。'}},
  'excel-compare':{file:{accept:'.xlsx',Fields:CompareFields,source:'基准工作簿',second:'待查工作簿',
    title:'双簿逐格对比',hint:'按工作表名与坐标对齐，不重算公式。下载当前筛选的全部差异 CSV。',exportSuffix:()=> '差异'}}
};
