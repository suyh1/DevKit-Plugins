import '../../../tool-ui/Operations.css';
import './surface.css';
import { useDraftEditor, type DraftSession } from '../../../sdk/workspace-draft';
import { useConfirmation } from 'devkit:v1/Confirmation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CalendarClock, Code2, Copy, FolderOpen, Play, Plus, Power, RefreshCw, Square, Trash2 } from 'lucide-react';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { MotionButton } from 'devkit:v1/Motion';
import { Modal } from 'devkit:v1/forms';
import { OpsEditor, EditorInput, EditorTextArea, EditorAction } from 'devkit:v1/OpsEditor';
import Skeleton from 'devkit:v1/Skeleton';
import { copyText } from 'devkit:v1/clipboard';
import { isOpsDesktop, opsRequest } from 'devkit:v1/operations';
import { useInputSeed, type InputSeed } from 'devkit:v1/useInputSeed';

type CronJob = {
  id: string; name: string; schedule: string; timezone: string; command: string; cwd: string;
  project: string; timeoutSec: number; enabled: boolean; pausePending?: boolean; scheduleError?: string; running: boolean; nextRunAt: string; lastRunAt: string; lastStatus: string;
};
type RunRecord = { id: string; jobId: string; jobName: string; trigger: string; startedAt: string; status: string; exitCode: number | null; durationMs: number; output?: string };

type CronSnapshot = { jobs: CronJob[]; history: RunRecord[]; pauseWarning?: string; historyWarning?: string };

const runStates: Record<string, string> = { idle: '尚未执行', running: '执行中', success: '成功', failed: '失败', timeout: '已超时', cancelled: '已停止' };
const emptyJob = { id: '', name: '', schedule: '0 2 * * *', timezone: '', command: '', cwd: '', project: '', timeoutSec: 60, enabled: false };

