import { RemotePathButton } from '../../../tool-ui/RemotePathButton';
import '../../../tool-ui/Operations.css';
import './surface.css';
import { useWorkspaceDraft, type DraftSession } from '../../../sdk/workspace-draft';
import { useBeforeUnload, useConfirmation } from 'devkit:v1/Confirmation';
import { useDirectoryDetail } from 'devkit:v1/useDirectoryDetail';
import { useMemo, useCallback, useEffect, useState, useRef } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Box,
  ChevronDown,
  FileCode,
  Search,
  Download,
  Pencil,
  FolderOpen,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  Save,
  ScrollText,
  Square,
  Trash2,
} from 'lucide-react';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { MotionButton } from 'devkit:v1/Motion';
import { OpsEditor, EditorInput, EditorAction } from 'devkit:v1/OpsEditor';
import Skeleton from 'devkit:v1/Skeleton';
import { isOpsDesktop, opsRequest } from 'devkit:v1/operations';
import { useInputSeed, type InputSeed } from 'devkit:v1/useInputSeed';

import { Modal } from 'devkit:v1/forms';
import { focusEditorField } from '../../../tool-ui/fieldFocus';
import WorkspaceMenu from '../../../tool-ui/WorkspaceMenu';
import {
  ProjectCard,
  ContainerItems,
  groupContainers,
  matchesStatus,
  type ComposeProject,
  type ContainerRow,
} from './ComposeCards';

type RuntimeInfo = { available: boolean; binary: string; version: string; compose: boolean; hint?: string };
type ComposeDraft = {
  editing: { id?: string; name: string; directory: string; file: string; project: string } | null;
  file: { id: string; path: string; content: string; original: string } | null;
  incoming: string;
};

