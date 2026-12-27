import {decimalDigits,type ComparisonInfo} from './display';
import ExcelJS from 'exceljs';
import { csv, type FileReport, type Opt } from '../../sdk/tool';
import { archiveEntries } from './archive';

type Sheet = { state: string; merges: Set<string>; cells: Map<string, Cell> };
type Cell = { formula?: string; value: string; places:number };
const valueOf = (x: unknown) => x === undefined || x === null ? '' : x instanceof Date ? '日期 '+x.toISOString() : JSON.stringify(x);
function safe(x: string) {
  return /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(x) ? "'" + x : x;
}
export async function compareExcel(left: File, right: File | undefined, options: Opt): Promise<FileReport> {
  if (!right) throw Error('请同时选择基准与待查工作簿。');
  let bytesLeft = 160_000_000, cellsLeft = 300_000;
  async function index(file: File) {
    const bytes = await file.arrayBuffer();
    for (const e of archiveEntries(bytes)) bytesLeft -= e.size;
    if (bytesLeft < 0) throw Error('双簿累计展开超过 160 MB，请拆分后再对比。');
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(bytes);
    const sheets = new Map<string,Sheet>();
    for (const s of book.worksheets) {
      const cells = new Map<string, Cell>();
      sheets.set(s.name,{state:s.state, merges:new Set(options.sheet && options.sheet!==s.name ? [] : s.model.merges), cells});
      if (options.sheet && options.sheet !== s.name) continue;
      s.eachRow(row => row.eachCell(c => {
        if (c.type === ExcelJS.ValueType.Merge) return;
        if (--cellsLeft < 0) throw Error('双簿超过 30 万个非空单元格，请指定一张表或拆分工作簿。');
        const formula = c.formula;
        const raw=formula?c.result:c.value;
        cells.set(c.address, { formula, value: valueOf(raw), places: typeof raw==='number'?decimalDigits(c.numFmt):0 });
      }));
    }
    return sheets;
  }
  const a=await index(left), b=await index(right);
  const names=[...new Set([...a.keys(), ...b.keys()])];
  if (!names.length || (options.sheet && !names.includes(options.sheet))) throw Error('工作表不存在，请核对名称。');
  const counts = new Map<string,number>();
  const decimals:number[]=[];
  const header = ['工作表','坐标','变化','基准','待查','基准公式','待查公式','缓存状态'];
  const lines=[csv([header])];
  // Four concise fields let FileWorkbench show the values inline. Keep the full eight export columns.
  const preview=[csv([['工作表与坐标','变更类型','基准','待查']])];
  const display=(formula:string,value:string)=>formula ? '公式 ='+formula+' · 缓存 '+(value||'未知') : value;
  let size=0;
  for (const name of names) {
    if (options.sheet && options.sheet !== name) continue;
    const l=a.get(name),r=b.get(name);
    function emit(address:string, kind:string, before:string, after:string, f='', g='',cache='') {
      counts.set(kind,(counts.get(kind)??0)+1);
      if (options.kind && options.kind !== '全部变化' && options.kind !== kind) return;
      const line=csv([[name,address,kind,before,after,f,g,cache].map(safe)]);
      if ((size+=line.length)>12_000_000) throw Error('差异超过输出上限，请按表名或变化类型缩小范围。');
      lines.push(line);
      decimals.push(Math.max(l?.cells.get(address)?.places??0,r?.cells.get(address)?.places??0));
      if(preview.length<=500)preview.push(csv([[
        name+' · '+address,kind,display(f,before),display(g,after)
      ].map(safe)]));
    }
    if (l?.state!==r?.state) emit('—','工作表',l?.state??'不存在',r?.state??'不存在');
    if(!l || !r) continue;
    for (const m of l.merges) if (!r.merges.has(m)) emit(m,'合并区域','已合并','未合并');
    for (const m of r.merges) if (!l.merges.has(m)) emit(m,'合并区域','未合并','已合并');
    function compare(address:string) {
      const x=l!.cells.get(address), y=r!.cells.get(address);
      const fx=x?.formula, fy=y?.formula;
      const before=x?.value ?? '不存在',after=y?.value ?? '不存在';
      if (fx || fy) {
        const unknown=!!((fx&&!x?.value)||(fy&&!y?.value));
        if(fx!==fy) emit(address,'公式',before,after,fx,fy,unknown?'未知':'有缓存或常量');
        if(fx && fy && (unknown || before!==after))
          emit(address,unknown?'缓存未知':'缓存',before,after,fx,fy,unknown?'未知':'缓存不同');
      } else if (before!==after) emit(address,'常量',before,after);
    }
    for (const address of l.cells.keys()) compare(address);
    for (const address of r.cells.keys()) if (!l.cells.has(address)) compare(address);
  }
  const hidden = names.filter(n=>[a.get(n),b.get(n)].some(s=>s && s.state!=='visible'));
  const details: ComparisonInfo={counts:Object.fromEntries(counts),hidden,rows:lines.length-1,decimals};
  return {
    details,
    summary: [Array.from(counts,([k,n])=>k+' '+n).join(' · ')||'范围内未发现差异',
      '当前筛选 '+(lines.length-1)+' 条，预览前 500 条。按坐标比较，不重算公式。',
      '任一工作簿中的隐藏表：'+(hidden.join('、')||'无')].join('\n'),
    rows: preview.join('\r\n'),
    blob:new Blob(['\ufeff',lines.join('\r\n')],{type:'text/csv;charset=utf-8'}),
    choices:names,ext:'csv'
  };
}
