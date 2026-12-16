import { expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {compareExcel} from './compare';
async function file(other=false) {
  const b=new ExcelJS.Workbook(),s=b.addWorksheet('=风险');
  s.getCell('A1').value={formula:other?'2+1':'1+2',result:3};
  s.getCell('B1').value={formula:'2+2',result:other?4:0};
  s.getCell('A2').value={formula:'1+1'};
  s.getCell('A3').value=other?'':0;
  const instant=new Date('2025-03-04T00:00:00.000Z');
  s.getCell('A5').value=other?instant.toISOString():instant;
  if(other)s.getCell('A6').value='';
  if(other){s.mergeCells('A4:B4');b.addWorksheet('附表').state='hidden'}
  b.addWorksheet('参考');b.addWorksheet('总计');
  return new File([new Uint8Array(await b.xlsx.writeBuffer())],'report.xlsx');
}
it('大表预览前 500 条，逐表缩小范围，CSV 保留最后位置',async()=>{
 const sample=async(value:number)=>{
   const book=new ExcelJS.Workbook();
   const main=book.addWorksheet('大表');
   for(let i=1;i<=503;i++)main.getCell('A'+i).value=value;
   book.addWorksheet('小表').getCell('B1').value=value;
   return new File([new Uint8Array(await book.xlsx.writeBuffer())],'example.xlsx');
 };
 const a=await sample(1),b=await sample(2);
 const all=await compareExcel(a,b,{});
 expect(all.rows).toContain('大表 · A500');
 expect(all.rows).not.toContain('大表 · A501');
 expect(await all.blob?.text()).toContain('大表,A503,常量,1,2');
 const small=await compareExcel(a,b,{sheet:'小表'});
 expect(small.rows).toContain('小表 · B1');
 expect(small.summary).toContain('常量 1');
 expect(await small.blob?.text()).not.toContain('大表');
 await expect(compareExcel(a,b,{sheet:'不存在'})).rejects.toThrow(/工作表不存在/);
});
it('区分公式、零缓存与未知，过滤保留完整导出并阻止公式注入',async()=>{
  const l=await file(), r=await file(true);
  const x=await compareExcel(l,r,{});
  const exported=await x.blob?.text();
  expect(exported).toContain("'=风险,A1,公式,3,3");
  expect(exported).toContain('B1,缓存,0,4');
  expect(x.rows).toContain("'=风险 · A1,公式,公式 =1+2 · 缓存 3,公式 =2+1 · 缓存 3");
  expect(x.rows).toContain('B1,缓存,公式 =2+2 · 缓存 0,公式 =2+2 · 缓存 4');
  expect(x.rows).toContain('A5,常量,日期 2025-03-04');
  expect(x.rows).toContain('A6,常量,不存在,');
  expect(x.rows).toContain('A2,缓存未知');
  expect(x.rows).toContain('A3,常量,0,');
  expect(x.rows).toContain('A4:B4,合并区域');
  expect(x.summary).toContain('附表');
  const y=await compareExcel(r,l,{kind:'工作表'});
  expect(await y.blob?.text()).toContain('工作表,hidden,不存在');
  expect(y.rows).not.toContain('A2');
  await expect(compareExcel(l,undefined,{})).rejects.toThrow(/待查/);
});