export default function ContainersWorkspace({
  active,
  seed,
  canEdit = true,
  canControl = true,
  draftSession,
}: {
  draftSession?: DraftSession;
  active: boolean;
  seed?: InputSeed;
  canEdit?: boolean;
  canControl?: boolean;
}) {
  const [tab, setTab] = useState<'compose' | 'containers'>('compose');
  const [runtime, setRuntime] = useState<RuntimeInfo | null>(null);
  const [runtimeError, setRuntimeError] = useState('');
  const [projects, setProjects] = useState<ComposeProject[]>([]);
  const [containers, setContainers] = useState<ContainerRow[]>([]);
  const directory = useDirectoryDetail('项目列表');
  const [restored] = useState(() => (canEdit ? draftSession?.read<ComposeDraft>('compose-v1') : undefined));
  const [file, setFile] = useState<ComposeDraft['file']>(restored?.file ?? null);
  const [selection, setSelectedId] = useState(file?.id || '');
  const selectedId = file?.id || selection;
  const [composePath, setComposePath] = useState('');
  const [diskText, setDiskText] = useState('');
  const composeText = file?.content ?? diskText;
  const original = file?.original ?? diskText;
  function setComposeText(content: string) {
    verify(false);
    setOutput('');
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
  const [limit, setLimit] = useState(100);
  const [command, setCommand] = useState('');
  const [logText, setLogText] = useState('');
  const logRevision = useRef(0);
  const [logTarget, setLogTarget] = useState('');
  const [readingLogs, setReadingLogs] = useState(false);
  const [logError, setLogError] = useState('');
  const yaml = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLElement>(null);
  const toFocus = useRef('');
  const [verified, verify] = useState(false);
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(0);
  const [listQuery, setListQuery] = useState('');
  const [expanded, expand] = useState(false);
  const [logLines, setLogLines] = useState(150);
  const batch = 8;
  const [loading, setLoading] = useState(true);
  const confirm = useConfirmation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<ComposeDraft['editing']>(restored?.editing ?? null);
  useWorkspaceDraft<ComposeDraft>(
    draftSession,
    'compose-v1',
    canEdit && (file || editing || incomingCompose)
      ? {
          resource: selectedId || 'new',
          data: { file, editing, incoming: incomingCompose },
          save:
            !editing && !incomingCompose && file && composePath && file.path === composePath && !busy
              ? async () => !!(await saveCompose())
              : undefined,
        }
      : null,
  );

  const loadRevision = useRef(0);
  const load = useCallback(async (refresh = false) => {
    const revision = ++loadRevision.current;
    setLoading(true);
    try {
      const data = await opsRequest<{
        runtime: RuntimeInfo;
        runtimeError: string;
        projects: ComposeProject[];
        containers: ContainerRow[];
      }>('containers', 'get', { refresh, withProjects: true });
      if (revision !== loadRevision.current) return;
      setRuntime(data.runtime);
      setRuntimeError(data.runtimeError || '');
      setProjects(data.projects);
      setContainers(data.containers);
      setSelectedId((prev) => (prev && data.projects.some((p) => p.id === prev) ? prev : data.projects[0]?.id || ''));
      setError('');
    } catch (e) {
      if (revision === loadRevision.current) setError((e as Error).message);
    } finally {
      if (revision === loadRevision.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);
  useInputSeed(active && canEdit, seed, (text) => {
    setTab('compose');
    setIncomingCompose(text);
  });

  useEffect(() => {
    if (!active || tab !== 'compose') return;
    expand(false);
    verify(false);
    setReadError('');
    setBackupPath('');
    setDiskText('');
    setOutput('');
    setComposePath('');
    if (!selectedId) return;
    let current = true;
    void opsRequest<{ path: string; content: string; backupPath: string }>('containers', 'read-compose', { id: selectedId })
      .then((res) => {
        if (current) {
          setComposePath(res.path);
          setDiskText(res.content);
          setBackupPath(res.backupPath);
        }
      })
      .catch((e) => {
        if (current) setReadError((e as Error).message);
      });
    return () => {
      current = false;
    };
  }, [selectedId, readAttempt, active, tab]);

  async function saveCompose(restore = false) {
    if (!selectedId || !composePath) return;
    if (file && file.path !== composePath) {
      setError('编排文件路径已变化，已保留原文件草稿。请复制内容后重新选择项目。');
      return false;
    }
    if (
      restore &&
      !(await confirm({
        title: '恢复编排备份？',
        context: currentProject?.name,
        detail: (
          <>
            <code>{composePath}</code>
            <p>备份将覆盖此文件。{dirty && <strong>当前编辑区的草稿也将被覆盖。</strong>}</p>
          </>
        ),
        confirm: '恢复备份',
        cancel: '取消',
      }))
    )
      return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await opsRequest<{ path: string; backupPath: string; content: string }>(
        'containers',
        restore ? 'restore-compose' : 'save-compose',
        { id: selectedId, content: composeText, original },
      );
      verify(false);
      setOutput('');
      setDiskText(res.content);
      setFile(null);
      setBackupPath(res.backupPath);
      setNotice(restore ? `已恢复 ${res.path}` : `已保存 ${res.path}${res.backupPath ? '，可使用原文件备份恢复。' : ''}`);
      return true;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runCompose(op: string) {
    if (!selectedId || busy || !canControl) return;
    const action = { up: '启动或重建整栈', down: '停止并移除栈的容器与网络', restart: '重启整栈' }[op];
    if (
      action &&
      !(await confirm({
        title: `${action}？`,
        context: currentProject?.name,
        detail: (
          <>
            <code>{composePath}</code>
            <p>作用于此项目的整栈。{dirty && <strong>操作使用已保存的磁盘版本，保留未保存的草稿。</strong>}</p>
          </>
        ),
        confirm: op === 'down' ? '停止并移除' : action,
        cancel: '取消',
      }))
    )
      return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setOutput('');
      if (op === 'config') verify(false);
      setCommand(op === 'pull' ? '正在拉取镜像，请等待容器引擎返回结果。' : '正在执行编排操作，请等待容器引擎返回结果。');
      const res = await opsRequest<{ output: string }>('containers', 'compose-action', { id: selectedId, op });
      if (op === 'config') verify(true);
      else setOutput(res.output);
      if (op !== 'config') setNotice(`${currentProject?.name} · ${action || '拉取镜像'}已完成。`);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCommand('');
      setBusy(false);
    }
  }

  async function runContainer(row: ContainerRow, op: string) {
    if (busy || !canControl) return;
    const { id: containerId, name } = row;
    const action = op === 'start' ? '启动' : op === 'stop' ? '停止' : '重启';
    if (
      !(await confirm({
        title: `${action}容器？`,
        context: tab === 'compose' ? currentProject?.name : '本机容器',
        detail: (
          <>
            <strong>{name}</strong>
            <p>仅{action}该容器，保留容器记录。</p>
          </>
        ),
        confirm: action,
        cancel: '取消',
      }))
    )
      return;
    setBusy(true);
    setError('');
    try {
      await opsRequest('containers', 'container-action', { containerId, op });
      setNotice(`容器「${name}」已执行${action}。`);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function viewLogs(containerId: string, name: string) {
    const attempt = ++logRevision.current;
    setReadingLogs(true);
    setLogLines(logTail);
    setLogError('');
    setLogTarget(name);
    setLogId(containerId);
    setLogText('');
    try {
      const res = await opsRequest<{ text: string }>('containers', 'logs', { containerId, tail: logTail });
      if (attempt === logRevision.current) setLogText(res.text || '(无日志输出)');
    } catch (e) {
      if (attempt === logRevision.current) setLogError((e as Error).message);
    } finally {
      if (attempt === logRevision.current) setReadingLogs(false);
    }
  }

  async function removeProject(project: ComposeProject) {
    if (
      !(await confirm({
        context: project.name,
        title: '移除 Compose 登记？',
        detail: '仅从 DevKit 移除项目登记，不会删除磁盘上的编排文件或正在运行的容器。',
        confirm: '移除登记',
        cancel: '取消',
      }))
    )
      return;
    setBusy(true);
    setError('');
    try {
      const result = await opsRequest<{ projects: ComposeProject[] }>('containers', 'remove-project', { id: project.id });
      const id = result.projects[Math.min(result.projects.length - 1, projects.indexOf(project))]?.id ?? '';
      setProjects(result.projects);
      reveal(result.projects, id);
      directory.reset();
      setNotice('已移除「' + project.name + '」的登记，保留磁盘文件和容器。');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveProject() {
    if (!editing) return;
    const res = await opsRequest<{ projects: ComposeProject[] }>('containers', 'save-project', editing);
    setProjects(res.projects);
    setEditing(null);
    if (editing.id === selectedId) setReadAttempt((attempt) => attempt + 1);
    reveal(res.projects, editing.id || res.projects[0]?.id || '');
    await load();
    setNotice('Compose 项目已登记。');
  }

  const currentProject = projects.find((p) => p.id === selectedId);
  const groups = useMemo(() => groupContainers(containers), [containers]);
  const query = listQuery.trim().toLowerCase();
  const filtered = projects.filter(
    (p) =>
      [p.name, p.file, p.project, p.directory].join(' ').toLowerCase().includes(query) &&
      matchesStatus(status, groups.get(p.id) ?? []),
  );
  const many = projects.length > 4;
  const pages = Math.max(1, Math.ceil(filtered.length / batch));
  const at = Math.min(page, pages - 1);
  const visible = filtered.slice(at * batch, (at + 1) * batch);
  function reveal(list: ComposeProject[], id: string) {
    toFocus.current = id || 'register';
    setListQuery('');
    setStatus('all');
    setPage(Math.max(0, Math.floor(list.findIndex((row) => row.id === id) / batch)));
    setSelectedId(id);
  }
  useEffect(() => {
    if (!toFocus.current || editing || busy || loading) return;
    const button = [...(root.current?.querySelectorAll<HTMLButtonElement>('[data-stack-id]') ?? [])].find(
      (node) => node.dataset.stackId === toFocus.current,
    );
    const target = button?.offsetWidth ? button : root.current?.querySelector<HTMLButtonElement>('.compose-edit');
    target?.focus();
    toFocus.current = '';
  }, [loading, busy, editing, projects]);
  async function choose(project: ComposeProject, button: HTMLButtonElement) {
    if (busy) return;
    if (project.id !== selectedId) {
      if (
        dirty &&
        !(await confirm({
          title: '放弃编排草稿？',
          detail: (
            <>
              <p>当前项目 · {currentProject?.name || file?.path}</p>
              <strong>未保存的编排内容将被放弃。</strong>
              <p>切换到 · {project.name}</p>
            </>
          ),
          confirm: '放弃并切换',
          cancel: '返回编辑',
        }))
      ) {
        requestAnimationFrame(() => yaml.current?.focus());
        return;
      }
      setFile(null);
      setNotice('');
      setError('');
      setSelectedId(project.id);
    }
    directory.open(button);
    requestAnimationFrame(() => {
      const back = root.current?.querySelector<HTMLButtonElement>('.ops-directory-back');
      if (back?.offsetWidth) back.focus();
    });
  }
  const currentRows = groups.get(selectedId) ?? [];
  const localLogs = (row: ContainerRow) => void viewLogs(row.id, row.name);
  const engineOk = runtime?.available && runtime.compose && !runtimeError;
  const engineName = runtime?.binary === 'docker' ? 'Docker' : runtime?.binary === 'podman' ? 'Podman' : runtime?.binary;
  const filename = composePath.split(/[\\/]/).pop() || currentProject?.file;
  const lineCount = composeText.match(/\n/g)?.length ?? 0;
  return (
    <section ref={root} data-plugin-panel="" data-fluid="" className="ops-workspace compose-surface">
      <h1 className="sr-only">容器与 Compose 管理</h1>
      <header className="ops-toolbar compose-tabs">
        <SegmentedControl
          label="容器视图"
          value={tab}
          options={[
            { value: 'compose', label: `Compose 编排 (${projects.length})` },
            { value: 'containers', label: `本机容器 (${containers.length})` },
          ]}
          onChange={(value) => {
            setNotice('');
            setError('');
            setTab(value as typeof tab);
          }}
        />
        <div className="ops-header-actions">
          {runtime?.available && (
            <span className="compose-runtime" data-ok={engineOk}>
              <span className="compose-dot" data-warning={!engineOk} />
              {engineName} {runtime.version} · {engineOk ? '可用' : runtimeError ? '读取异常' : '无 Compose'}
            </span>
          )}
          <button type="button" className="text-button" disabled={busy || loading} onClick={() => void load(true)}>
            <RefreshCw size={14} />
            刷新
          </button>
          {canEdit && tab === 'compose' && (
            <MotionButton
              className="run-button"
              data-stack-id="register"
              disabled={busy || dirty}
              title={dirty ? '先保存编排草稿再登记项目' : undefined}
              onClick={() => setEditing({ name: '', directory: '', file: 'docker-compose.yml', project: '' })}
            >
              <Plus size={14} />
              登记 Compose
            </MotionButton>
          )}
        </div>
      </header>
      {runtime && !engineOk && (
        <div className="ops-banner-note" data-tone="warn">
          <span>{runtimeError || runtime.hint || '请安装 Compose 插件后再执行整栈操作。'}</span>
          <button className="text-button" disabled={busy || loading} onClick={() => void load(true)}>
            重新检测
          </button>
        </div>
      )}
      {command && <p role="status">{command}</p>}
      {error && (
        <div className="ops-banner-note" data-tone="error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="ops-banner-note" role="status">
          {notice}
        </div>
      )}

      {loading && !runtime && !projects.length ? (
        <Skeleton kind="list" label="读取容器与编排状态" />
      ) : tab === 'compose' ? (
        <div className="compose-board" data-many={many} {...directory.split}>
          <aside>
            <div className="compose-filters">
              <label>
                <Search size={14} />
                <input
                  type="search"
                  aria-label="筛选编排项目"
                  placeholder="搜索名称或目录"
                  value={listQuery}
                  onChange={(e) => {
                    setListQuery(e.target.value);
                    setPage(0);
                  }}
                />
              </label>
              <select
                aria-label="容器状态"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(0);
                }}
              >
                <option value="all">全部状态</option>
                <option value="ok">运行中</option>
                <option value="attention">需检查</option>
                <option value="none">未关联</option>
              </select>
              {pages > 1 && (
                <nav aria-label="编排项目分页">
                  <button className="icon-button" aria-label="上一页" disabled={!at} onClick={() => setPage(at - 1)}>
                    <ChevronLeft size={15} />
                  </button>
                  <span aria-live="polite">
                    {at + 1} / {pages}
                  </span>
                  <button className="icon-button" aria-label="下一页" disabled={at + 1 === pages} onClick={() => setPage(at + 1)}>
                    <ChevronRight size={15} />
                  </button>
                </nav>
              )}
            </div>
            {visible.length ? (
              <div className="compose-cards" key={at}>
                {visible.map((p) => (
                  <ProjectCard
                    key={p.id}
                    project={p}
                    current={p.id === selectedId}
                    disabled={busy}
                    rows={groups.get(p.id) ?? []}
                    logs={localLogs}
                    select={(button) => void choose(p, button)}
                  />
                ))}
              </div>
            ) : (
              <div className="ops-empty">{projects.length ? '没有匹配的项目。' : '尚未登记 Compose 项目目录。'}</div>
            )}
          </aside>
          <section className="compose-detail">
            {directory.back}
            {incomingCompose && (
              <section>
                <label className="ops-field">
                  从总览带入的 Compose YAML
                  <textarea readOnly value={incomingCompose} rows={6} />
                </label>
                <button
                  className="secondary-button"
                  disabled={!composePath}
                  onClick={() => {
                    setComposeText(incomingCompose);
                    setIncomingCompose('');
                  }}
                >
                  载入当前项目的编辑区
                </button>
                <button className="text-button" onClick={() => setIncomingCompose('')}>
                  关闭带入内容
                </button>
              </section>
            )}
            {file && (!currentProject || (composePath && file.path !== composePath)) && (
              <label className="ops-field">
                原编排文件已不可用，请先复制保留的草稿。
                <textarea readOnly value={file.content} />
              </label>
            )}
            {!currentProject ? (
              <div className="ops-empty">
                {canEdit ? '登记项目后，可在这里查看、编辑和备份编排文件。' : '主机登记项目后，可在这里查看编排文件。'}
              </div>
            ) : (
              <>
                <div className="ops-card compose-ident">
                  <details className="compose-location">
                    <summary>
                      <Box size={18} />
                      <strong>{currentProject.name}</strong>
                      <ChevronDown size={14} />
                    </summary>
                    <code>{composePath || currentProject.directory}</code>
                    {currentProject.project && <small>关联项目 · {currentProject.project}</small>}
                  </details>
                  {canEdit && (
                    <button
                      className="text-button compose-edit"
                      disabled={busy || dirty}
                      onClick={() => setEditing(currentProject)}
                    >
                      <Pencil size={14} />
                      编辑登记
                    </button>
                  )}
                  <div className="ops-row-actions">
                    {canControl && runtime?.compose && (
                      <WorkspaceMenu
                        label="整栈操作"
                        title={currentProject.name}
                        disabled={busy || !composePath}
                        items={[
                          { label: '启动 / 重建整栈', icon: <Play size={14} />, run: () => void runCompose('up') },
                          { label: '重启整栈', icon: <RotateCw size={14} />, run: () => void runCompose('restart') },
                          { label: '拉取镜像', icon: <Download size={14} />, run: () => void runCompose('pull') },
                          { label: '停止并移除栈', icon: <Square size={14} />, danger: true, run: () => void runCompose('down') },
                        ]}
                      />
                    )}
                    {canEdit && (
                      <button
                        className="icon-button"
                        aria-label="移除登记"
                        title="移除登记"
                        disabled={busy || dirty}
                        onClick={() => void removeProject(currentProject)}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
                <div className="compose-work" data-expanded={expanded}>
                  <section className="ops-card compose-file">
                    <header className="ops-toolbar">
                      <strong>
                        <FileCode size={16} />
                        {filename}
                        {dirty ? ' · 已修改' : ''}
                      </strong>
                      <div className="ops-row-actions">
                        {canControl && runtime?.compose && (dirty || !composePath) && (
                          <small>{dirty ? '先备份并保存，再校验磁盘上的文件。' : '请选择 Compose 文件后校验。'}</small>
                        )}
                        {canControl && runtime?.compose && (
                          <button
                            className="text-button"
                            disabled={busy || dirty || !composePath}
                            title={dirty ? '先保存，再校验磁盘版本' : undefined}
                            onClick={() => void runCompose('config')}
                          >
                            <CheckCircle2 size={14} />
                            校验磁盘版
                          </button>
                        )}
                        {canEdit && (
                          <MotionButton
                            className="run-button"
                            busy={busy}
                            disabled={!composePath}
                            onClick={() => void saveCompose()}
                          >
                            <Save size={14} />
                            备份并保存文件
                          </MotionButton>
                        )}
                      </div>
                    </header>
                    {readError && (
                      <div className="ops-banner-note" role="alert" data-tone="error">
                        {readError}
                        <button className="secondary-button" onClick={() => setReadAttempt((attempt) => attempt + 1)}>
                          重新读取编排文件
                        </button>
                      </div>
                    )}
                    <textarea
                      ref={yaml}
                      key={selectedId}
                      aria-label="Compose YAML 内容"
                      spellCheck={false}
                      autoCapitalize="off"
                      wrap="off"
                      rows={Math.max(3, Math.min(expanded ? 36 : 18, lineCount + 1))}
                      readOnly={!canEdit || !composePath || busy}
                      value={composeText}
                      onChange={(e) => setComposeText(e.target.value)}
                    />
                    <footer className="ops-toolbar">
                      <small role="status">
                        {verified
                          ? '磁盘版语法校验通过'
                          : dirty
                            ? '未保存 · 整栈使用磁盘版本'
                            : readError
                              ? '读取失败'
                              : composePath
                                ? lineCount + 1 + ' 行 · YAML'
                                : '读取中…'}
                      </small>
                      {lineCount > 18 && (
                        <button className="text-button" aria-pressed={expanded} onClick={() => expand(!expanded)}>
                          {expanded ? '收起编辑区' : '展开编辑区'}
                        </button>
                      )}
                      {canEdit && backupPath && (
                        <button
                          className="text-button"
                          disabled={busy}
                          title={isOpsDesktop() ? backupPath : undefined}
                          onClick={() => void saveCompose(true)}
                        >
                          恢复上次备份
                        </button>
                      )}
                    </footer>
                    {output && (
                      <details key={output} open className="compose-report">
                        <summary>最近执行结果</summary>
                        <pre className="ops-pre" tabIndex={0}>
                          {output}
                        </pre>
                      </details>
                    )}
                  </section>
                  <ContainerItems
                    rows={currentRows}
                    logs={localLogs}
                    busy={busy}
                    control={canControl ? runContainer : undefined}
                  />
                </div>
              </>
            )}
          </section>
        </div>
      ) : (
        <div className="ops-card">
          {containers.length ? (
            <div className="ops-table-wrap">
              <table className="ops-table">
                <thead>
                  <tr>
                    <th>容器名</th>
                    <th>镜像</th>
                    <th>状态</th>
                    <th>端口</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {containers.slice(0, limit).map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.name}</strong>
                        <div>
                          <small style={{ color: 'var(--muted)' }}>{c.id.slice(0, 12)}</small>
                        </div>
                      </td>
                      <td data-label="镜像">
                        <code>{c.image}</code>
                      </td>
                      <td>
                        <span className="ops-badge" data-tone={c.state === 'running' ? 'ok' : 'warn'}>
                          {c.status || c.state}
                        </span>
                      </td>
                      <td data-label="端口">
                        <code>{c.ports || '-'}</code>
                      </td>
                      <td>
                        <div className="ops-row-actions">
                          <button className="text-button" disabled={busy} onClick={() => localLogs(c)}>
                            <ScrollText size={13} />
                            日志
                          </button>
                          {canControl && c.state !== 'running' && (
                            <button className="text-button" onClick={() => void runContainer(c, 'start')}>
                              启动
                            </button>
                          )}
                          {canControl && c.state === 'running' && (
                            <button className="text-button" onClick={() => void runContainer(c, 'stop')}>
                              停止
                            </button>
                          )}
                          {canControl && (
                            <button className="text-button" onClick={() => void runContainer(c, 'restart')}>
                              重启
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {containers.length > limit && (
                <button className="secondary-button" onClick={() => setLimit((n) => n + 100)}>
                  再显示 100 个容器（共 {containers.length} 个）
                </button>
              )}
            </div>
          ) : (
            <div className="ops-empty">当前没有可显示的容器实例。</div>
          )}
        </div>
      )}
      {logTarget && (
        <Modal
          wide
          title={logTarget + ' 的日志'}
          closeLabel="返回容器列表"
          className="compose-output"
          close={() => {
            logRevision.current++;
            setReadingLogs(false);
            setLogTarget('');
          }}
          footer={
            <footer>
              <span>最近 {logLines} 行</span>
              <button
                className="secondary-button"
                onClick={() => {
                  logRevision.current++;
                  setReadingLogs(false);
                  setLogTarget('');
                }}
              >
                返回容器列表
              </button>
            </footer>
          }
        >
          <div className="ops-toolbar">
            <label>
              行数{' '}
              <select value={logTail} disabled={readingLogs} onChange={(e) => setLogTail(Number(e.target.value))}>
                {[50, 150, 300, 500].map((count) => (
                  <option key={count} value={count}>
                    {count} 行
                  </option>
                ))}
              </select>
            </label>
            <button className="secondary-button" disabled={readingLogs} onClick={() => void viewLogs(logId, logTarget)}>
              <RefreshCw size={14} />
              读取日志
            </button>
          </div>
          {logError ? (
            <p role="alert">{logError}</p>
          ) : (
            <pre className="ops-pre compose-log" tabIndex={0}>
              {readingLogs ? '正在读取日志…' : logText || '暂无日志。'}
            </pre>
          )}
        </Modal>
      )}

      {editing && (
        <OpsEditor
          title={editing.id ? `编辑 Compose 登记 · ${currentProject?.name}` : '登记 Compose 编排项目'}
          draft={editing}
          save={saveProject}
          saveLabel="保存登记"
          fieldForError={(message) => (message.includes('绝对目录') ? 'directory' : /文件/.test(message) ? 'file' : undefined)}
          close={() => setEditing(null)}
        >
          <div className="ops-form-grid">
            <EditorInput
              label="项目名称"
              maxLength={80}
              name="name"
              required
              data-required="请填写项目名称。"
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              placeholder="例如：核心中间件栈"
            />
            <EditorInput
              label="文件名"
              name="file"
              maxLength={120}
              value={editing.file}
              onChange={(e) => setEditing({ ...editing, file: e.target.value })}
            />
            <EditorInput
              label="Compose 绝对目录"
              full
              name="directory"
              required
              data-required="请填写 Compose 绝对目录路径。"
              style={{ flex: 1 }}
              value={editing.directory}
              onChange={(e) => setEditing({ ...editing, directory: e.target.value })}
              placeholder="/srv/docker/app"
              action={
                isOpsDesktop() ? (
                  <EditorAction
                    className="secondary-button"
                    run={() =>
                      opsRequest<string>('containers', 'pick-directory').then((p) => {
                        if (p) setEditing((old) => old && { ...old, directory: p });
                        focusEditorField(root.current?.querySelector<HTMLInputElement>('dialog[open] [name=directory]') ?? null);
                      })
                    }
                  >
                    <FolderOpen size={14} />
                    选择目录
                  </EditorAction>
                ) : canEdit && (
                  <RemotePathButton section="containers" kind="directory" purpose="Compose 项目目录"
                    select={path => setEditing(old => old && { ...old, directory: path })} />
                )
              }
            />
            <label className="ops-field full">
              关联项目
              <input
                maxLength={80}
                value={editing.project}
                onChange={(e) => setEditing({ ...editing, project: e.target.value })}
              />
            </label>
          </div>
        </OpsEditor>
      )}
    </section>
  );
}
