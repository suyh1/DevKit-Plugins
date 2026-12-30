import '../../../tool-ui/Operations.css';
import './surface.css';
import { useDraftEditor, type DraftSession } from '../../../sdk/workspace-draft';
import { useConfirmation } from 'devkit:v1/Confirmation';
import { useDirectoryDetail } from 'devkit:v1/useDirectoryDetail';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Copy, Pencil, Server, Play, Plus, RefreshCw, Search, TerminalSquare, Trash2 } from 'lucide-react';
import { MotionButton } from 'devkit:v1/Motion';
import { OpsEditor, EditorInput, EditorTextArea } from 'devkit:v1/OpsEditor';
import Skeleton from 'devkit:v1/Skeleton';
import { copyText } from 'devkit:v1/clipboard';
import { opsRequest } from 'devkit:v1/operations';

import {
  extractTemplateParams,
  parameterValue,
  protectedValue,
  selectedParam,
  templateParts,
  type Runbook,
  type RunbookParam,
} from './template';

// LAN HTTP has getRandomValues but does not expose randomUUID. Keep the
// server's UUID format so cancellation always addresses the original run.
function newRunId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

const stages = [
  ['parameters', '填写参数'],
  ['review', '核对主机执行内容'],
  ['result', '执行输出'],
] as const;
function Parameters({ items, values }: { items: RunbookParam[]; values: Record<string, string> }) {
  return (
    <dl>
      {items.map((p) => (
        <div key={p.name}>
          <dt>{p.label || p.name}</dt>
          <dd>{parameterValue(p, values[p.name])}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function RunbooksWorkspace({
  active,
  draftSession,
  canEdit = true,
  canRun = true,
}: {
  draftSession?: DraftSession;
  active: boolean;
  canEdit?: boolean;
  canRun?: boolean;
}) {
  const [items, setItems] = useState<Runbook[]>([]);
  const directory = useDirectoryDetail('手册列表');
  const [selectedId, setSelectedId] = useState('');
  const [filter, setFilter] = useState('');
  const [category, pickCategory] = useState('');
  const categories = [...new Set(items.map((row) => row.category))].filter(Boolean);
  const [activeParam, highlight] = useState('');
  const [editorParam, chooseParam] = useState('');
  const [inherited, link] = useState<Record<string, string>>({});
  const container = useRef<HTMLElement>(null);
  const selectAfterUpdate = useRef(false);

  const [values, setValues] = useState<Record<string, string>>({});
  const [execResult, setExecResult] = useState<{ exitCode: number; durationMs: number; output: string; cancelled?: boolean } | null>(
    null,
  );
  const [editing, setEditing] = useDraftEditor<Runbook>(draftSession, 'runbooks-v1', canEdit);
  useEffect(() => {
    if (!editing) {
      chooseParam('');
      link({});
    }
  }, [editing]);
  const [loading, setLoading] = useState(true);
  const confirm = useConfirmation();
  const [busy, setBusy] = useState(false);
  const [step, showStep] = useState<'parameters' | 'review' | 'result'>('parameters');
  const stepTitle = useRef<HTMLHeadingElement | null>(null);
  useEffect(() => {
    if (step !== 'parameters' || (directory.split?.['data-detail-open'] && window.matchMedia?.('(max-width:860px)').matches))
      stepTitle.current?.focus({ preventScroll: true });
    if (stepTitle.current) stepTitle.current.closest('.handbook-detail')?.scrollTo?.({ top: 0 });
  }, [step, selectedId, directory.split?.['data-detail-open']]);
  useEffect(() => {
    if (!selectAfterUpdate.current || editing) return;
    const node = container.current?.querySelector<HTMLButtonElement>('.handbook-directory [aria-current=true]');
    selectAfterUpdate.current = false;
    if (node) node.focus();
    else container.current?.querySelector<HTMLInputElement>('.ops-search input')?.focus();
  }, [items, editing]);
  function backToParameters() {
    showStep('parameters');
    const selected = container.current?.querySelector<HTMLElement>('.handbook-directory [aria-current=true]');
    if (selected?.getClientRects().length) selected.focus({ preventScroll: true });
  }
  const [runId, setRunId] = useState('');
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selection = useRef('');
  selection.current = selectedId;
  const [slots, setSlots] = useState('');
  const request = useRef(0);
  const load = useCallback(async () => {
    const token = ++request.current;
    setLoading(true);
    setNotice('');
    try {
      const res = await opsRequest<{ items: Runbook[]; activeRuns?: number; limit?: number }>('runbooks', 'get', {
        view: 'list',
        selected: selection.current,
      });
      if (request.current !== token) return;
      setSlots(res.limit ? '刷新时运行中 ' + res.activeRuns + ' / ' + res.limit : '');
      setItems(res.items);
      setSelectedId((prev) => (prev && res.items.some((i) => i.id === prev) ? prev : res.items[0]?.id || ''));
      setError('');
    } catch (e) {
      if (request.current === token) setError((e as Error).message);
    } finally {
      if (request.current === token) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);

  const current = items.find((i) => i.id === selectedId && i.template !== undefined);
  useEffect(() => {
    if (!active || loading || !selectedId || current) return;
    let live = true;
    void opsRequest<{ item: Runbook }>('runbooks', 'get', { view: 'detail', selected: selectedId })
      .then(({ item }) => {
        if (!live) return;
        setItems((old) => old.map((row) => (row.id === item.id ? item : row)));
        setError('');
      })
      .catch((error) => {
        if (live) setError(error.message);
      });
    return () => {
      live = false;
    };
  }, [selectedId, current, active, loading]);
  useEffect(() => {
    showStep('parameters');
    highlight('');
    if (!current) {
      setValues({});
      setExecResult(null);
      return;
    }
    setValues(Object.fromEntries(current.params.map((p) => [p.name, p.defaultValue])));
    setExecResult(null);
  }, [current?.id, current?.updatedAt, current?.revision]);

  const missing = current?.params.filter((p) => p.required && !values[p.name]?.trim()) ?? [];
  const visible = useMemo(() => {
    const term = filter.trim().toLowerCase();
    return items.filter(
      (i) =>
        (!category || category === i.category) &&
        (!term || [i.name, i.category, i.description].join(' ').toLowerCase().includes(term)),
    );
  }, [items, filter, category]);
  const placeholders = useMemo(() => extractTemplateParams(editing?.template || ''), [editing?.template]);
  const removed = editing?.params.filter((p) => !placeholders.includes(p.name)) || [];

  async function saveRunbook() {
    if (!editing) return;
    const detected = placeholders;
    const params = detected.map((name) => {
      const existing = editing.params.find((p) => p.name === name);
      return existing || { name, label: name, defaultValue: '', required: true };
    });
    const res = await opsRequest<{ items: Runbook[] }>('runbooks', 'upsert', { ...editing, params, view: 'list' });
    setItems(res.items);
    setFilter('');
    pickCategory('');
    selectAfterUpdate.current = true;
    setEditing(null);
    if (res.items[0]) setSelectedId(editing.id || res.items[0].id);
    setNotice('运维手册模板已保存。');
  }

  async function runOnHost() {
    if (!current || !canRun || busy) return;
    if (current.risk === 'high') {
      const ok = await confirm({
        title: `确认执行高风险运维脚本「${current.name}」？`,
        detail: (
          <div className="handbook-review handbook-warning">
            <strong>执行位置 · DevKit 主机</strong>
            <div>
              {current.name} · {current.category}
            </div>
            <Parameters items={current.params} values={values} />
          </div>
        ),
        confirm: '确认执行',
        cancel: '取消',
        context: '运维脚本库与参数化手册',
      });
      if (!ok) return;
    }
    let runId: string;
    try {
      runId = newRunId();
    } catch {
      setError('浏览器无法生成任务编号，脚本尚未提交。请换用支持安全随机数的浏览器。');
      return;
    }
    setExecResult(null);
    showStep('result');
    setRunId(runId);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await opsRequest<{ exitCode: number; durationMs: number; output: string; cancelled?: boolean }>(
        'runbooks',
        'run',
        { id: current.id, values, runId, revision: current.revision },
      );
      setExecResult(res);
      setNotice(res.cancelled ? '执行已停止。' : `执行结束（退出码 ${res.exitCode}，耗时 ${res.durationMs} ms）`);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : '未收到执行结果，请先核对主机状态。');
    } finally {
      setBusy(false);
      setRunId('');
      setStopping(false);
    }
  }

  async function stopRun() {
    setStopping(true);
    setError('');
    try {
      await opsRequest('runbooks', 'cancel-run', { runId });
    } catch (failure) {
      setError((failure as Error).message);
      setStopping(false);
    }
  }

  const riskBadge = (risk: Runbook['risk']) =>
    ({ low: { label: '低风险', tone: 'ok' }, medium: { label: '中风险', tone: 'warn' }, high: { label: '高风险', tone: 'danger' } })[
      risk
    ];

  async function removeItem(item: Runbook) {
    if (
      !(await confirm({
        title: '移除手册模板「' + item.name + '」？',
        detail: '移除模板及其 ' + item.params.length + ' 个参数定义，已有执行审计记录将保留。',
        confirm: '移除手册模板',
        cancel: '取消',
      }))
    )
      return;
    try {
      const r = await opsRequest<{ items: Runbook[] }>('runbooks', 'remove', { id: item.id, revision: item.revision, view: 'list' });
      setItems(r.items);
      const i = visible.findIndex((entry) => entry.id === item.id);
      setSelectedId(visible[i + 1]?.id || visible[i - 1]?.id || r.items[0]?.id || '');
      selectAfterUpdate.current = true;
      setNotice('');
      setError('');
      directory.reset();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section ref={container} data-plugin-panel="" data-fluid="" className="ops-workspace handbook-surface">
      <h1 className="sr-only">运维脚本库与参数化手册</h1>
      <header className="ops-toolbar">
        <div className="ops-row-actions">
          <BookOpen size={18} />
          <strong>手册目录</strong>
          <span className="ops-badge">{visible.length} 份</span>
        </div>
        {canEdit && (
          <MotionButton
            className="run-button"
            disabled={busy}
            onClick={() =>
              setEditing({
                id: '',
                name: '',
                category: '日常排障',
                risk: 'low',
                description: '',
                template: 'echo "检查服务 {{service}} 端口 {{port}}"',
                params: [],
                updatedAt: '',
              })
            }
          >
            <Plus size={14} />
            新建手册模板
          </MotionButton>
        )}
      </header>
      {error && (
        <div className="ops-banner-note" data-tone="error" role="alert">
          {error}
        </div>
      )}
      <div className="ops-split" {...directory.split}>
        <aside className="ops-card handbook-directory">
          <div className="handbook-search">
            <label className="ops-search">
              <Search size={14} />
              <input aria-label="筛选手册" placeholder="搜索模板或分类" value={filter} onChange={(e) => setFilter(e.target.value)} />
            </label>
            <select aria-label="手册分类" value={category} onChange={(e) => pickCategory(e.target.value)}>
              <option value="">全部分类</option>
              {categories.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
            <button className="icon-button" title="刷新" aria-label="刷新" onClick={() => void load()} disabled={busy}>
              <RefreshCw size={14} />
            </button>
          </div>
          {loading ? (
            <Skeleton kind="list" label="加载运维脚本库" />
          ) : visible.length ? (
            <div className="ops-list">
              {visible.map((item) => {
                const badge = riskBadge(item.risk);
                return (
                  <button
                    key={item.id}
                    className="ops-list-item"
                    disabled={busy}
                    aria-current={item.id === selectedId}
                    onClick={(e) => {
                      directory.open(e.currentTarget);
                      setNotice('');
                      setError('');
                      setSelectedId(item.id);
                      showStep('parameters');
                    }}
                  >
                    <span className="handbook-glyph" data-risk={item.risk}>
                      <TerminalSquare size={18} />
                    </span>
                    <span className="handbook-identity">
                      <strong>{item.name}</strong>
                      <small>
                        {item.category} · {item.paramCount ?? item.params.length} 个参数
                      </small>
                    </span>
                    <span className="ops-badge" data-tone={badge.tone}>
                      {badge.label}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="ops-empty">
              {filter.trim() || category ? (
                <>
                  没有匹配的模板。
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setFilter('');
                      pickCategory('');
                    }}
                  >
                    清除筛选
                  </button>
                </>
              ) : (
                '暂无运维脚本模板。'
              )}
            </div>
          )}
        </aside>

        <div className="ops-card handbook-detail">
          {!busy && directory.back}
          {!current && selectedId ? (
            error ? (
              <button className="secondary-button" onClick={() => void load()}>
                重新加载手册
              </button>
            ) : (
              <Skeleton kind="list" label="加载手册内容" />
            )
          ) : !current ? (
            <div className="ops-empty">
              {canEdit ? '新建手册模板后，可填写参数并预览命令。' : '主机添加手册后，可在这里查看模板与命令预览。'}
            </div>
          ) : (
            <>
              <div className="ops-toolbar handbook-title">
                <div className="ops-row-actions">
                  <strong>{current.name}</strong> <span className="ops-badge">{current.category}</span>{' '}
                  <span className="ops-badge" data-tone={riskBadge(current.risk).tone}>
                    {riskBadge(current.risk).label}
                  </span>
                </div>
                <div className="ops-row-actions">
                  {canEdit && !busy && step === 'parameters' && (
                    <button className="secondary-button" onClick={() => setEditing({ ...current })}>
                      <Pencil size={14} />
                      编辑模板
                    </button>
                  )}
                  {canEdit && !busy && step === 'parameters' && (
                    <button className="text-button" onClick={() => void removeItem(current)}>
                      <Trash2 size={14} />
                      移除手册模板
                    </button>
                  )}
                </div>
              </div>
              {current.description && <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>{current.description}</p>}

              <div className="ops-toolbar handbook-progress">
                <h2 ref={stepTitle} tabIndex={-1}>
                  {stages.find((s) => s[0] === step)?.[1]}
                </h2>
                <ol>
                  {stages.map(([value, label]) => (
                    <li key={value} aria-current={step === value ? 'step' : undefined}>
                      {label}
                    </li>
                  ))}
                </ol>
                {step !== 'parameters' && !busy && (
                  <button className="secondary-button" onClick={backToParameters}>
                    返回填写
                  </button>
                )}
              </div>
              {notice && (
                <div className="ops-banner-note" role="status">
                  {notice}
                </div>
              )}
              {step === 'parameters' && current.params.length > 0 && (
                <div className="ops-form-grid handbook-parameters">
                  {current.params.map((p) => (
                    <label key={p.name} className="ops-field" data-highlight={activeParam === p.name}>
                      <span>
                        {p.label} <code>{p.name}</code> <small>{p.required ? '必填' : '可选'}</small>
                      </span>
                      <input
                        type={protectedValue(p) ? 'password' : 'text'}
                        autoComplete="off"
                        onFocus={() => highlight(p.name)}
                        required={p.required}
                        aria-invalid={(p.required && !values[p.name]?.trim()) || undefined}
                        value={values[p.name] ?? ''}
                        onChange={(e) => setValues((old) => ({ ...old, [p.name]: e.target.value }))}
                      />
                    </label>
                  ))}
                </div>
              )}

              {step === 'review' && (
                <section className="handbook-review">
                  <b>执行位置 · DevKit 主机</b>
                  <Parameters items={current.params} values={values} />
                </section>
              )}
              {step !== 'result' && (
                <>
                  <div className="handbook-source">
                    <div className="ops-row-actions">
                      <strong>脚本模板</strong>
                      <MotionButton
                        className="text-button"
                        variant="copy"
                        onClick={() =>
                          void copyText(current.template)
                            .then(() => setNotice('脚本模板已复制。'))
                            .catch((e) => setError((e as Error).message))
                        }
                      >
                        <Copy size={14} />
                        复制模板
                      </MotionButton>
                    </div>
                    <pre className="ops-pre">
                      {templateParts(current.template).map((part) =>
                        part.name ? (
                          <mark data-highlight={activeParam === part.name} key={part.start}>
                            {part.text}
                          </mark>
                        ) : (
                          part.text
                        ),
                      )}
                    </pre>
                    <small>保留模板原文，执行时由主机绑定参数值。</small>
                  </div>
                  <footer className="ops-toolbar handbook-actions">
                    <div className="ops-row-actions">
                      <Server size={18} />
                      <div>
                        <strong>执行位置 · DevKit 主机</strong>
                        <small>
                          {missing.length
                            ? '待填参数 · ' + missing.map((p) => p.label || p.name).join('、')
                            : '已填写 ' + current.params.filter((p) => values[p.name]).length + ' 个参数'}
                          {slots ? ' · ' + slots : ''}
                        </small>
                      </div>
                    </div>
                    {step === 'parameters' ? (
                      <button className="run-button" disabled={!!missing.length} onClick={() => showStep('review')}>
                        核对执行内容
                      </button>
                    ) : canRun ? (
                      <MotionButton className="run-button" busy={busy} disabled={!!missing.length} onClick={() => void runOnHost()}>
                        <Play size={14} />
                        在主机执行
                      </MotionButton>
                    ) : (
                      <span>无执行权限</span>
                    )}
                  </footer>
                </>
              )}
              {step === 'result' && busy && (
                <div className="ops-toolbar handbook-actions">
                  <p role="status">DevKit 主机执行中，任务结束后显示输出。</p>
                  {runId && canRun && (
                    <button className="run-button" disabled={stopping} onClick={() => void stopRun()}>
                      {stopping ? '正在停止…' : '停止执行'}
                    </button>
                  )}
                </div>
              )}
              {step === 'result' && execResult && (
                <div className="ops-card" style={{ background: 'var(--soft)' }}>
                  <div className="ops-toolbar">
                    <strong>{current.name} · 执行输出</strong>
                    <span className="ops-badge" data-tone={execResult.exitCode === 0 ? 'ok' : 'danger'}>
                      exit {execResult.exitCode} · {execResult.durationMs} ms
                    </span>
                  </div>
                  <pre className="ops-pre">{execResult.output || '(无输出)'}</pre>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {editing && (
        <OpsEditor
          title={editing.id ? '编辑运维手册模板' : '新建运维手册模板'}
          draft={editing}
          save={saveRunbook}
          saveLabel="保存模板"
          close={() => setEditing(null)}
          wide
        >
          {!editing.id && <p>团队共享排障脚本与巡检命令，使用 {'{{参数}}'} 自动生成参数表单并支持授权执行留痕</p>}
          <div className="ops-form-grid handbook-editor">
            <EditorInput
              label="模板名称"
              name="name"
              required
              data-required="请填写模板名称。"
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
            <label className="ops-field">
              分类
              <input value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} />
            </label>
            <label className="ops-field">
              风险等级
              <select value={editing.risk} onChange={(e) => setEditing({ ...editing, risk: e.target.value as Runbook['risk'] })}>
                <option value="low">低风险（只读巡检）</option>
                <option value="medium">中风险（配置重载）</option>
                <option value="high">高风险（变更/清理）</option>
              </select>
            </label>
            <label className="ops-field">
              用途说明
              <input value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
            </label>
            <EditorTextArea
              label="命令/脚本模板（使用 {{变量名}} 自动生成参数输入框）"
              full
              name="template"
              required
              data-required="请填写命令或脚本模板。"
              className="handbook-script"
              rows={Math.min(10, Math.max(3, editing.template.split('\n').length))}
              onSelect={(e) => {
                const el = e.currentTarget;
                chooseParam(selectedParam(el.value, el.selectionStart, el.selectionEnd));
              }}
              value={editing.template}
              onChange={(e) => setEditing({ ...editing, template: e.target.value })}
            />
            {removed.length > 0 && (
              <small className="ops-field full">
                保存将移除参数 {removed.map((p) => p.name).join('、')}。如果只是改名，可在新参数上沿用原设置。
              </small>
            )}
            {placeholders.map((name) => {
              const parameter = editing.params.find((item) => item.name === name) ?? {
                name,
                label: name,
                defaultValue: '',
                required: true,
              };
              const patch = (change: Partial<RunbookParam>) =>
                setEditing({
                  ...editing,
                  params: [...editing.params.filter((item) => item.name !== name), { ...parameter, ...change }],
                });
              return (
                <fieldset
                  key={name}
                  className="ops-field full"
                  data-highlight={name === editorParam}
                  onFocus={() => chooseParam(name)}
                >
                  <legend>
                    {name} ·{' '}
                    {inherited[name]
                      ? '沿用 ' + inherited[name]
                      : current?.id === editing.id && current?.params.some((p) => p.name === name)
                        ? '原参数'
                        : '新参数'}
                  </legend>
                  {removed.length > 0 && (
                    <label>
                      沿用参数设置
                      <select
                        value={inherited[name] || ''}
                        onChange={(event) => {
                          const prior = removed.find((p) => p.name === event.target.value);
                          link((old) => ({ ...old, [name]: event.target.value }));
                          patch(prior ? { ...prior, name } : { name, label: name, defaultValue: '', required: true });
                        }}
                      >
                        <option value="">使用新参数</option>
                        {removed.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    显示名称
                    <input value={parameter.label} onChange={(event) => patch({ label: event.target.value })} />
                  </label>
                  <label>
                    默认值
                    <input
                      type={protectedValue(parameter) ? 'password' : 'text'}
                      autoComplete="off"
                      value={parameter.defaultValue}
                      onChange={(event) => patch({ defaultValue: event.target.value })}
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={parameter.required}
                      onChange={(event) => patch({ required: event.target.checked })}
                    />
                    必填
                  </label>
                </fieldset>
              );
            })}
          </div>
        </OpsEditor>
      )}
    </section>
  );
}
