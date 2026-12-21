import '../../../tool-ui/Operations.css';
import './surface.css';
import { useWorkspaceDraft, type DraftSession } from '../../../sdk/workspace-draft';
import { useBeforeUnload, useConfirmation } from 'devkit:v1/Confirmation';
import { useDirectoryDetail } from 'devkit:v1/useDirectoryDetail';
import { useCallback, useEffect, useState,useRef } from 'react';
import { CheckCircle2, Container, FolderOpen, Play, Plus, RefreshCw, RotateCw, Save, ScrollText, Square, Trash2 } from 'lucide-react';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { MotionButton } from 'devkit:v1/Motion';
import { OpsEditor, EditorInput, EditorAction } from 'devkit:v1/OpsEditor';
import Skeleton from 'devkit:v1/Skeleton';
import { isOpsDesktop, opsRequest } from 'devkit:v1/operations';
import { useInputSeed, type InputSeed } from 'devkit:v1/useInputSeed';

type RuntimeInfo = { available: boolean; binary: string; version: string; compose: boolean; hint?: string };
type ComposeProject = { id: string; name: string; directory: string; file: string; project: string; updatedAt: string };
type ContainerRow = { id: string; name: string; image: string; state: string; status: string; ports: string; created: string };

type ComposeDraft = {
  editing: { id?: string; name: string; directory: string; file: string; project: string } | null;
  file: { id: string; path: string; content: string; original: string } | null;
  incoming: string;
};

