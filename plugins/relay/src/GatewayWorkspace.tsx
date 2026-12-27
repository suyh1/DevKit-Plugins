import { useActionFocus } from '../../../tool-ui/useActionFocus';
import RelayMap from './RelayMap';
import { useCallback, useMemo, useState } from 'react';
import { isCollabDesktop, collab, useLive, useOperation } from 'devkit:v1/collaboration';
import { lanRequest } from 'devkit:v1/connections';
import type { LanHost } from './connection';
import { remoteAccess } from 'devkit:v1/remote';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import RoutingProfileDialog from './RoutingProfileDialog';
import Skeleton from 'devkit:v1/Skeleton';
import { useConfirmation } from 'devkit:v1/Confirmation';

type Deployment = { remaining?:number; id?:string; a?:string; client?:string; networks?:string[]; mode?:string; phase:string; message:string };
type Snapshot = { a:string; local?:boolean; profile?:string; links:{ address:string; network:string; device:string }[]; networks:string[]; routes:{ network:string; device:string; gateway?:string; metric:number }[]; previousTunnel?:string };
type Profiles = { profiles:{ id:string; label:string }[] };
const prefixes = (text:string) => [...new Set(text.trim().split(/[\s,，]+/).filter(Boolean))];

export default function GatewayWorkspace({ active, initial }: { active: boolean; initial:string }) {
  const desktop = isCollabDesktop();
  const access = remoteAccess()?.services?.relay;
  const canRead = desktop || access?.control && access.edit;
  const [a,setA] = useState(initial), [snapshot,setSnapshot] = useState<Snapshot>();
  const [choices,setChoices] = useState<Profiles['profiles']>(), [profile,setProfile] = useState(''), [enroll,setEnroll] = useState(false);
  const [mode,setMode] = useState<'auto'|'direct'|'tunnel'>('auto');
  const [targets,setTargets] = useState(''), [port,setPort] = useState('51820');
  const [localB,setLocalB] = useState(''), [localC,setLocalC] = useState('');
  const [client,setClient] = useState(''), [enrollClient,setEnrollClient] = useState(false);
  const read = useOperation(), save = useOperation();
  const returnToExport = useActionFocus(save.busy);
  const confirm = useConfirmation();
  const [interval,setIntervalMs] = useState(1000);
  const [linkTerm,setLinkTerm] = useState(''), [linkLimit,setLinkLimit] = useState(50);
  const deployment = useLive(desktop && active,useCallback(async () => {
    const status = await collab<Deployment>('relay','gateway-status');
    setIntervalMs(['deploying','restoring','cancelling'].includes(status.phase) ? 1000 : 10_000);
    return status;
  },[]),interval);
  const current = deployment.value;
  const locked = !!current && !['idle','restored'].includes(current.phase);
  function validatedPort() {
    const trimmed = port.trim();
    if (!trimmed) return 51820;
    const value = Number(trimmed);
    if (!Number.isInteger(value) || value < 1 || value > 65535) throw Error('A 的 UDP 端口须为 1 至 65535 的整数。');
    return value;
  }
  async function start(clientProfile?:string) {
    if (!snapshot) return;
    const payload = mode === 'direct'
      ? { a:snapshot.a, profile:snapshot.profile, client:client.trim(), clientProfile, mode, networks:prefixes(targets) }
      : { a:snapshot.a, profile:snapshot.profile, client:client.trim(), clientProfile, mode, networks:prefixes(targets), localNetworks:prefixes(localB), port:validatedPort() };
    await collab('relay','gateway-start', payload);
    await deployment.refresh();
  }
  async function deploy() {
    if (snapshot?.local) {
      if (snapshot.links.some(link => link.address === client.trim())) throw Error('请填写要接入的另一台设备的 IPv4 地址。');
      const matches = (await lanRequest<LanHost[]>('list')).filter(h => h.mode === 'ssh' && h.fingerprint && h.address === client.trim());
      if (matches.length !== 1) { setEnrollClient(true); return; }
      await start(matches[0].id);
    } else await start();
  }
  async function inspect(chosen:string) {
    setChoices(undefined); save.clear();
    const result = await collab<Snapshot | Profiles>('relay','gateway',{ a:a.trim(), profile:chosen });
    if ('profiles' in result) {
      setChoices(result.profiles); setProfile('');
      if (!result.profiles.length) setEnroll(true);
      return;
    }
    const unchanged = snapshot && snapshot.a === result.a && snapshot.profile === result.profile;
    const manual = unchanged && targets !== snapshot.networks.join('\n');
    if (!manual || await confirm({title:'替换手动填写的目标网段？',detail:<span className="relay-impact"><strong>手动填写 · {prefixes(targets).length} 个</strong><code>{prefixes(targets).join('、')}</code><strong>本次识别 · {result.networks.length} 个</strong><code>{result.networks.join('、')}</code></span>,confirm:'采用新网段',cancel:'保留手动设置'}))
      setTargets(result.networks.join('\n'));
    setSnapshot(result);
    setLinkTerm(''); setLinkLimit(50);
  }
  const networks = useMemo(() => prefixes(targets), [targets]);
  const links = useMemo(() => {
    const term = linkTerm.trim().toLowerCase();
    return snapshot?.links.filter(l => !term || [l.address,l.network,l.device].join(' ').toLowerCase().includes(term)) ?? [];
  }, [snapshot, linkTerm]);
  return <div className="relay-workspace gateway-workspace">
    <RelayMap kind="gateway" local={snapshot?.local?'A':'B'}
     b={{name:snapshot?.local?'访问设备':'这台电脑',address:current?.client||client||(snapshot?.local?'':'本机')}}
     a={{name:'接入网关',address:locked?current?.a:a}}
     c={{name:'目的网段',address:(locked?current?.networks:networks)?.slice(0,2).join('、')||'读取接口后选择'}}/>
    <div className="gateway-stack">
    {canRead ? <form className="gateway-address" onSubmit={event => { event.preventDefault(); void read.run(() => inspect(profile)); }}>
      <label>A 的 IPv4 地址<input required spellCheck={false} placeholder="192.168.10.1" disabled={read.busy || save.busy || locked} value={a}
        onChange={e => { setA(e.target.value); setSnapshot(undefined); setChoices(undefined); setProfile(''); setLocalB(''); setLocalC(''); setClient(''); read.clear(); save.clear(); }}/></label>
      {choices && choices.length > 0 && <label>A 的 SSH 档案<select required value={profile} onChange={e => setProfile(e.target.value)}>
        <option value="">选择已确认的账号</option>{choices.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>}
      <button className="primary-button" disabled={read.busy || save.busy || locked}>{read.busy ? '正在读取…' : snapshot ? '重新读取网段' : '读取 A 的网段'}</button>
    </form> : <p className="relay-note">在 DevKit 桌面填写 A 的地址，或使用具有编辑和检测权限的共享账号查看网段。</p>}
    {read.busy && <Skeleton kind="projects" label="正在读取 A 的接口和路由表"/>}
    {read.message && <p role="alert">{read.message}</p>}
    {desktop&&current?.id&&<div className="relay-deployment" aria-label="部署状态">
      <strong>{current.client||'访问设备'} · {({active:'已接入',deploying:'正在接入',cancelling:'正在取消',restoring:'恢复中',cleanup:'待清理',restored:'已恢复'} as Record<string,string>)[current.phase]||current.phase}</strong>
      <p role="status"><strong>A · {current.a}</strong>　{current.message}{['restoring','cleanup'].includes(current.phase) && current.remaining !== undefined && ' · 待恢复 ' + current.remaining + ' 项'}</p>
      <p>{[current.client && '访问设备 ' + current.client, current.mode === 'direct' ? '直连网关' : current.mode === 'tunnel' ? '三层隧道' : '自动选择', current.networks?.join('、')].filter(Boolean).join(' · ')}</p>
      {locked && <button type="button" disabled={save.busy || ['cancelling','restoring'].includes(current.phase)} onClick={() => void save.run(async () => {
        if (!await confirm({ title: '取消当前部署？', detail: <span className="relay-impact"><strong>{current.client} → {current.a}</strong><span>撤回本次添加的路由和隧道。经 A 建立的连接会中断。</span></span>, confirm: '取消部署', cancel: '继续使用' })) return;
        await collab('relay','gateway-cancel',{ id:current.id }); await deployment.refresh();
      })}>{current.phase === 'cancelling' ? '正在取消…' : current.phase === 'restoring' ? '正在恢复…' : current.phase === 'cleanup' ? '重试取消部署' : '取消部署'}</button>}
    </div>}
    {!snapshot && save.message && <p role="alert">{save.message}</p>}
    {deployment.error && <p role="alert">{deployment.error}</p>}
    {snapshot&&<div className="devkit-bento relay-panels">
    <section><h3>目的网段 · {networks.length}</h3>
            <details><summary>A 的直连地址（{snapshot.links.length}）</summary>
        <label>筛选网卡或地址（{links.length}）<input value={linkTerm} onChange={e => {setLinkTerm(e.target.value);setLinkLimit(50);}} /></label>
        <ul className="gateway-links" tabIndex={0}>{links.slice(0,linkLimit).map(l => <li key={l.address + '/' + l.network}><code>{l.network}</code> 经 <code>{l.address}</code> {l.device}</li>)}</ul>
        {links.length > linkLimit && <button type="button" onClick={() => setLinkLimit(n => n+50)}>再看 50 项</button>}</details>
<label>IPv4 前缀，每行一个<textarea spellCheck={false} value={targets} readOnly={!desktop||locked||save.busy} rows={Math.min(8,Math.max(2,networks.length))}
       onChange={e=>{setTargets(e.target.value);save.clear()}}/></label>
      <small>来自 A 的直连网段和显式路由。可手动补入默认路由可达的内网。</small>
    </section>
    <section><h3>接入方式</h3>
      {desktop && snapshot.local && <label>访问设备的 IPv4 地址<input aria-label="访问设备的 IPv4 地址" placeholder="要经 A 访问局域网的电脑"
        disabled={locked || save.busy} value={client} onChange={e => { setClient(e.target.value); save.clear(); }}/></label>}
      {desktop && <button className="primary-button" disabled={save.busy || !current || locked || !networks.length || (snapshot.local && !client.trim())}
        onClick={() => void save.run(deploy)}>一键接入</button>}
      <SegmentedControl label="接入方式" value={mode} options={[{value:'auto',label:'自动选择'},{value:'direct',label:'直连网关'},{value:'tunnel',label:'三层隧道'}]}
        onChange={value => { setMode(value); save.clear(); }} disabled={save.busy || locked}/>
      <p>{mode === 'tunnel' ? 'DevKit 会准备 WireGuard、配置两端并验证握手。' : mode === 'direct' ?
        'DevKit 在 A 开启转发并为访问设备添加路由。目标侧需要有回程路由。' : 'DevKit 根据访问设备到 A 的路由选择直连或 WireGuard 隧道。'}</p>
      {desktop && <p className="relay-note">远程 Linux 和 macOS 需要 SSH 管理员账号或可非交互执行系统配置命令的权限。</p>}
      {desktop && mode !== 'auto' && <button disabled={save.busy || !networks.length || locked} onClick={(event) => {
        returnToExport(event.currentTarget);
        void save.run(() =>
          collab<string>('relay','exportgateway',{ ...snapshot, mode, networks, discovered:snapshot.networks, ...(mode === 'tunnel' ? { port:validatedPort(), local:{ B:prefixes(localB), C:prefixes(localC) } } : {}) })
        );
      }}>{mode === 'direct' ? '导出网关路由' : '导出 A、B、C 隧道配置'}</button>}
      {!desktop && <p className="relay-note">在 DevKit 桌面端可一键接入和取消部署。</p>}
      {save.message && <p role="status">{save.message}</p>}
      {mode !== 'direct' && <>
        {mode === 'tunnel' && <small>每次导出会生成一套新密钥。整包由管理员保管，每台设备只领取自己的目录。</small>}
        <details><summary>{mode === 'auto' ? '隧道选项（需要三层隧道时生效）' : 'UDP 端口与客户端本地网段'}</summary>
          <label>A 的 UDP 端口<input disabled={locked || save.busy} type="number" min={1} max={65535} placeholder="默认 51820" value={port} onChange={e => { setPort(e.target.value); save.clear(); }}/></label>
          <p>如果客户端也直连目的网段，在下方填写要沿用本地连接的前缀。多个前缀用空格分隔。</p>
          {(mode === 'tunnel' ? ([['B',localB,setLocalB],['C',localC,setLocalC]] as const) : ([['B',localB,setLocalB]] as const)).map(([role,value,set]) => <label key={role}>{mode === 'auto' ? '访问端本地优先的网段' : role + ' 本地优先的网段'}<input value={value} disabled={locked || save.busy} placeholder="可选，例如 192.168.10.0/24" onChange={e => { set(e.target.value); save.clear(); }}/></label>)}
        </details>
      </>}
    </section></div>}
    </div>
    {enrollClient && desktop && <RoutingProfileDialog device="访问端" address={client.trim()} close={() => setEnrollClient(false)} ready={async host => {
      setEnrollClient(false); await save.run(() => start(host.id));
    }}/>}
    {enroll && desktop && <RoutingProfileDialog device="A" address={a.trim()} close={() => setEnroll(false)} ready={async host => {
      setEnroll(false); setProfile(host.id); await read.run(() => inspect(host.id));
    }}/>}
  </div>;
}
