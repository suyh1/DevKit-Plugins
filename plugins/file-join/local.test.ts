import { it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';
import { join } from './tool';

// Same bundled DuckDB engine, with an in-memory node binding in place of the desktop worker.
vi.mock('@duckdb/duckdb-wasm', async () => {
  const duck = await import('@duckdb/duckdb-wasm/blocking');
  const mainModule = createRequire(import.meta.url).resolve('@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm');
  const db = await duck.createDuckDB({mvp:{mainModule}}, new duck.VoidLogger(), duck.NODE_RUNTIME);
  await db.instantiate();
  return { VoidLogger:duck.VoidLogger, AsyncDuckDB:class {
    instantiate(){}
    open(options){db.open(options)}
    connect(){return db.connect()}
    registerFileBuffer(name,buffer){db.registerFileBuffer(name,buffer)}
  }};
});

it('counts high fan-out keys without expanding duplicate pairs and preserves left-join zeros', async () => {
  vi.stubGlobal('Worker',class{terminate(){}});
  try {
    const left = new File(['id,name\n'+'1,a\n'.repeat(200)+'2,b\n'],'left.csv');
    const right = new File(['id,amount\n'+'1,3\n'.repeat(150)],'right.csv');
    const options={leftKey:'id',rightKey:'id',keyType:'integer',kind:'left',aggregate:'count'};
    const plan=await join(left,right,options);
    expect(plan.summary).toContain('30001 行');
    expect(plan.plan).toBeTruthy();
    const report=await join(left,right,{...options,confirm:'yes',proof:plan.plan!});
    expect(report.preview).toEqual([['1','30000'],['2','0']]);
    const raw=await join(left,right,{...options,aggregate:'none'});
    expect(raw.blocked).toBe(true);
  }finally{vi.unstubAllGlobals()}
},30000);

it('preserves filtered text keys, nullable matches and metric aggregates',async()=>{
  vi.stubGlobal('Worker',class{terminate(){}});
  try {
    const left=new File(['id,name\n001,A\n1,B\n,C'],'left.csv');
    const right=new File(['id,amount\n001,2\n001,3\n,7'],'right.csv');
    const run=async options=>{
      const plan=await join(left,right,options);
      return join(left,right,{...options,confirm:'yes',proof:plan.plan});
    };
    const text=await run({leftKey:'id',rightKey:'id',aggregate:'count',nulls:'match'});
    expect(text.preview).toEqual([['001','2'],['','1']]);
    const filtered=await run({leftKey:'id',rightKey:'id',aggregate:'count',filterKey:'name',value:'A'});
    expect(filtered.preview).toEqual([['001','2']]);
    const totals=await run({leftKey:'id',rightKey:'id',keyType:'integer',aggregate:'sum',metric:'amount'});
    expect(totals.preview).toEqual([['1','4','10']]);
  }finally{vi.unstubAllGlobals()}
},30000);
