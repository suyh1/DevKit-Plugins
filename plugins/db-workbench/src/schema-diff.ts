type Engine='mysql'|'postgresql'|'sqlite';
export type TableInfo={name:string;schema:string;columns:string[][];indexes:string[][]};
export type Snapshot={version:1;engine:Engine;database:string;captured:string;state:'complete';tables:TableInfo[]};
const text=(value:unknown)=>{
  if(typeof value!=='string'||value.length>20000) throw Error('快照字段无效或过长。');
  return value;
};
const fields=(rows:unknown,count:number,max:number)=>{
  if(!Array.isArray(rows)||rows.length>max)throw Error('字段或索引列表异常，或已超过采集上限。请缩小表范围。');
  const names=new Set<string>();
  return rows.map(r=>{
    if(!Array.isArray(r)||r.length!==count||typeof r[0]!=='string'||names.has(r[0]))throw Error('字段或索引名重复，或结构无效。');
    names.add(r[0]);return r.map(v=>v===null?'':text(v));
  });
};
export function snapshot(raw:unknown): Snapshot {
  const x=raw as Snapshot;
  if(x?.version!==1)throw Error('需要版本 1 的结构快照。原文件不会修改。');
  if(x.state!=='complete'||!['mysql','postgresql','sqlite'].includes(x.engine)||!Number.isFinite(Date.parse(text(x.captured)))||
    !Array.isArray(x.tables)||x.tables.length>64||!x.tables.length)throw Error('仅支持 1 至 64 张表的完整快照。');
  const ids=new Set<string>();
  const tables=x.tables.map(t=>{
    const name=text(t.name), schema=text(t.schema), key=JSON.stringify([schema,name]);
    if(!name||ids.has(key))throw Error('表名为空或重复。');
    ids.add(key);
    const columns=fields(t.columns,4,500);
    if(!columns.length)throw Error('没有可读字段，请确认表存在、权限和客户端环境。');
    return {name,schema,columns,indexes:fields(t.indexes,3,200)};
  });
  return {version:1,engine:x.engine,database:text(x.database),captured:x.captured,state:'complete',tables};
}
export function needsMapping(a:Snapshot,b:Snapshot){
  return !a.database.trim() || !b.database.trim() || a.database!==b.database;
}
export function tableLabel(schema:string,name:string){
  // Quote each part independently so e.g. "sales.eu".orders stays distinct
  // from sales."eu.orders" in the selector, result tree and exported Markdown.
  const quote=(s:string)=>/[."]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
  return schema?quote(schema)+'.'+quote(name):quote(name);
}
export function schemaDiff(a:Snapshot,b:Snapshot,mapped:boolean,includeEqual=false){
  if(a.engine!==b.engine)throw Error('只能比较相同引擎。');
  if(!mapped&&needsMapping(a,b))throw Error('库名不同或无法核实，请先确认跨库映射。');
  const key=(t:TableInfo)=>JSON.stringify([t.schema,t.name]);
  const left=new Map(a.tables.map(t=>[key(t),t])),right=new Map(b.tables.map(t=>[key(t),t]));
  const changes:{table:string;item:string;field:string;before:string;after:string}[]=[];
  for(const id of new Set([...left.keys(),...right.keys()])){
    const l=left.get(id),r=right.get(id),t=(l||r)!;
    const table=tableLabel(t.schema,t.name);
    if(!l||!r){
      changes.push({table,item:'表',field:'采集范围',before:l?'可见':'未选或不可见',after:r?'可见':'未选或不可见'});
      continue;
    }
    for(const kind of ['columns','indexes'] as const) {
      const x=new Map(l[kind].map(row=>[row[0],row])),y=new Map(r[kind].map(row=>[row[0],row]));
      const labels=kind==='columns'?['字段','类型','必填','默认值']:['索引','唯一','字段顺序或定义'];
      for(const name of new Set([...x.keys(),...y.keys()])){
        const u=x.get(name),v=y.get(name),item=labels[0]+' '+name;
        if(!u||!v) changes.push({table,item,field:'存在性',before:u?'有':'无',after:v?'有':'无'});
        else for(let i=1;i<labels.length;i++){
          if(includeEqual||u[i]!==v[i])changes.push({table,item,field:labels[i],before:u[i],after:v[i]});
        }
      }
    }
  }
  return changes;
}
function code(x:string) {
 return x.replace(/[\\`*_{}[\]()<>|!#]/g,c=>'\\'+c).replace(/[\r\n]/g,' ');
}
export function dictionary(doc:Snapshot) {
 return ['# 结构字典 · '+doc.engine,code(doc.database)+' · '+new Date(doc.captured).toLocaleString(),
   ...doc.tables.flatMap(t=>['## '+code(tableLabel(t.schema,t.name)),
     '| 字段 | 类型 | 必填 | 默认值 |','| --- | --- | --- | --- |',
     ...t.columns.map(row=>'| '+row.map(code).join(' | ')+' |'),'',
     '| 索引 | 唯一 | 字段顺序或定义 |','| --- | --- | --- |',...t.indexes.map(row=>'| '+row.map(code).join(' | ')+' |'),''])
 ].join('\n');
}
export function renderDiff(rows:ReturnType<typeof schemaDiff>){
 return ['# 结构差异','单侧表仅表示采集范围不同，不能推断已删除。','| 表 | 项目 | 属性 | 基准 | 对照 |','| --- | --- | --- | --- | --- |',
 ...rows.map(r=>'| '+[r.table,r.item,r.field,r.before,r.after].map(code).join(' | ')+' |')].join('\n');
}
