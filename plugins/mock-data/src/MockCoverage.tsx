import {useEffect,useMemo,useRef,useState} from 'react';
import {saveText} from 'devkit:v1/files';
import {readEndpoints} from 'devkit:v1/endpoints';
import {collab,useLive} from 'devkit:v1/collaboration';
import {openWorkspaceLink} from 'devkit:v1/navigation';
import {workspaceRestriction} from 'devkit:v1/related';
import {inspectCoverage,type RouteRecord} from './coverage';

const load=async()=>{
  if(workspaceRestriction('http')) throw Error('无法核对');
  const visible=await readEndpoints();
  return visible.map(({name,id,endpoints})=>({name,id,endpoints:endpoints.map(({id,method,path,responses})=>({
    id,method,path,responses:responses.map(({status})=>({status}))
  }))}));
};
function ratio(value:number,count:number){return count?value+' / '+count+'（'+(value*100/count).toFixed(1)+'%）':'无可核实项'}
export function MockCoverage({routes,close}:{routes:RouteRecord[];close:()=>void}){
  const projects=useLive(true,load,15000);
  const [project,setProject]=useState(''),[collection,setCollection]=useState<string>(),[prefix,setPrefix]=useState('');
  const selected=projects.value?.find(x=>x.id===project);
  const groups=useMemo(()=>Array.from(new Set(routes.map(x=>x.project||''))),[routes]);
  const [filter,setFilter]=useState(''),[limit,setLimit]=useState(50);
  const ok=!prefix || /^\/[^?#]*[^/?#]$/.test(prefix);
  const report=useMemo(()=>ok&&selected&&collection!==undefined&&groups.includes(collection)?
    inspectCoverage(selected.endpoints,routes.filter(r=>(r.project||'')===collection),prefix):undefined,
    [selected,routes,prefix,collection,ok]);
  const denied=workspaceRestriction('http')||workspaceRestriction('mock')||projects.error;
  const list=useMemo(()=>report?.findings.filter(i=>!filter||i.kind===filter)??[],[report,filter]);
  const [saving,save]=useState(false),[message,note]=useState('');
  const version=useRef(0);
  useEffect(()=>{
    ++version.current;save(false);note('');
    return ()=>{++version.current};
  },[project,collection,prefix,filter,denied]);
  async function exportCoverage(){
    if(!report||denied||saving)return;
    const token=++version.current;
    save(true);note('');
    try{
      const [fresh,mocks]=await Promise.all([load(),collab<RouteRecord[]>('mock','list')]);
      if(token!==version.current)return;
      const next=fresh.find(p=>p.id===project);
      const subset=mocks.filter(r=>(r.project||'')===collection);
      if(!next||!subset.length||workspaceRestriction('http')||workspaceRestriction('mock'))throw Error('无法核对当前权限，请重新读取。');
      const now=inspectCoverage(next.endpoints,subset,prefix);
      if(JSON.stringify(now)!==JSON.stringify(report))throw Error('声明已更改，请复查后重新导出。');
      const findings=now.findings.filter(f=>!filter||f.kind===filter).map(({kind,name,detail})=>({kind,name,detail}));
      const result=await saveText(JSON.stringify({...now,findings},null,2),'Mock-覆盖检查.json');
      if(token===version.current)note(result);
    }catch(e){if(token===version.current){note((e as Error).message);void projects.refresh()}}
    finally{if(token===version.current)save(false)}
  }
  function reset(){setFilter('');setLimit(50)}
  return <section className="mock-coverage">
    <div className="collab-bar"><h2>检查覆盖</h2><button onClick={close}>返回模拟接口</button></div>
    {denied?<p role="status">无法核对，请确认接口读取权限和网络。<button onClick={()=>void projects.refresh()}>重新读取</button></p>:<>
      <p>仅核对已保存的声明，不发送请求。覆盖比例不表示执行命中率。仅已发布场景计入分子。导出会重新读取并核对声明，包含当前筛选下的全部问题。</p>
      <div className="mock-coverage-controls">
        <label>API 项目<select value={selected?.id||''} onChange={e=>{setProject(e.target.value);reset()}}>
          <option value="">{!projects.value?'正在读取…':'选择可见项目'}</option>
          {projects.value?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        <label>Mock 集合<select value={collection===undefined?'':String(groups.indexOf(collection)+1)||''} onChange={e=>{setCollection(groups[Number(e.target.value)-1]);reset()}}>
          <option value="">选择集合</option>{groups.map((g,i)=><option key={g} value={i+1}>{g||'未分组'}</option>)}
        </select></label>
        <label>追加到 Mock 路径前的前缀<input placeholder="例如 /api，可留空" value={prefix} onChange={e=>{setPrefix(e.target.value);reset()}}/></label>
        <button onClick={()=>void projects.refresh()}>复查</button>
      </div>
      {!ok&&<p role="status">前缀须以 / 开头，结尾不含 /，不带查询串或片段。</p>}
      {report&&<>
        <h3>操作覆盖 {ratio(report.covered,report.total)} · 响应覆盖 {ratio(report.matched,report.expected)}</h3>
        <label>筛选问题 <select value={filter} onChange={e=>{setFilter(e.target.value);setLimit(50)}}><option value="">全部</option>
          {[...new Set(report.findings.map(i=>i.kind))].map(k=><option key={k}>{k}</option>)}</select> · {list.length} 条</label>
        <button className="secondary-button" disabled={saving} onClick={()=>void exportCoverage()}>另存覆盖统计与筛选问题 JSON</button>
        {message&&<p role="status">{message}</p>}
        <div className="mock-coverage-list">
        {list.slice(0,limit).map((f,i)=><div className="collab-bar" key={i}>
          <span><strong>{f.kind}</strong>　<code>{f.name}</code>　{f.detail}</span>
          {(f.endpoint||f.route)&&<button onClick={()=>{
            if(workspaceRestriction('http')||workspaceRestriction('mock'))return;
            if(f.endpoint)openWorkspaceLink('http',project+':'+f.endpoint);
            else {close();openWorkspaceLink('mock',f.route)}
          }}>{f.endpoint?'查看定义':'查看场景'}</button>}</div>)}
        {list.length>limit&&<button onClick={()=>setLimit(limit+50)}>再显示 50 条</button>}
        </div>
      </>}
    </>}
  </section>
}
