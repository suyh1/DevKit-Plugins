import { Laptop, Network, Server, ArrowRight, ArrowLeftRight } from 'lucide-react';

type Node = { name:string; address?:string };
type Props = {
  kind:'gateway'|'routing'|'services';
  local?:'A'|'B'|'C';
  b:Node;
  a:Node;
  c:Node;
};
const names = {
  gateway:['访问端','网关','目标网段'],
  services:['访问端','中转设备','目标服务'],
  routing:['互通端','中转设备','互通端'],
};
export default function RelayMap({kind,local,a,b,c}:Props){
  const bidirectional=kind==='routing';
  const Arrow=bidirectional?ArrowLeftRight:ArrowRight;
  const label=bidirectional?'B 与 C 经 A 双向互通':'B 经 A 访问 C';
  return <div className="relay-map" role="group" aria-label={label} data-kind={kind}>
    {[b,a,c].map((node,index)=>{
      const role=(['B','A','C'] as const)[index];
      const Icon=[Laptop,Network,Server][index];
      return <div className="relay-node" data-role={role} data-local={local===role} key={role}>
        {index>0&&<div className="relay-edge" aria-hidden="true"><Arrow size={18}/></div>}
        <div><Icon size={18}/><strong>{node.name||names[kind][index]}</strong>
         <small>{role} · {names[kind][index]}{local===role?' · 本机':''}</small>
        </div>
        <code>{node.address||'待填写'}</code>
      </div>
    })}
  </div>
}

type Endpoint={role:'A'|'B'|'C';name:string;bind:string;source:string;listenPort:number;target:string;targetPort:number;hub:string};
const endpoint=(host:string,port:number)=>host&&port?host+':'+port:host;
export function ServiceMap({rule}: {rule:Endpoint}){
 const entry=endpoint(rule.bind,rule.listenPort);
 return <RelayMap kind="services" local={rule.role}
   b={{name:rule.role==='B'?'这台电脑':'访问设备',address:rule.role==='B'?entry:rule.source||(rule.bind.startsWith('127.')?'仅本机':'')}}
   a={{name:rule.role==='A'?'这台电脑':'中转主机',address:rule.role==='B'?rule.hub:entry}}
   c={{name:rule.name||'目标服务',address:endpoint(rule.target,rule.targetPort)}}/>;
}
