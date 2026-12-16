export type Definition = {
  id:string; method:string; path:string; responses:{status:string}[];
};
export type RouteRecord = {
  id:string; project?: string; method:string; path:string; published:boolean;
  statuses?: number[]; dataset?: unknown;
};
type Finding={kind:string; name:string; detail:string; endpoint?:string; route?:string};
function key(method:string,path:string){
  return method.toUpperCase()+' '+path.split('/').map(part=>/^(?:\{[^{}]+\}|:[\w-]+)$/.test(part)?'{}':part).join('/');
}
export function inspectCoverage(endpoints: Definition[],routes: RouteRecord[],prefix=''){
  const operations=new Map<string,Definition[]>(),mocks=new Map<string,RouteRecord[]>();
  const findings:Finding[]=[];
  let total=0,covered=0,expected=0,matched=0;
  for(const e of endpoints){
    const name=key(e.method,e.path.startsWith('/')?e.path.split(/[?#]/,1)[0]:'（路径格式无效）');
    if(!e.path.startsWith('/')||/[?#]/.test(e.path)||!e.method) {
      findings.push({name,kind:'不可核实',detail:'请使用不含查询串的路径模板',endpoint:e.id});continue;
    }
    const group=operations.get(name)??[]; group.push(e);operations.set(name,group);
  }
  for(const r of routes){
    const name=key(r.method,r.path.startsWith('/')?prefix+r.path.split(/[?#]/,1)[0]:'（路径格式无效）');
    if(!r.path.startsWith('/')||/[?#]/.test(r.path)||!r.method){
      findings.push({name,kind:'不可核实',detail:'请使用不含查询串的路径模板',route:r.id});continue;
    }
    if(r.dataset||!r.statuses) {
      findings.push({name,kind:'不可核实',detail:r.dataset?'动态数据集':'缺少场景声明，请刷新服务',route:r.id});continue;
    }
    if(!r.published) findings.push({name,kind:'草稿',detail:'未发布，不计入覆盖',route:r.id});
    else if(!operations.has(name)) findings.push({name,kind:'多余场景',detail:'无对应操作',route:r.id});
    else {
      const group=mocks.get(name)??[]; group.push(r);mocks.set(name,group);
    }
  }
  for (const [name,group] of operations) {
    if(group.length!==1){
      for(const e of group) findings.push({name,kind:'歧义',detail:'多个操作共享模板，排除在分母外',endpoint:e.id});
      continue;
    }
    const e=group[0], linked=mocks.get(name)??[];
    total++;if(linked.length) covered++;
    else findings.push({name,kind:'缺操作',detail:'没有匹配的已发布接口',endpoint:e.id});
    const statuses=new Set(linked.flatMap(r=>r.statuses!.map(String)));
    const codes=new Set(e.responses.map(r=>r.status));
    for(const code of codes){
      if(!/^[1-5]\d\d$/.test(code)) {
        findings.push({name,kind:'非明确状态码',detail:code||'空值',endpoint:e.id});continue;
      }
      expected++;
      if(statuses.has(code))matched++;
      else findings.push({name,kind:'缺响应',detail:code,endpoint:e.id});
    }
    for(const status of statuses) if(!codes.has(status))
      findings.push({name,kind:'多余响应',detail:status,endpoint:e.id});
  }
  return {total,covered,expected,matched,findings};
}
