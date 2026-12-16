import {useState,useEffect,useRef} from 'react';
import {opsRequest} from 'devkit:v1/operations';
import {Modal} from 'devkit:v1/forms';
import {useConfirmation} from 'devkit:v1/Confirmation';
type Packet={dir:string;channel:string;at:string;bytes:number;qos:number;dup:boolean;retain:boolean;text:string;hex:string};
type View={status:string;waiting?:number;error?:string;subscription?:string;messages:Packet[];dropped?:number};
const blank:View={status:'closed',messages:[]};
const request=(id:string,op:string,data={})=>opsRequest<View>('protocol-lab','mqtt-'+op,{...data,sessionId:id});
export function MqttSession({close}:{close:()=>void}){
  const [id]=useState(()=>crypto.randomUUID());
  const [view,show]=useState(blank),[error,note]=useState(''),[busy,lock]=useState(false);
  const [port,setPort]=useState('8883'),[username,setUser]=useState(''),[password,setPass]=useState('');
  const [channel,setTopic]=useState('devkit/test'),[qos,setQos]=useState(0),[mode,setMode]=useState('text'),[value,setValue]=useState('');
  const confirm=useConfirmation();
  const seq=useRef(0),connected=view.status==='connected',running=view.status!=='closed',ready=connected&&!view.waiting&&!busy;
  const target='mqtts://127.0.0.1:'+port;
  useEffect(()=>()=>{++seq.current;void request(id,'close').catch(()=>{})},[id]);
  useEffect(()=>{
    if(!running||busy)return;
    let active=true, timeout:ReturnType<typeof setTimeout>;
    const read=async()=>{
      const n=seq.current;
      try{
        const next=await request(id,'read');
        if(active&&n===seq.current){
          show(next);
          if(next.status==='closed'){setPass('');setUser('');setValue('');return}
        }
      }catch(e){
        if(active&&n===seq.current){
          show(blank);setPass('');setUser('');setValue('');note((e as Error).message);
          void request(id,'close').catch(()=>{});
        }
        return;
      }
      if(active)timeout=setTimeout(read,1200);
    };
    timeout=setTimeout(read,500);
    return ()=>{active=false;clearTimeout(timeout)};
  },[running,busy,id]);
  async function run(op:string){
    const n=++seq.current;
    note('');lock(true);
    try{
      if(op==='connect'&&!await confirm({title:'连接本机测试代理？',detail:target+' · 将验证 TLS 证书，使用 MQTT 3.1.1 临时会话。',confirm:'连接'}))return;
      if(op==='publish'){
        const hex=value.replace(/\s/g,'');
        if(mode==='hex'&&!/^(?:[0-9A-Fa-f]{2})*$/.test(hex)) throw Error('十六进制须为成对的字节。');
        const size=mode==='hex'?hex.length/2:new TextEncoder().encode(value).length;
        if(!await confirm({title:'发布这条消息？',detail:target+' · '+channel+' · '+size+' 字节 · QoS '+qos+' · 不保留',confirm:'发布'}))return;
      }
      if(seq.current!==n)return;
      const data=op==='connect'?{port:Number(port),username,password}:op==='close'?{}:
        {channel:op==='unsubscribe'?view.subscription:channel,qos,...(op==='publish'?{mode,value}:{})};
      const next=await request(id,op,data);
      if(seq.current===n){
        show(next);
        if(op==='connect'||op==='close')setPass('');
        if(op==='close'){setUser('');setValue('')}
      }
    }catch(e){
      if(seq.current===n){
        if(op==='connect')setPass('');
        if(op==='close'){show(blank);setPass('');setUser('');setValue('')}
        note((e as Error).message);
      }
    }
    finally{if(seq.current===n)lock(false)}
  }
  return <Modal title="MQTT 3.1.1 · 本机调试" wide close={close} closeLabel="关闭会话并清除消息">
    <div className="ops-toolbar" style={{position:'sticky',top:0,background:'var(--panel)',zIndex:2,flexWrap:'wrap'}}>
      <strong>{target} · {connected?'已连接':running?'连接中':'已关闭'}</strong>
      {running?<button className="secondary-button" onClick={()=>void run('close')}>断开并清空</button>:
        <button className="run-button" disabled={busy} onClick={()=>void run('connect')}>连接代理</button>}
    </div>
    <p role="status">{error||view.error||(view.waiting?'等待报文 '+view.waiting+' 的确认':'校验证书，不自动重连或重发。关闭会话将丢弃收发记录。')}</p>
    {!running?<div className="ops-form-grid">
      <label className="ops-field">TLS 端口<input type="number" min="1" max="65535" value={port} onChange={e=>setPort(e.target.value)}/></label>
      <label className="ops-field">用户名（可选）<input autoComplete="off" value={username} onChange={e=>setUser(e.target.value)}/></label>
      <label className="ops-field">密码（仅本次）<input type="password" autoComplete="new-password" value={password} onChange={e=>setPass(e.target.value)}/></label>
    </div>:<>
      <div className="ops-form-grid">
       <label className="ops-field">指定主题（不含通配符）<input value={channel} onChange={e=>setTopic(e.target.value)}/></label>
       <label className="ops-field">QoS<select value={qos} onChange={e=>setQos(Number(e.target.value))}><option value="0">0 · 不等待确认</option><option value="1">1 · 至少一次</option></select></label>
      </div>
      <div className="ops-toolbar">
       {view.subscription?<><span style={{overflowWrap:'anywhere'}}>订阅中 · {view.subscription}</span><button disabled={!ready} className="secondary-button" onClick={()=>void run('unsubscribe')}>取消订阅</button></>:
       <button disabled={!ready||!channel} className="secondary-button" onClick={()=>void run('subscribe')}>订阅指定主题</button>}
       <label>载荷格式<select value={mode} onChange={e=>setMode(e.target.value)}><option value="text">文本</option><option value="hex">十六进制</option></select></label>
      </div>
      {!!view.dropped&&<p role="status">已按 100 条或 256 KiB 上限移除 {view.dropped} 条旧消息。</p>}
      <div style={{maxHeight:'31vh',overflow:'auto',overflowWrap:'anywhere'}}>
       {[...view.messages].reverse().map((m,i)=><details key={m.at+'-'+(view.messages.length-i)}>
         <summary>{new Date(m.at).toLocaleTimeString()} · {m.dir} · {m.channel} · {m.bytes} 字节 · QoS {m.qos}{m.dup?' · 可能重复':''}{m.retain?' · 保留消息':''}</summary>
         <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{mode==='text'?m.text:m.hex}</pre></details>)}
      </div>
      <label className="ops-field">手动发布（最多 64 KiB）<textarea rows={3} value={value} onChange={e=>setValue(e.target.value)}/></label>
      <button disabled={!ready||!channel} className="run-button" onClick={()=>void run('publish')}>核对并发布</button>
    </>}
  </Modal>
}
