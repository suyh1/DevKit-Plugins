import { csv } from '../../sdk/tool';
const paths=new Set(['query_block','nested_loop','table','ordering_operation','grouping_operation','duplicates_removal','windowing','windows','buffer_result','attached_subqueries','materialized_from_subquery','optimized_away_subqueries','select_list_subqueries','union_result','query_specifications','having_subqueries','update_value_subqueries','rows_examined_per_scan','insert_from']);
const metadata=new Set(['cost_info','possible_keys','used_key_parts','ref','used_columns','partitions','order_by','sort_cost','functions','filesort_key']);
const shown=(v:unknown)=>{
  const text=v==null?'未知':typeof v==='object'?JSON.stringify(v):String(v);
  return /^[\s]*[=+@-]/.test(text)?"'"+text:text;
};
export function mysqlPlan(input:string){
  const root=JSON.parse(input);
  if (!root?.query_block || typeof root.query_block!=='object'||Array.isArray(root.query_block)||
      (root.format_version!==undefined&&!/^1(?:\.|$)/.test(String(root.format_version))))
    throw Error('仅支持 MySQL 8 EXPLAIN FORMAT=JSON 的 query_block 结构（格式版本 1）。');
  const rows:unknown[][]=[['节点路径','计划树','表','访问方式','所用索引','每次估读行数','通过率 %','排序','依据（原始字段）']];
  const queue:[unknown,number][]=[[root,0]];
  for(let i=0;i<queue.length;i++){
    const [x,depth]=queue[i];
    if(depth>64||queue.length>100000)throw Error('计划过深或过大，请缩小分析范围。');
    if(x&&typeof x==='object') for(const v of Object.values(x)) if(v && typeof v==='object')queue.push([v,depth+1]);
  }
  const childPath=(base:string,key:string)=>base+(/^[A-Za-z_]\w*$/.test(key)?'.'+key:'['+JSON.stringify(key)+']');
  function visit(v:unknown,name:string,path:string,depth:number){
    if(rows.length>5000||path.length>1000)throw Error('计划节点过多，请缩小范围。');
    if(Array.isArray(v)&&paths.has(name)){v.forEach((item,i)=>visit(item,name,path+'['+i+']',depth+1));return}
    if(!v||typeof v!=='object')return;
    const n=v as Record<string,unknown>,table=name==='table';
    const fields=Object.entries(n).filter(([k,x])=>metadata.has(k)||!x||typeof x!=='object');
    const label='　'.repeat(depth)+(paths.has(name)?name:'未解析 · '+name);
    const raw=JSON.stringify(paths.has(name)?Object.fromEntries(fields):v);
    rows.push([path,label,table?shown(n.table_name):'',table?shown(n.access_type):'',
      table?shown(n.key??'未声明'):'',table?shown(n.rows_examined_per_scan):'',table?shown(n.filtered):'',
      n.using_filesort===true?'文件排序':n.using_filesort===false?'未用文件排序':'',
      raw.length>8000?raw.slice(0,8000)+'…（已截取，按路径回查原文）':raw]);
    if(!paths.has(name))return;
    for(const [key,child] of Object.entries(n))if(child&&typeof child==='object'&&!metadata.has(key))visit(child,key,childPath(path,key),depth+1);
  }
  visit(root.query_block,'query_block','$.query_block',0);
  for(const [name,value] of Object.entries(root)){
    if(name!=='query_block'&&value&&typeof value==='object')visit(value,name,childPath('$',name),0);
  }
  return csv(rows);
}
