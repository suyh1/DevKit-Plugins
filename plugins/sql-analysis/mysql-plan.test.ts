import {expect,it} from 'vitest';
import {mysqlPlan} from './mysql-plan';
import {mysqlSource} from './client/mysql-source';
it('按原始路径核对表节点及未知数组，无原型链访问，长节点截取',()=>{
 const root={query_block:{nested_loop:[{table:{table_name:'a'}}], 'future.data':[1,2]}, next_version:{source:'future'}};
 const report=mysqlPlan(JSON.stringify(root));
 expect(report).toContain('未解析 · next_version');
 expect(report).toContain('[1,2]');
 expect(mysqlSource(root,'$.query_block.nested_loop[0].table')).toContain('"table_name": "a"');
 expect(mysqlSource(root,'$.query_block["future.data"][1]')).toEqual('2');
 expect(mysqlSource(root,'$.constructor')).toBe('');
 expect(mysqlSource(root,'$.query_block[0]')).toBe('');
 expect(mysqlSource({long:'X'.repeat(12000)},'$.long')).toContain('已截取');
});
it('MySQL 访问次序、排序、物化子查询、未知节点、空值与无索引',()=>{
 const report=mysqlPlan(JSON.stringify({query_block:{ordering_operation:{using_filesort:true,nested_loop:[
 {table:{table_name:'orders',access_type:'ALL',rows_examined_per_scan:null,filtered:0}},
 {table:{table_name:'books',key:'idx',materialized_from_subquery:{query_block:{table:{table_name:'titles'}}}}}
 ]},extra:{list:[1,2]}}}));
 expect(report).toContain('orders,ALL,未声明,未知,0');
 expect(report).toContain('文件排序');
 expect(report).toContain('nested_loop[1].table.materialized_from_subquery.query_block.table');
 expect(report).toContain('未解析 · extra');
 expect(()=>mysqlPlan('{"format_version":"2.0","query_block":{}}')).toThrow();
 expect(()=>mysqlPlan('{"query_block":'+ '{"x":'.repeat(80)+'{}'+'}'.repeat(81))).toThrow(/过深/);
});
