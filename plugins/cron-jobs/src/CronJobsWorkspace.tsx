import { RemotePathButton } from '../../../tool-ui/RemotePathButton';
import '../../../tool-ui/Operations.css';
import './surface.css';
import { useDraftEditor, type DraftSession } from '../../../sdk/workspace-draft';
import { useConfirmation } from 'devkit:v1/Confirmation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FolderOpen, Plus, RefreshCw } from 'lucide-react';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { MotionButton } from 'devkit:v1/Motion';
import { Modal } from 'devkit:v1/forms';
import { OpsEditor, EditorInput, EditorTextArea, EditorAction } from 'devkit:v1/OpsEditor';
import Skeleton from 'devkit:v1/Skeleton';
import { isOpsDesktop, opsRequest } from 'devkit:v1/operations';
import { useInputSeed, type InputSeed } from 'devkit:v1/useInputSeed';

import { useActionFocus } from '../../../tool-ui/useActionFocus';
import { focusEditorField } from '../../../tool-ui/fieldFocus';
import {
  type CronJob,
  type CronSnapshot,
  type RunRecord,
  runStates,
  failed,
  localDate,
  zone,
  planZone,
  scheduleTimes,
} from './cron-view';
import CronBoard from './CronBoard';
import ScheduleSnippets, { type Snippets } from './ScheduleSnippets';

const emptyJob = {
  id: '',
  name: '',
  schedule: '0 2 * * *',
  timezone: '',
  command: '',
  cwd: '',
  project: '',
  timeoutSec: 60,
  enabled: false,
};

