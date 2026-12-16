import {expect,it} from 'vitest';
import {snapshot,schemaDiff,dictionary,renderDiff,tableLabel} from './schema-diff';
function example(engine:string,database:string,schema:string,changed=false){
 return snapshot({version:1,engine,database,password:'秘密',host:'example.net',captured:new Date().toISOString(),state:'complete',
  tables:[{schema,name:'sales',columns:[['items',changed?'BIGINT':'INT',changed?'否':'是',changed?'1':'0']],indexes:[['i',changed?'是':'否',changed?'a,b':'b,a']]}]});
}
it('异引擎、字段截断和索引截断都拒绝输出差异',()=>{
 const x=example('postgresql','a','public');
 expect(()=>schemaDiff(x,example('mysql','a','public'),false)).toThrow(/相同引擎/);
 const t=x.tables[0];
 const columns=Array.from({length:500},(_,i)=>['id'+i,'int','是','']);
 expect(snapshot({...x,tables:[{...t,columns}]}).tables[0].columns).toHaveLength(500);
 expect(()=>snapshot({...x,tables:[{...t,columns:Array.from({length:501},(_,i)=>['id'+i,'int','是',''])}]})).toThrow();
 expect(()=>snapshot({...x,tables:[{...t,indexes:Array.from({length:201},(_,i)=>['i'+i,'是','id'])}]})).toThrow();
});
it.each(['postgresql','mysql','sqlite'])('只比较同引擎、明确库映射，分离结构属性和索引字段顺序 %s',engine=>{
 const a=example(engine,'a','public'),b=example(engine,'b','public',true);
 expect(()=>schemaDiff(a,b,false)).toThrow(/映射/);
 expect(schemaDiff(a,b,true).map(x=>x.field)).toEqual(['类型','必填','默认值','唯一','字段顺序或定义']);
 expect(schemaDiff(a,example(engine,'a','test'),false)[0].field).toBe('采集范围');
 expect(dictionary(a)).not.toContain('秘密');
 expect(JSON.stringify(a)).not.toContain('example.net');
 expect(()=>snapshot({...a,state:'failed'})).toThrow();
 expect(()=>snapshot({...a,version:2})).toThrow(/版本/);
});
it.each(['sqlite','mysql','postgresql'])('%s 未知的库名必须明确映射，旧快照不需要补写路径',engine=>{
 const a=example(engine,'',''),b=example(engine,'','',true);
 expect(()=>schemaDiff(a,b,false)).toThrow(/映射/);
 expect(()=>schemaDiff({...a,database:' '},{...b,database:' '},false)).toThrow(/映射/);
 expect(schemaDiff(a,b,true)).toHaveLength(5);
});
it('模式和表名边界在列表、过滤、字典和导出中一致，分隔符不会造成碰撞',()=>{
 const doc=(changed:boolean)=>{
   const raw=example('postgresql','app','',changed);
   return snapshot({...raw,tables:[{...raw.tables[0],schema:'sales.eu',name:'orders'},{...raw.tables[0],schema:'sales',name:'eu.orders'}]});
 };
 const a=doc(false),b=doc(true);
 const rows=schemaDiff(a,b,false);
 const names=['"sales.eu".orders','sales."eu.orders"'];
 expect(Array.from(new Set(rows.map(r=>r.table)))).toEqual(names);
 for(const name of names){
   expect(dictionary(a)).toContain(name);
   const filtered=rows.filter(r=>r.table===name);
   expect(filtered).toHaveLength(5);
   expect(renderDiff(filtered)).not.toContain(names.find(other=>other!==name));
 }
 expect(tableLabel('s"1','v')).toBe('"s""1".v');
 expect(tableLabel('','a.b')).not.toBe(tableLabel('a','b'));
});
