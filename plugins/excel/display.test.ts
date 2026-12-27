import ExcelJS from 'exceljs';
import { expect, it } from 'vitest';
import { inspect } from './tool';
import { compareExcel } from './compare';
import { decimalDigits, delta, fixed, type WorkbookInfo, type ComparisonInfo } from './display';

async function book(change:boolean) {
  const b=new ExcelJS.Workbook();
  const sheet=b.addWorksheet('订单明细');
  sheet.addRow(['编号','状态','负责人','金额','城市']);
  for(let i=1;i<=250;i++){
    const row=sheet.addRow(['DK-'+String(i).padStart(4,'0'),'待确认','Alex',(i+Number(change))*15,'上海']);
    row.getCell(4).numFmt='0.00';
  }
  const totals=b.addWorksheet('结算',{state:'hidden'});
  totals.mergeCells('A1:B1');
  totals.getCell('A1').value='结算';
  totals.getCell('A2').value='金额';
  totals.getCell('B2').value={formula:'SUM(订单明细!D2:D251)'};
  return new File([new Uint8Array(await b.xlsx.writeBuffer())],'账簿.xlsx');
}
it('retains sheet metadata, hidden formula status and full raw CSV independent of display scale',async()=>{
  const file=await book(false);
  const result=await inspect(file,{});
  const info=result.details as WorkbookInfo;
  expect(info.sheets).toEqual([
    {name:'订单明细',state:'visible',rows:250,columns:5,formulas:0,merges:0,firstIsHeader:true},
    {name:'结算',state:'hidden',rows:2,columns:2,formulas:1,merges:1,firstIsHeader:false},
  ]);
  expect(info.decimalPlaces).toEqual([[3,2]]);
  expect(result.data?.split('\r\n')[1]).toBe('DK-0001,待确认,Alex,15,上海');
  const selected=await inspect(file,{sheet:'结算'});
  expect((selected.details as WorkbookInfo).ranges).toEqual(['A1:B1']);
  expect(selected.rows).toContain('未保存结果');
  expect(selected.data).not.toContain('DK-0001');
});
it('records all category counts even when the exported comparison is narrowed to one cache',async()=>{
  const left=await book(false),right=await book(true);
  const all=await compareExcel(left,right,{});
  const meta=all.details as ComparisonInfo;
  expect(meta.counts).toEqual({常量:250,缓存未知:1});
  expect(meta.rows).toBe(251);
  expect(meta.decimals.slice(0,250)).toEqual(Array(250).fill(2));
  const filtered=await compareExcel(left,right,{kind:'缓存未知'});
  expect(filtered.details).toMatchObject({counts:meta.counts,rows:1,hidden:['结算']});
  const rows=(await filtered.blob!.text()).split('\r\n');
  expect(rows).toHaveLength(2);
  expect(rows[1].split(',')).toHaveLength(8);
  expect(rows[1]).toContain('结算,B2,缓存未知');
});
it('honors simple decimal masks without rounding, or coercing dates, strings and missing values',()=>{
  expect(decimalDigits('0.00')).toBe(2);
  expect(decimalDigits('#,##0.000')).toBe(3);
  for(const mask of ['yyyy-mm-dd','0.0%','0.00E+00'])expect(decimalDigits(mask)).toBe(0);
  expect(fixed('15',2)).toBe('15.00');
  expect(fixed('1.023',2)).toBe('1.023');
  expect(fixed('"0015"',2)).toBe('"0015"');
  expect(delta('15','30',2)?.result).toBe('+15.00');
  expect(delta('9007199254740993.09','9007199254740993.07')?.result).toBe('-0.02');
  expect(delta('0.3','0.1')?.result).toBe('-0.2');
  expect(delta('不存在','10')).toBeUndefined();
});