export default function CronJobsWorkspace({
  active,
  draftSession,
  seed,
  canEdit = true,
  canControl = true,
}: {
  draftSession?: DraftSession;
  active: boolean;
  seed?: InputSeed;
  canEdit?: boolean;
  canControl?: boolean;
}) {
  const [tab, setTab] = useState<'jobs' | 'history'>('jobs');
  const [selectedJob, inspect] = useState('');
  const opener = useRef<HTMLButtonElement | null>(null),
    back = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (selectedJob) back.current?.focus();
    else opener.current?.focus();
  }, [selectedJob]);
  const [jobs, setJobs] = useState<CronJob[]>([]);
  const [boardKey, resetBoard] = useState(0);
  const [spot, point] = useState('');
  const [day, chooseDay] = useState('');
  const [failedFilter, setFailedFilter] = useState<Record<string, boolean>>({});
  const failures = failedFilter[selectedJob] ?? false;
  function onlyFailures(value: boolean) {
    setFailedFilter((previous) => ({ ...previous, [selectedJob]: value }));
  }
  const [command, setCommand] = useState<CronJob | null>(null);
  const [historyOrder, setHistoryOrder] = useState('time');
  const [history, setHistory] = useState<RunRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const confirm = useConfirmation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useDraftEditor<typeof emptyJob>(draftSession, 'cron-jobs-v1', canEdit);
  const [hostTimezone, setHostTimezone] = useState('');
  const previewEpoch = useRef(0);
  const [previewZone, setPreviewZone] = useState('');
  const [previewRuns, setPreviewRuns] = useState<string[]>([]);
  const [snippets, setSnippets] = useState<{ job: CronJob; values: Snippets } | null>(null);

  const [pauseWarning, setPauseWarning] = useState('');
  const [historyWarning, setHistoryWarning] = useState('');
  const refresh = useRef<HTMLButtonElement>(null);
  const returnAfterRetry = useActionFocus(busy || loading);
  const readEpoch = useRef(0);
  const apply = useCallback((data: CronSnapshot) => {
    readEpoch.current++;
    setJobs(data.jobs);
    setHostTimezone(data.hostTimezone || '');
    setHistory(data.history);
    setPauseWarning(data.pauseWarning || '');
    setHistoryWarning(data.historyWarning || '');
    setLoading(false);
  }, []);

  const load = useCallback(async () => {
    const epoch = ++readEpoch.current;
    setLoading(true);
    try {
      const data = await opsRequest<CronSnapshot>('cron-jobs', 'get', { summary: true });
      if (epoch === readEpoch.current) {
        apply(data);
        setError('');
      }
    } catch (e) {
      if (epoch === readEpoch.current) {
        setError((e as Error).message);
        setLoading(false);
      }
    }
  }, [apply]);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);
  useInputSeed(active && canEdit && !editing, seed, (text) => setEditing({ ...emptyJob, schedule: text }));
  const pollMs = jobs.some((job) => job.running)
    ? 1500
    : jobs.some((job) => job.enabled && !job.pausePending && !job.scheduleError)
      ? 10_000
      : 0;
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
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, pollMs, busy, loading, apply]);

  function resetPreview() {
    previewEpoch.current++;
    setPreviewRuns([]);
    setPreviewZone('');
  }

  async function previewCron(schedule: string, timezone: string) {
    const epoch = ++previewEpoch.current;
    try {
      const res = await opsRequest<{ nextRuns: string[]; effectiveTimezone?: string; hostTimezone?: string }>(
        'cron-jobs',
        'preview',
        { schedule, timezone },
      );
      if (epoch !== previewEpoch.current) return;
      setHostTimezone(res.hostTimezone || (!timezone.trim() && res.effectiveTimezone) || '');
      setPreviewZone(res.effectiveTimezone || timezone.trim() || res.hostTimezone || '');
      setPreviewRuns(res.nextRuns);
    } catch (e) {
      if (epoch !== previewEpoch.current) return;
      resetPreview();
      throw e;
    }
  }

  async function saveJob() {
    if (!editing) return;
    setNotice('');
    setError('');
    try {
      apply(await opsRequest<CronSnapshot>('cron-jobs', 'upsert', { ...editing, summary: true }));
      if (!editing.id) {
        resetBoard((v) => v + 1);
        setTab('jobs');
        inspect('');
      }
      setEditing(null);
      resetPreview();
      setNotice('「' + editing.name + '」已保存，' + (editing.enabled ? '已启用调度。' : '已暂停调度。'));
    } catch (failure) {
      if (editing.id && !editing.enabled) await load();
      throw failure;
    }
  }

  async function showSnippets(job: CronJob) {
    setError('');
    try {
      setSnippets({ job, values: await opsRequest<Snippets>('cron-jobs', 'snippet', { id: job.id }) });
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  async function toggleJob(job: CronJob) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      apply(await opsRequest<CronSnapshot>('cron-jobs', 'toggle', { id: job.id, targetEnabled: !job.enabled, summary: true }));
      if (job.enabled) setNotice('已暂停后续调度。' + (job.running ? '当前运行仍在继续，可另行停止。' : ''));
    } catch (e) {
      await load();
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function retryHistory() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const next = await opsRequest<CronSnapshot>('cron-jobs', 'retry-history', { summary: true });
      apply(next);
      if (!next.historyWarning) {
        returnAfterRetry(refresh.current);
        setNotice('执行历史已保存。');
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runNow(id: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await opsRequest<CronSnapshot & { record: RunRecord }>('cron-jobs', 'run-now', {
        id,
        background: true,
        summary: true,
      });
      apply(res);
      setNotice(`已开始执行「${res.record.jobName}」。`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function stopRun(job: CronJob) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await opsRequest<{ stopped: boolean }>('cron-jobs', 'stop-run', { id: job.id });
      setNotice(res.stopped ? `已请求停止任务「${job.name}」。` : `任务「${job.name}」当前未在运行。`);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function removeItem(item: CronJob) {
    if (
      !(await confirm({
        title: '移除定时任务？',
        context: item.name,
        detail: (
          <>
            <p>
              {item.project} · <code>{item.schedule}</code>
            </p>
            移除后不再自动触发。已有运行历史会保留。
          </>
        ),
        confirm: '移除定时任务',
        cancel: '取消',
      }))
    )
      return;
    try {
      const r = await opsRequest<CronSnapshot>('cron-jobs', 'remove', { id: item.id, summary: true });
      apply(r);
      setNotice('已移除「' + item.name + '」，已有记录保留在执行历史。');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const current = jobs.find((job) => job.id === selectedJob);
  const scoped = selectedJob ? history.filter((r) => r.jobId === selectedJob) : history;
  const records = scoped.filter((r) => (!day || localDate(r.startedAt) === day) && (!failures || failed(r.status)));
  function browse(job: CronJob, button: HTMLButtonElement, id = '') {
    opener.current = button;
    inspect(job.id);
    point(id);
    chooseDay('');
    if (id) setFailedFilter((previous) => ({ ...previous, [job.id]: false }));
  }
  return (
    <section data-plugin-panel="" data-fluid="" className="ops-workspace cron-surface">
      <h1 className="sr-only">定时任务调度中心</h1>
      <header className="ops-toolbar">
        <SegmentedControl
          label="定时调度视图"
          value={selectedJob ? 'history' : tab}
          options={[
            { value: 'jobs', label: `调度任务 (${jobs.length})` },
            { value: 'history', label: `执行历史 (${history.length})` },
          ]}
          onChange={(v) => {
            inspect('');
            point('');
            chooseDay('');
            setTab(v as 'jobs' | 'history');
          }}
        />
        <div className="ops-header-actions">
          <button ref={refresh} className="text-button" onClick={() => void load()} disabled={busy || loading}>
            <RefreshCw size={14} />
            刷新
          </button>
          {canEdit && (
            <MotionButton
              className="run-button"
              onClick={() => {
                setEditing({ ...emptyJob });
                resetPreview();
              }}
            >
              <Plus size={14} />
              新建定时任务
            </MotionButton>
          )}
        </div>
      </header>
      {pauseWarning && (
        <div className="ops-banner-note" data-tone="error" role="alert">
          {pauseWarning}
        </div>
      )}
      {historyWarning && (
        <div className="ops-banner-note" data-tone="error" role="alert">
          {historyWarning}
          {canControl && (
            <button className="secondary-button" onClick={() => !busy && void retryHistory()} aria-disabled={busy}>
              重试保存历史
            </button>
          )}
        </div>
      )}
      {error && error !== pauseWarning && error !== historyWarning && (
        <div className="ops-banner-note" data-tone="error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="ops-banner-note" role="status">
          {notice}
        </div>
      )}

      {loading && !jobs.length && !history.length ? (
        <Skeleton kind="list" label="加载定时任务" />
      ) : (
        <>
          <div hidden={tab !== 'jobs' || !!selectedJob}>
            <CronBoard
              key={boardKey}
              jobs={jobs}
              hostTimezone={hostTimezone}
              history={history}
              canEdit={canEdit}
              canControl={canControl}
              busy={busy}
              edit={(job) => {
                setEditing({ ...job });
                resetPreview();
              }}
              open={browse}
              remove={removeItem}
              command={setCommand}
              snippets={showSnippets}
              toggle={toggleJob}
              run={(job) => (job.running ? void stopRun(job) : void runNow(job.id))}
            />
          </div>
          {(tab === 'history' || selectedJob) && (
            <div className="ops-card">
              {selectedJob && (
                <div className="ops-toolbar cron-sticky">
                  <button ref={back} className="secondary-button" onClick={() => inspect('')}>
                    返回调度任务
                  </button>
                  <strong>
                    {current?.name || '任务已移除'}{' '}
                    {current && ' · ' + [current.project, current.schedule].filter(Boolean).join(' · ')}
                  </strong>
                  {current?.running && canControl && (
                    <button className="run-button" disabled={busy} onClick={() => void stopRun(current)}>
                      停止执行
                    </button>
                  )}
                </div>
              )}
              {scoped.length > 0 && (
                <div className="ops-toolbar cron-filters">
                  <strong>运行记录 · {records.length} 条</strong>
                  <div className="ops-row-actions">
                    <label>
                      日期 <input type="date" value={day} onChange={(e) => chooseDay(e.target.value)} />
                    </label>
                    {day && (
                      <button className="text-button" onClick={() => chooseDay('')}>
                        全部日期
                      </button>
                    )}
                    <label className="ops-check-row">
                      <input
                        type="checkbox"
                        className="form-check"
                        checked={failures}
                        onChange={(e) => onlyFailures(e.target.checked)}
                      />
                      仅失败
                    </label>
                    <select aria-label="运行记录排序" value={historyOrder} onChange={(e) => setHistoryOrder(e.target.value)}>
                      <option value="time">最近开始</option>
                      <option value="status">按执行结果</option>
                      <option value="duration">耗时最长</option>
                    </select>
                  </div>
                </div>
              )}
              {records.length ? (
                <div className="ops-list">
                  {[...records]
                    .sort((a, b) => {
                      const newest = b.startedAt.localeCompare(a.startedAt);
                      if (historyOrder === 'duration') return b.durationMs - a.durationMs || newest;
                      if (historyOrder === 'status') return a.status.localeCompare(b.status) || newest;
                      return newest;
                    })
                    .map((rec) => (
                      <RunDetails key={rec.id} rec={rec} reveal={spot === rec.id} />
                    ))}
                </div>
              ) : (
                <div className="ops-empty">{scoped.length ? '没有符合筛选的记录。' : '暂无执行历史记录。'}</div>
              )}
            </div>
          )}
        </>
      )}

      {editing && (
        <OpsEditor
          title={editing.id ? '编辑定时任务' : '新建定时任务'}
          draft={editing}
          save={saveJob}
          saveLabel="保存任务"
          fieldForError={(message) =>
            /time zone|时区/i.test(message) ? 'timezone' : /Cron|字段|步长|范围|触发时间/.test(message) ? 'schedule' : undefined
          }
          close={() => {
            resetPreview();
            setEditing(null);
          }}
          wide
        >
          <div className="ops-form-grid cron-plan">
            <EditorInput
              label="任务名称"
              name="name"
              required
              data-required="请填写任务名称。"
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              placeholder="例如：每日数据库逻辑备份"
            />
            <label className="ops-field">
              关联项目
              <input value={editing.project} onChange={(e) => setEditing({ ...editing, project: e.target.value })} />
            </label>
            <EditorInput
              label="Cron 表达式 (5 或 6 字段)"
              name="schedule"
              required
              data-required="请填写 Cron 表达式。"
              style={{ flex: 1 }}
              value={editing.schedule}
              onChange={(e) => {
                resetPreview();
                setEditing({ ...editing, schedule: e.target.value });
              }}
              action={
                <EditorAction className="secondary-button" run={() => previewCron(editing.schedule, editing.timezone)}>
                  预览触发
                </EditorAction>
              }
            />
            <EditorInput
              label={'IANA 时区 · 留空' + planZone('', hostTimezone)}
              name="timezone"
              value={editing.timezone}
              onChange={(e) => {
                resetPreview();
                setEditing({ ...editing, timezone: e.target.value });
              }}
              placeholder="Asia/Shanghai"
            />
            {previewRuns.length > 0 && (
              <div className="cron-preview full">
                <strong>未来 {previewRuns.length} 次触发 · 仅预览，不执行命令</strong>
                <div>
                  <strong>计划 · {planZone(editing.timezone.trim(), previewZone)}</strong>
                  <strong>操作端 · {zone}</strong>
                </div>
                {!previewZone && <small role="status">主机时区未知。请重新预览以读取主机时区。</small>}
                {scheduleTimes(previewRuns, previewZone).map(({ iso, planTime, localTime, differentDay }) => (
                  <div key={iso}>
                    {planTime ? <time dateTime={iso}>{planTime}</time> : <span>无法显示计划时间</span>}
                    <time dateTime={iso}>
                      {localTime}
                      {differentDay && ' · 跨日'}
                    </time>
                  </div>
                ))}
              </div>
            )}
            <h3 className="full">执行内容</h3>
            <EditorTextArea
              label="执行命令（Windows 使用 PowerShell，Linux/macOS 使用 /bin/sh）"
              full
              name="command"
              required
              data-required="请填写执行命令。"
              value={editing.command}
              onChange={(e) => setEditing({ ...editing, command: e.target.value })}
            />
            <EditorInput
              name="cwd"
              label="工作目录（可选）"
              value={editing.cwd}
              onChange={(e) => setEditing({ ...editing, cwd: e.target.value })}
              style={{ flex: 1 }}
              action={
                isOpsDesktop() ? (
                  <EditorAction
                    className="secondary-button"
                    aria-label="选择工作目录"
                    run={async () => {
                      const field =
                        document.activeElement?.closest('form')?.querySelector<HTMLInputElement>('[name=cwd]') ?? null;
                      const path = await opsRequest<string>('cron-jobs', 'pick-cwd');
                      if (path) setEditing((old) => old && { ...old, cwd: path });
                      focusEditorField(field);
                    }}
                  >
                    <FolderOpen size={14} />
                  </EditorAction>
                ) : canEdit && (
                  <RemotePathButton section="cron-jobs" kind="directory" purpose="工作目录"
                    select={path => setEditing(old => old && { ...old, cwd: path })} />
                )
              }
            />
            <label className="ops-field">
              超时上限（秒，5–600）
              <input
                type="number"
                min="5"
                max="600"
                value={editing.timeoutSec}
                onChange={(e) => setEditing({ ...editing, timeoutSec: Number(e.target.value) })}
              />
            </label>
            {canControl && (
              <label className="ops-check-row full">
                <input
                  type="checkbox"
                  className="form-check"
                  checked={editing.enabled}
                  onChange={(e) => setEditing({ ...editing, enabled: e.target.checked })}
                />
                <span>{editing.enabled ? '保存后启用定时调度' : '保存后暂停调度，可手动执行'}</span>
              </label>
            )}
          </div>
        </OpsEditor>
      )}

      {snippets && <ScheduleSnippets {...snippets} close={() => setSnippets(null)} />}
      {command && (
        <Modal title={'执行命令 · ' + command.name} closeLabel="关闭" close={() => setCommand(null)} wide>
          <div className="ops-toolbar">
            <strong>{command.project}</strong>
            <code>
              {command.schedule} · {planZone(command.timezone, hostTimezone)}
            </code>
          </div>
          <pre className="ops-pre" tabIndex={0}>
            {command.command}
          </pre>
          {command.cwd && <code>{command.cwd}</code>}
        </Modal>
      )}
    </section>
  );
}

function RunDetails({ rec, reveal }: { rec: RunRecord; reveal: boolean }) {
  const summary = useRef<HTMLElement>(null);
  useEffect(() => {
    if (reveal && summary.current) {
      const item = summary.current.closest('details');
      if (item) item.open = true;
      summary.current.scrollIntoView?.({ block: 'nearest' });
    }
  }, [reveal]);
  const [open, setOpen] = useState(false);
  const [output, setOutput] = useState('');
  const cache = useRef<{ id: string; text: string } | undefined>(undefined);
  useEffect(() => {
    if (!open) return;
    if (rec.status === 'running') {
      setOutput('执行中…');
      return;
    }
    if (cache.current?.id === rec.id) {
      setOutput(cache.current.text);
      return;
    }
    if (rec.output !== undefined) {
      setOutput(rec.output || '(无输出)');
      return;
    }
    let live = true;
    setOutput('加载中…');
    void opsRequest<{ output: string | null }>('cron-jobs', 'get', { outputId: rec.id })
      .then((result) => {
        if (live && result.output !== null) cache.current = { id: rec.id, text: result.output || '(无输出)' };
        if (live) setOutput(result.output === null ? '记录已过期' : result.output || '(无输出)');
      })
      .catch((error) => {
        if (live) setOutput((error as Error).message);
      });
    return () => {
      live = false;
    };
  }, [rec.id, rec.status, rec.output, open]);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)} className="ops-list-item">
      <summary
        ref={summary}
        style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
      >
        <span>
          <strong>{rec.jobName}</strong> · <small>{new Date(rec.startedAt).toLocaleString('zh-CN', { hour12: false })}</small>
        </span>
        <span className="ops-row-actions">
          <span className="ops-badge">{rec.trigger === 'manual' ? '手动' : '定时'}</span>
          <span
            className="ops-badge"
            data-tone={rec.status === 'success' ? 'ok' : rec.status === 'running' ? 'accent' : 'danger'}
          >
            {runStates[rec.status] || rec.status} · {rec.durationMs} ms · 退出码 {rec.exitCode ?? '待返回'}
          </span>
        </span>
      </summary>
      {open && (
        <pre className="ops-pre" style={{ marginTop: 8 }}>
          {output}
        </pre>
      )}
    </details>
  );
}