export default function CronJobsWorkspace({ active, draftSession, seed, canEdit = true, canControl = true }: { draftSession?: DraftSession; active: boolean; seed?: InputSeed; canEdit?: boolean; canControl?: boolean }) {
  const [tab, setTab] = useState<'jobs' | 'history'>('jobs');
  const [selectedJob,inspect]=useState('');
  const opener=useRef<HTMLButtonElement|null>(null),back=useRef<HTMLButtonElement|null>(null);
  useEffect(()=>{if(selectedJob)back.current?.focus();else opener.current?.focus()},[selectedJob]);
  const [jobs, setJobs] = useState<CronJob[]>([]);
  const [historyOrder, setHistoryOrder] = useState('time');
  const [history, setHistory] = useState<RunRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const confirm = useConfirmation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useDraftEditor<typeof emptyJob>(draftSession, 'cron-jobs-v1', canEdit);
  const [previewZone, setPreviewZone] = useState('');
  const [previewRuns, setPreviewRuns] = useState<string[]>([]);
  const [snippets, setSnippets] = useState<Record<string, string> | null>(null);

  const [pauseWarning, setPauseWarning] = useState('');
  const [historyWarning, setHistoryWarning] = useState('');
  const readEpoch = useRef(0);
  const apply = useCallback((data: CronSnapshot) => {
    readEpoch.current++;
    setJobs(data.jobs); setHistory(data.history);
    setPauseWarning(data.pauseWarning || ''); setHistoryWarning(data.historyWarning || '');
    setLoading(false);
  }, []);

  const load = useCallback(async () => {
    const epoch = ++readEpoch.current;
    setLoading(true);
    try {
      const data = await opsRequest<CronSnapshot>('cron-jobs', 'get', { summary: true });
      if (epoch === readEpoch.current) { apply(data); setError(''); }
    } catch (e) {
      if (epoch === readEpoch.current) { setError((e as Error).message); setLoading(false); }
    }
  }, [apply]);

  useEffect(() => { if (active) void load(); }, [active, load]);
  useInputSeed(active && canEdit && !editing, seed, text => setEditing({ ...emptyJob, schedule: text }));
  const pollMs = jobs.some(job => job.running) ? 1500 :
    jobs.some(job => job.enabled && !job.pausePending && !job.scheduleError) ? 10_000 : 0;
  useEffect(() => {
    if (!active || !pollMs || busy || loading) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      const epoch = readEpoch.current;
      try {
        if (!document.hidden) {
          const next = await opsRequest<CronSnapshot>('cron-jobs', 'get', { summary: true });
          if (!stopped && epoch === readEpoch.current) apply(next);
        }
      } catch (failure) {
        if (!stopped) setError((failure as Error).message);
      }
      if (!stopped) timer = setTimeout(() => void poll(), pollMs);
    }
    timer = setTimeout(() => void poll(), pollMs);
    return () => { stopped = true; clearTimeout(timer); };
  }, [active, pollMs, busy, loading, apply]);

  async function previewCron(schedule: string, timezone: string) {
    try {
      const res = await opsRequest<{ nextRuns: string[] }>('cron-jobs', 'preview', { schedule, timezone });
      setPreviewZone(timezone.trim());
      setPreviewRuns(res.nextRuns);
    } catch (e) { setPreviewRuns([]); throw e; }
  }

  async function saveJob() {
    if (!editing) return;
    setNotice(''); setError('');
    try {
      apply(await opsRequest<CronSnapshot>('cron-jobs', 'upsert', { ...editing, summary: true }));
      setEditing(null); setPreviewRuns([]);
      setNotice('定时任务已保存。');
    } catch (failure) {
      if (editing.id && !editing.enabled) await load();
      throw failure;
    }
  }

  async function showSnippets(id: string) {
    setError('');
    try { setSnippets(await opsRequest<Record<string, string>>('cron-jobs', 'snippet', { id })); }
    catch (failure) { setError((failure as Error).message); }
  }

  async function toggleJob(job: CronJob) {
    setBusy(true); setError(''); setNotice('');
    try {
      apply(await opsRequest<CronSnapshot>('cron-jobs', 'toggle', { id: job.id, targetEnabled: !job.enabled, summary: true }));
    } catch (e) {
      await load();
      setError((e as Error).message);
    } finally { setBusy(false); }
  }

  async function retryHistory() {
    setBusy(true); setError(''); setNotice('');
    try { apply(await opsRequest<CronSnapshot>('cron-jobs', 'retry-history', { summary: true })); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function runNow(id: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await opsRequest<CronSnapshot & { record: RunRecord }>('cron-jobs', 'run-now', { id, background: true, summary: true });
      apply(res);
      setNotice(`已开始执行「${res.record.jobName}」。`);
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function stopRun(job: CronJob) {
    setBusy(true); setError(''); setNotice('');
    try {
      const res = await opsRequest<{ stopped: boolean }>('cron-jobs', 'stop-run', { id: job.id });
      setNotice(res.stopped ? `已请求停止任务「${job.name}」。` : `任务「${job.name}」当前未在运行。`);
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  async function removeItem(item: CronJob) {
    if (!await confirm({ title: "移除定时任务「" + item.name + "」？", detail: "将移除这项调度，后续不再自动触发。已有运行历史会保留。", confirm: "移除定时任务", cancel: "取消" })) return;
    try {
      const r = await opsRequest<CronSnapshot>('cron-jobs', 'remove', { id: item.id, summary: true });
      apply(r);
    } catch (e) { setError((e as Error).message); }
  }

  const current=jobs.find(job=>job.id===selectedJob);
  const records=selectedJob?history.filter(r=>r.jobId===selectedJob):history;
  return (
    <section data-plugin-panel="" className="ops-workspace cron-surface">
      <header className="ops-header workspace-banner">
        <div className="ops-title-group">
          <span className="tool-icon"><CalendarClock size={20} /></span>
          <div>
            <h1>定时任务调度中心</h1>
            <p>按 Cron 计划运行任务，查看执行历史。</p>
          </div>
        </div>
        <div className="ops-header-actions">
          <button className="secondary-button" onClick={() => void load()} disabled={busy}><RefreshCw size={14} />刷新</button>
          {canEdit && <MotionButton className="run-button" onClick={() => { setEditing({ ...emptyJob }); setPreviewRuns([]); }}><Plus size={14} />新建定时任务</MotionButton>}
        </div>
      </header>

      {pauseWarning && <div className="ops-banner-note" data-tone="error" role="alert">{pauseWarning}</div>}
      {historyWarning && <div className="ops-banner-note" data-tone="error" role="alert">
        {historyWarning}
        {canControl && <button className="secondary-button" onClick={() => void retryHistory()} disabled={busy}>重试保存历史</button>}
      </div>}
      {error && error !== pauseWarning && error !== historyWarning && <div className="ops-banner-note" data-tone="error" role="alert">{error}</div>}
      {notice && <div className="ops-banner-note" role="status">{notice}</div>}

      <SegmentedControl label="定时调度视图" value={tab}
        options={[{ value: 'jobs', label: `调度任务 (${jobs.length})` }, { value: 'history', label: `执行历史 (${history.length})` }]}
        onChange={(v) => {inspect('');setTab(v as 'jobs' | 'history')}} />

      {loading ? <Skeleton kind="list" label="加载定时任务" /> : <>
        <div className="ops-card" hidden={tab!=='jobs'||!!selectedJob}>
          {jobs.length ? (
            <div className="ops-table-wrap">
              <table className="ops-table">
                <thead><tr><th>任务名称</th><th>Cron 计划</th><th>命令</th><th>状态</th><th>下次执行</th><th>操作</th></tr></thead>
                <tbody>
                  {jobs.map((job) => (
                    <tr key={job.id}>
                      <td><button className="text-button cron-open" onClick={e=>{opener.current=e.currentTarget;inspect(job.id)}}><strong>{job.name}</strong> · 运行记录</button>{job.project && <div><span className="ops-badge">{job.project}</span></div>}</td>
                      <td data-label="计划"><code>{job.schedule}</code>{job.timezone && <div><small style={{ color: 'var(--muted)' }}>{job.timezone}</small></div>}</td>
                      <td><details><summary>查看命令</summary><pre className="ops-pre">{job.command}</pre></details></td>
                      <td>
                        <span className="ops-badge" data-tone={job.pausePending || job.scheduleError ? 'danger' : job.enabled ? 'ok' : undefined}>{job.pausePending ? '临时停调，未保存' : job.scheduleError ? '计划无效' : job.enabled ? '调度中' : '已暂停'}</span>{' '}
                        <span className="ops-badge" data-tone={job.running ? 'accent' : job.lastStatus === 'success' ? 'ok' : job.lastStatus === 'idle' ? undefined : 'danger'}>{job.running ? '执行中' : runStates[job.lastStatus] || job.lastStatus}</span>
                      </td>
                      <td data-label="下次执行"><small>{job.scheduleError || (job.enabled && !job.pausePending && job.nextRunAt ? new Date(job.nextRunAt).toLocaleString('zh-CN', { hour12: false }) : '-')}</small></td>
                      <td>
                        <div className="ops-row-actions">
                          {canControl && <button className="text-button" disabled={busy} onClick={() => void toggleJob(job)}><Power size={13} />{job.pausePending ? '重试暂停' : job.enabled ? '暂停' : '启用'}</button>}
                          {canControl && <button className="text-button" disabled={busy || job.running} aria-label={'立即执行「' + job.name + '」'} onClick={() => void runNow(job.id)}><Play size={13} />立即执行</button>}
                          {canControl && job.running && <button className="text-button" disabled={busy} aria-label={'停止「' + job.name + '」'} onClick={() => void stopRun(job)}><Square size={13} />停止</button>}
                          <button className="text-button" title="导出 Linux、Windows 或 macOS 的系统定时片段" onClick={() => void showSnippets(job.id)}><Code2 size={13} />系统片段</button>
                          {canEdit && (canControl || !job.enabled) && <button className="text-button" onClick={() => { setEditing({ ...job }); setPreviewRuns([]); }}>编辑</button>}
                          {canEdit && (canControl || !job.enabled) && <button className="text-button" onClick={() => void removeItem(job)}><Trash2 size={13} />移除定时任务</button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="ops-empty">{canEdit ? '暂无定时任务。选择「新建定时任务」设置执行计划。' : '当前没有可查看的定时任务。'}</div>}
        </div>
      {(tab==='history'||selectedJob)&&<div className="ops-card">
          {selectedJob&&<div className="ops-toolbar cron-sticky">
            <button ref={back} className="secondary-button" onClick={()=>inspect('')}>返回调度任务</button>
            <strong>{current?.name||'任务已移除'}</strong>
            {current?.running&&canControl&&<button className="run-button" disabled={busy} onClick={()=>void stopRun(current)}>停止执行</button>}
          </div>}
          {records.length > 0 && <label className="ops-toolbar">运行记录 · {records.length} 条
            <select aria-label="运行记录排序" value={historyOrder} onChange={e => setHistoryOrder(e.target.value)}>
              <option value="time">最近开始</option><option value="status">按执行结果</option><option value="duration">耗时最长</option>
            </select></label>}
          {records.length ? (
            <div className="ops-list">
              {[...records].sort((a, b) => {
                const newest = b.startedAt.localeCompare(a.startedAt);
                if (historyOrder === 'duration') return b.durationMs - a.durationMs || newest;
                if (historyOrder === 'status') return a.status.localeCompare(b.status) || newest;
                return newest;
              }).map((rec) => (
                <RunDetails key={rec.id} rec={rec} />
              ))}
            </div>
          ) : <div className="ops-empty">暂无执行历史记录。</div>}
        </div>}
      </>}

      {editing && (
        <OpsEditor title={editing.id ? '编辑定时任务' : '新建定时任务'} draft={editing} save={saveJob} saveLabel="保存任务" fieldForError={message => /time zone|时区/i.test(message) ? "timezone" : /Cron|字段|步长|范围|触发时间/.test(message) ? "schedule" : undefined} close={() => setEditing(null)} wide>
          <div className="ops-form-grid">
            <EditorInput label="任务名称" name="name" required data-required="请填写任务名称。" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="例如：每日数据库逻辑备份" />
            <label className="ops-field">关联项目<input value={editing.project} onChange={(e) => setEditing({ ...editing, project: e.target.value })} /></label>
            <EditorInput label="Cron 表达式 (5 或 6 字段)" name="schedule" required data-required="请填写 Cron 表达式。" style={{ flex: 1 }} value={editing.schedule} onChange={(e) => setEditing({ ...editing, schedule: e.target.value })}
                action={<EditorAction className="secondary-button" run={() => previewCron(editing.schedule, editing.timezone)}>预览触发</EditorAction>} />
            <EditorInput label="IANA 时区" name="timezone" value={editing.timezone} onChange={(e) => setEditing({ ...editing, timezone: e.target.value })} placeholder="Asia/Shanghai" />
            <EditorTextArea label="执行命令（Windows 使用 PowerShell，Linux/macOS 使用 /bin/sh）" full name="command" required data-required="请填写执行命令。" value={editing.command} onChange={(e) => setEditing({ ...editing, command: e.target.value })} />
            <label className="ops-field">工作目录（可选）
              <div className="ops-row-actions">
                <input style={{ flex: 1 }} value={editing.cwd} onChange={(e) => setEditing({ ...editing, cwd: e.target.value })} />
                {isOpsDesktop() && <EditorAction className="secondary-button" run={() => opsRequest<string>('cron-jobs', 'pick-cwd').then((p) => { if (p) setEditing((old) => old && { ...old, cwd: p }); })}><FolderOpen size={14} /></EditorAction>}
              </div>
            </label>
            <label className="ops-field">超时上限（秒，5–600）<input type="number" min="5" max="600" value={editing.timeoutSec} onChange={(e) => setEditing({ ...editing, timeoutSec: Number(e.target.value) })} /></label>
            {canControl && <label className="ops-check-row full"><input type="checkbox" className="form-check" checked={editing.enabled} onChange={(e) => setEditing({ ...editing, enabled: e.target.checked })} /><span>保存后立即启用定时调度</span></label>}
          </div>
          {previewRuns.length > 0 && (
            <pre className="ops-pre cron-preview">未来 6 次触发预览 · 本地时间{previewZone && ' / 计划时区 ' + previewZone}{'\n'}{previewRuns.map(t =>
              new Date(t).toLocaleString('zh-CN',{hour12:false}) + (previewZone ? ' / ' + new Date(t).toLocaleString('zh-CN',{hour12:false,timeZone:previewZone}) : '')).join('\n')}</pre>
          )}
        </OpsEditor>
      )}

      {snippets && (
        <Modal title="四平台系统级定时任务片段" closeLabel="关闭" close={() => setSnippets(null)} wide>
          {Object.entries({ linuxCron: 'Linux crontab', systemdTimer: 'Linux systemd .timer', systemdService: 'Linux systemd .service', windowsSchtasks: 'Windows 任务计划 (schtasks)', macosLaunchd: 'macOS LaunchAgent plist' }).map(([k, label]) => (
            <div key={k} style={{ display: 'grid', gap: 6 }}>
              <div className="ops-toolbar"><strong>{label}</strong><button className="secondary-button" onClick={() => void copyText(snippets[k] || '')}><Copy size={13} />复制</button></div>
              <pre className="ops-pre">{snippets[k]}</pre>
            </div>
          ))}
        </Modal>
      )}
    </section>
  );
}

function RunDetails({ rec }: { rec: RunRecord }) {
  const [open, setOpen] = useState(false);
  const [output, setOutput] = useState('');
  const cache = useRef<{id:string; text:string} | undefined>(undefined);
  useEffect(() => {
    if (!open) return;
    if (rec.status === 'running') { setOutput('执行中…'); return; }
    if (cache.current?.id === rec.id) { setOutput(cache.current.text); return; }
    if (rec.output !== undefined) { setOutput(rec.output || '(无输出)'); return; }
    let live = true;
    setOutput('加载中…');
    void opsRequest<{ output: string | null }>('cron-jobs', 'get', { outputId: rec.id }).then(result => {
      if (live && result.output !== null) cache.current = {id:rec.id,text:result.output || '(无输出)'};
      if (live) setOutput(result.output === null ? '记录已过期' : result.output || '(无输出)');
    }).catch(error => { if (live) setOutput((error as Error).message); });
    return () => { live = false; };
  }, [rec.id, rec.status, rec.output, open]);
  return (
    <details onToggle={e => setOpen(e.currentTarget.open)} className="ops-list-item">
      <summary style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span><strong>{rec.jobName}</strong> · <small>{new Date(rec.startedAt).toLocaleString('zh-CN', { hour12: false })}</small></span>
        <span className="ops-row-actions">
          <span className="ops-badge">{rec.trigger === 'manual' ? '手动' : '定时'}</span>
          <span className="ops-badge" data-tone={rec.status === 'success' ? 'ok' : rec.status === 'running' ? 'accent' : 'danger'}>{runStates[rec.status] || rec.status} · {rec.durationMs} ms · 退出码 {rec.exitCode ?? '待返回'}</span>
        </span>
      </summary>
      {open && <pre className="ops-pre" style={{ marginTop: 8 }}>{output}</pre>}
    </details>
  );
}