export default function ContainersWorkspace({ active, seed, canEdit = true, canControl = true, draftSession }: { draftSession?: DraftSession; active: boolean; seed?: InputSeed; canEdit?: boolean; canControl?: boolean }) {
  const [tab, setTab] = useState<'compose' | 'containers'>('compose');
  const [runtime, setRuntime] = useState<RuntimeInfo | null>(null);
  const [runtimeError, setRuntimeError] = useState('');
  const [projects, setProjects] = useState<ComposeProject[]>([]);
  const [containers, setContainers] = useState<ContainerRow[]>([]);
  const directory = useDirectoryDetail('项目列表');
  const [restored] = useState(() => canEdit ? draftSession?.read<ComposeDraft>('compose-v1') : undefined);
  const [file, setFile] = useState<ComposeDraft['file']>(restored?.file ?? null);
  const [selection, setSelectedId] = useState(file?.id || '');
  const selectedId = file?.id || selection;
  const [composePath, setComposePath] = useState('');
  const [diskText, setDiskText] = useState('');
  const composeText = file?.content ?? diskText;
  const original = file?.original ?? diskText;
  function setComposeText(content: string) {
    setFile(content === diskText ? null : { id: selectedId, path: composePath, original, content });
  }
  const [backupPath, setBackupPath] = useState('');
  const [logTail, setLogTail] = useState(150);
  const [logId, setLogId] = useState('');
  const dirty = !!file;
  useBeforeUnload(dirty);
  const [incomingCompose, setIncomingCompose] = useState(restored?.incoming ?? '');
  const [readAttempt, setReadAttempt] = useState(0);
  const [readError, setReadError] = useState('');
  const [output, setOutput] = useState('');
  const [limit,setLimit] = useState(100);
  const [command,setCommand] = useState('');
  const [logText, setLogText] = useState('');
  const logRevision=useRef(0);
  const logOpener=useRef<HTMLButtonElement|null>(null),logBack=useRef<HTMLButtonElement|null>(null);
  const [logTarget, setLogTarget] = useState('');
  useEffect(()=>{if(tab==='containers'){if(logTarget)logBack.current?.focus();else logOpener.current?.focus()}},[tab,logTarget]);
  const [loading, setLoading] = useState(true);
  const confirm = useConfirmation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<ComposeDraft['editing']>(restored?.editing ?? null);
  useWorkspaceDraft<ComposeDraft>(draftSession, 'compose-v1', canEdit && (file || editing || incomingCompose) ? {
    resource: selectedId || 'new', data: { file, editing, incoming: incomingCompose },
    save: !editing && !incomingCompose && file && composePath && file.path === composePath && !busy
      ? async () => !!await saveCompose() : undefined,
  } : null);

  const load = useCallback(async (refresh = false) => {
    setLoading(true);
    try {
      const data = await opsRequest<{ runtime: RuntimeInfo; runtimeError: string; projects: ComposeProject[]; containers: ContainerRow[] }>('containers', 'get', { refresh });
      setRuntime(data.runtime);
      setRuntimeError(data.runtimeError || '');
      setProjects(data.projects);
      setContainers(data.containers);
      setSelectedId((prev) => (prev && data.projects.some((p) => p.id === prev) ? prev : data.projects[0]?.id || ''));
      setError('');
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { if (active) void load(); }, [active, load]);
  useInputSeed(active && canEdit, seed, text => { setTab('compose'); setIncomingCompose(text); });

  useEffect(() => {
    if (!active || tab !== 'compose') return;
    setReadError(''); setBackupPath(''); setDiskText(''); setOutput(''); setComposePath('');
    if (!selectedId) return;
    let current = true;
    void opsRequest<{ path: string; content: string; backupPath: string }>('containers', 'read-compose', { id: selectedId })
      .then(res => { if (current) { setComposePath(res.path); setDiskText(res.content); setBackupPath(res.backupPath); } })
      .catch(e => { if (current) setReadError((e as Error).message); });
    return () => { current = false; };
  }, [selectedId, readAttempt, active, tab]);

  async function saveCompose(restore = false) {
    if (!selectedId || !composePath) return;
    if (file && file.path !== composePath) {
      setError('编排文件路径已变化，已保留原文件草稿。请复制内容后重新选择项目。');
      return false;
    }
    if (restore && !await confirm({ title: '恢复编排备份？', detail: `备份将覆盖 ${composePath} 的内容${dirty ? '及当前编辑区的草稿' : ''}。`, confirm: '恢复备份', cancel: '取消' })) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await opsRequest<{ path: string; backupPath: string; content: string }>(
        'containers', restore ? 'restore-compose' : 'save-compose', { id: selectedId, content: composeText, original });
      setDiskText(res.content); setFile(null); setBackupPath(res.backupPath);
      setNotice(restore ? `已恢复 ${res.path}` : `已保存 ${res.path}${res.backupPath ? '，可使用原文件备份恢复。' : ''}`);
      return true;
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function runCompose(op: string) {
    if (!selectedId) return;
    const action = { up: '启动或重建整栈', down: '停止并移除栈的容器与网络', restart: '重启整栈' }[op];
    if (action && !await confirm({ title: `${action}？`, detail: `目标项目为「${currentProject?.name}」。${dirty ? '本次操作使用磁盘上已保存的编排文件。' : ''}`, confirm: action, cancel: '取消' })) return;
    setBusy(true); setError(''); setNotice('');
    try {
      setCommand(op === 'pull' ? '正在拉取镜像，请等待容器引擎返回结果。' : '正在执行编排操作，请等待容器引擎返回结果。');
      const res = await opsRequest<{ output: string }>('containers', 'compose-action', { id: selectedId, op });
      setOutput(res.output);
      setNotice(`Compose ${op} 执行完成。`);
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setCommand(''); setBusy(false); }
  }

  async function runContainer(containerId: string, name: string, op: string) {
    const action = op === 'start' ? '启动' : op === 'stop' ? '停止' : '重启';
    if (!await confirm({ title: `${action}容器「${name}」？`, detail: '操作会直接影响该容器的运行状态。', confirm: action, cancel: '取消' })) return;
    setBusy(true); setError('');
    try {
      await opsRequest('containers', 'container-action', { containerId, op });
      setNotice(`容器「${name}」已执行${action}。`);
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function viewLogs(containerId: string, name: string) {
    const attempt=++logRevision.current;
    setBusy(true); setError(''); setLogTarget(name); setLogId(containerId); setLogText('');
    try {
      const res = await opsRequest<{ text: string }>('containers', 'logs', { containerId, tail: logTail });
      if(attempt===logRevision.current)setLogText(res.text || '(无日志输出)');
    } catch (e) { if(attempt===logRevision.current)setError((e as Error).message); }
    finally { if(attempt===logRevision.current)setBusy(false); }
  }

  async function removeProject(project: ComposeProject) {
    if (!await confirm({ title: `移除 Compose 登记「${project.name}」？`, detail: '仅从 DevKit 移除项目登记，不会删除磁盘上的编排文件或正在运行的容器。', confirm: '移除登记', cancel: '取消' })) return;
    setBusy(true); setError('');
    try {
      const result = await opsRequest<{ projects: ComposeProject[] }>('containers', 'remove-project', { id: project.id });
      setProjects(result.projects); setSelectedId(result.projects[0]?.id ?? '');
    } catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }

  async function saveProject() {
    if (!editing) return;
    const res = await opsRequest<{ projects: ComposeProject[] }>('containers', 'save-project', editing);
    setProjects(res.projects);
    setEditing(null);
    if (editing.id === selectedId) setReadAttempt(attempt => attempt + 1);
    if (!selectedId && res.projects[0]) setSelectedId(res.projects[0].id);
    setNotice('Compose 项目已登记。');
  }

  const currentProject = projects.find((p) => p.id === selectedId);
  const [listQuery, setListQuery] = useState('');
  const filtered = projects.filter(p => (`${p.name} ${p.file} ${p.project}`).toLowerCase().includes(listQuery.trim().toLowerCase()));

  return (
    <section data-plugin-panel="" className="ops-workspace compose-surface">
      <header className="ops-header workspace-banner">
        <div className="ops-title-group">
          <span className="tool-icon"><Container size={20} /></span>
          <div>
            <h1>容器与 Compose 管理</h1>
            <details className="ops-intro"><summary>容器运行环境说明</summary><p>集中维护 Docker / Podman Compose 编排文件、检查语法、查看容器状态与限量日志</p></details>
          </div>
        </div>
        <div className="ops-header-actions">
          <button className="secondary-button" onClick={() => void load(true)} disabled={busy}><RefreshCw size={14} />刷新</button>
          {canEdit && <MotionButton className="run-button" onClick={() => setEditing({ name: '', directory: '', file: 'docker-compose.yml', project: '' })}><Plus size={14} />登记 Compose</MotionButton>}
        </div>
      </header>

      {runtime && (
        <div className="ops-banner-note" data-tone={runtime.available && !runtimeError ? undefined : 'warn'}>
          <span>
            {runtime.available
              ? `容器引擎：${runtime.binary} ${runtime.version} · Compose 插件：${runtime.compose ? '可用' : '未检测到'}${runtimeError ? ` · ${runtimeError}` : ''}`
              : runtime.hint}
          </span>
          <span className="ops-badge" data-tone={runtime.available ? 'ok' : 'warn'}>{containers.length} 个容器 · {projects.length} 个编排</span>
        </div>
      )}
      {command && <p role="status">{command}</p>}
      {error && <div className="ops-banner-note" data-tone="error" role="alert">{error}</div>}
      {notice && <div className="ops-banner-note" role="status">{notice}</div>}

      <SegmentedControl label="容器视图" value={tab}
        options={[{ value: 'compose', label: `Compose 编排 (${projects.length})` }, { value: 'containers', label: `本机容器 (${containers.length})` }]}
        onChange={(v) => setTab(v as 'compose' | 'containers')} />

      {loading ? <Skeleton kind="list" label="读取容器与编排状态" /> : tab === 'compose' ? (
        <div className="ops-split" {...directory.split}>
          <aside className="ops-card">
          <label className="ops-field">筛选编排项目<input value={listQuery} onChange={event => setListQuery(event.target.value)} /></label>
            {filtered.length ? (
              <div className="ops-list">
                {filtered.map((p) => (
                  <button key={p.id} className="ops-list-item" disabled={busy} aria-current={p.id === selectedId} onClick={async (e) => {
                    const button = e.currentTarget;
                    if (p.id !== selectedId && dirty && !await confirm({ title: '放弃编排草稿？', detail: `「${projects.find(item => item.id === selectedId)?.name}」有未保存的内容。`, confirm: '放弃并切换', cancel: '返回编辑' })) return;
                    if (p.id !== selectedId) setFile(null);
                    directory.open(button); setSelectedId(p.id);
                  }}>
                    <div className="ops-list-item-head"><strong>{p.name}</strong><span className="ops-badge">{p.file}</span></div>
                    <small title={p.directory}>{p.directory}</small>
                  </button>
                ))}
              </div>
            ) : <div className="ops-empty">{listQuery.trim() ? "没有匹配项。" : "尚未登记 Compose 项目目录。"}</div>}
          </aside>
          <div className="ops-card">
            {directory.back}
            {incomingCompose && <section>
              <label className="ops-field">从总览带入的 Compose YAML<textarea readOnly value={incomingCompose} rows={6} /></label>
              <button className="secondary-button" disabled={!composePath} onClick={() => {
                setComposeText(incomingCompose); setIncomingCompose('');
              }}>载入当前项目的编辑区</button>
              <button className="text-button" onClick={() => setIncomingCompose('')}>关闭带入内容</button>
            </section>}
            {file && (!currentProject || composePath && file.path !== composePath) && <label className="ops-field">
              原编排文件已不可用，请先复制保留的草稿。
              <textarea readOnly value={file.content} />
            </label>}
            {!currentProject ? <div className="ops-empty">{canEdit ? '登记项目后，可在这里查看、编辑和备份编排文件。' : '主机登记项目后，可在这里查看编排文件。'}</div> : (
              <>
                <div className="ops-toolbar">
                  <details className="compose-location"><summary>{currentProject.name}</summary><small>{composePath}</small></details>
                  <div className="ops-row-actions">
                    {canEdit && <MotionButton className="secondary-button" busy={busy} disabled={!composePath} onClick={() => void saveCompose()}><Save size={14} />备份并保存文件</MotionButton>}
                    {canEdit && backupPath && <button className="secondary-button" disabled={busy} title={isOpsDesktop() ? backupPath : undefined} onClick={() => void saveCompose(true)}>恢复上次备份</button>}
                    {canControl && runtime?.compose && (
                      <>
                        <button className="secondary-button" disabled={busy || dirty} onClick={() => void runCompose('config')}><CheckCircle2 size={14} />校验语法</button>
                        <details className="compose-stack"><summary>整栈操作</summary><strong>{currentProject.name}</strong><div className="ops-row-actions">
                        <button className="run-button" disabled={busy} onClick={() => void runCompose('up')}><Play size={14} />启动 / 重建整栈</button>
                        <button className="secondary-button" disabled={busy} onClick={() => void runCompose('restart')}><RotateCw size={14} />重启整栈</button>
                        <button className="secondary-button" disabled={busy} onClick={() => void runCompose('down')}><Square size={14} />停止并移除栈</button>
                        <button className="secondary-button" disabled={busy} onClick={() => void runCompose('pull')}>拉取镜像</button></div></details>
                      </>
                    )}
                    {canEdit && <button className="text-button" disabled={busy || dirty} onClick={() => setEditing(currentProject)}>编辑登记</button>}
                    {canEdit && <button className="text-button" disabled={busy || dirty} onClick={() => void removeProject(currentProject)}><Trash2 size={14} />移除登记</button>}
                  </div>
                </div>
                {readError && <div className="ops-banner-note" role="alert" data-tone="error">
                  {readError}<button className="secondary-button" onClick={() => setReadAttempt(attempt => attempt + 1)}>重新读取编排文件</button>
                </div>}
                {output&&<details key={output} open className="compose-report"><summary>最近执行结果</summary><pre className="ops-pre">{output}</pre></details>}
                <label className="ops-field">
                  Compose YAML 内容
                  <textarea style={{ minHeight: 280 }} readOnly={!canEdit || !composePath || busy} value={composeText} onChange={(e) => setComposeText(e.target.value)} />
                </label>

              </>
            )}
          </div>
        </div>
      ) : (
        <div className="ops-card">
          {containers.length ? (
            <div className="ops-table-wrap" hidden={!!logTarget}>
              <table className="ops-table">
                <thead><tr><th>容器名</th><th>镜像</th><th>状态</th><th>端口</th><th>操作</th></tr></thead>
                <tbody>
                  {containers.slice(0,limit).map((c) => (
                    <tr key={c.id}>
                      <td><strong>{c.name}</strong><div><small style={{ color: 'var(--muted)' }}>{c.id.slice(0, 12)}</small></div></td>
                      <td data-label="镜像"><code>{c.image}</code></td>
                      <td><span className="ops-badge" data-tone={c.state === 'running' ? 'ok' : 'warn'}>{c.status || c.state}</span></td>
                      <td data-label="端口"><code>{c.ports || '-'}</code></td>
                      <td>
                        <div className="ops-row-actions">
                          <button className="text-button" onClick={e=>{logOpener.current=e.currentTarget;void viewLogs(c.id,c.name)}}><ScrollText size={13} />日志</button>
                          {canControl && c.state !== 'running' && <button className="text-button" onClick={() => void runContainer(c.id, c.name, 'start')}>启动</button>}
                          {canControl && c.state === 'running' && <button className="text-button" onClick={() => void runContainer(c.id, c.name, 'stop')}>停止</button>}
                          {canControl && <button className="text-button" onClick={() => void runContainer(c.id, c.name, 'restart')}>重启</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
                {containers.length > limit && <button className="secondary-button" onClick={() => setLimit(n => n + 100)}>再显示 100 个容器（共 {containers.length} 个）</button>}
            </div>
          ) : <div className="ops-empty">当前没有可显示的容器实例。</div>}
          {logTarget && (
            <div className="ops-card" style={{ background: 'var(--soft)' }}>
              <div className="ops-toolbar">
                <strong>{logTarget}的日志</strong>
                <div className="ops-row-actions">
                  <label>行数 <select value={logTail} onChange={event => setLogTail(Number(event.target.value))}>
                    {[50, 150, 300, 500].map(count => <option key={count} value={count}>{count} 行</option>)}
                  </select></label>
                  <button className="secondary-button" disabled={busy} onClick={() => void viewLogs(logId, logTarget)}>读取日志</button>
                  <button className="text-button" ref={logBack} onClick={()=>{if(!logText&&busy){logRevision.current++;setBusy(false)}setLogTarget('')}}>返回容器列表</button>
                </div>
              </div>
              <pre className="ops-pre compose-log" tabIndex={0}>{busy?'正在读取日志…':logText||'暂无日志。'}</pre>
            </div>
          )}
        </div>
      )}

      {editing && (
        <OpsEditor title="登记 Compose 编排项目" draft={editing} save={saveProject} saveLabel="保存登记" fieldForError={message => message.includes("绝对目录") ? "directory" : undefined} close={() => setEditing(null)}>
          <div className="ops-form-grid">
            <EditorInput label="项目名称" full name="name" required data-required="请填写项目名称。" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="例如：核心中间件栈" />
            <EditorInput label="Compose 绝对目录" full name="directory" required data-required="请填写 Compose 绝对目录路径。" style={{ flex: 1 }} value={editing.directory} onChange={(e) => setEditing({ ...editing, directory: e.target.value })} placeholder="/srv/docker/app"
                action={isOpsDesktop() && <EditorAction className="secondary-button" run={() => opsRequest<string>('containers', 'pick-directory').then((p) => { if (p) setEditing((old) => old && { ...old, directory: p }); })}><FolderOpen size={14} />选择目录</EditorAction>} />
            <label className="ops-field">文件名<input value={editing.file} onChange={(e) => setEditing({ ...editing, file: e.target.value })} /></label>
            <label className="ops-field">关联项目<input value={editing.project} onChange={(e) => setEditing({ ...editing, project: e.target.value })} /></label>
          </div>
        </OpsEditor>
      )}
    </section>
  );
}
