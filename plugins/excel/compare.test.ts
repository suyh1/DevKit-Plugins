import { expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {compareExcel} from './compare';
async function file(other=false) {
  const b=new ExcelJS.Workbook(),s=b.addWorksheet('=风险');
  s.getCell('A1').value={formula:other?'2+1':'1+2',result:3};
  s.getCell('B1').value={formula:'2+2',result:other?4:0};
  s.getCell('A2').value={formula:'1+1'};
  s.getCell('A3').value=other?'':0;
  if(other){s.mergeCells('A4:B4');b.addWorksheet('附表').state='hidden'}
  b.addWorksheet('参考');b.addWorksheet('总计');
  return new File([new Uint8Array(await b.xlsx.writeBuffer())],'report.xlsx');
}
it('区分公式、零缓存与未知，过滤保留完整导出并阻止公式注入',async()=>{
  const l=await file(), r=await file(true);
  const x=await compareExcel(l,r,{});
  expect(x.rows).toContain("'=风险,A1,公式,3,3");
  expect(x.rows).toContain('B1,缓存,0,4');
  expect(x.rows).toContain('A2,缓存未知');
  expect(x.rows).toContain('A3,常量,0,');
  expect(x.rows).toContain('A4:B4,合并区域');
  expect(x.summary).toContain('附表');
  const y=await compareExcel(r,l,{kind:'工作表'});
  expect(await y.blob?.text()).toContain('工作表,hidden,不存在');
  expect(y.rows).not.toContain('A2');
  await expect(compareExcel(l,undefined,{})).rejects.toThrow(/待查/);
});
