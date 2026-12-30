import { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, FolderOpen, ArrowRight, RotateCcw, Download, RefreshCw, AlertTriangle } from 'lucide-react';
import HostPathPicker, { type RemoteDirectory } from 'devkit:v1/HostPathPicker';
import { remoteAccess } from 'devkit:v1/remote';
import { isOpsDesktop, opsRequest } from 'devkit:v1/operations';
import { useBeforeUnload, useConfirmation } from 'devkit:v1/Confirmation';
import { FileText, History as HistoryIcon } from 'lucide-react';
import { useWorkspaceResource } from 'devkit:v1/navigation';
import { namesFor } from '../names.mjs';
import WorkspaceMenu from '../../../tool-ui/WorkspaceMenu';
import Skeleton from 'devkit:v1/Skeleton';
import './batch-rename.css';

type Status = 'ready' | 'blocked' | 'pending' | 'done' | 'skipped' | 'uncertain';
type Row = { id: number; from: string; to?: string; status: Status; reason: string };
type History = { id: string; at: number };
type Directory = { grant: string; root: string; notice: string; rows: Row[]; history: History[] };
type Stage = { rows: Row[]; mode: 'rename' | 'undo' };
type Preview = Stage & { plan: string };
type Receipt = Stage & { record: string; at: number; complete: boolean; message?: string; history?: History[] };
type Progress = { done: number; total: number; stopped: boolean };
const statusLabel: Record<Status, string> = {
  ready: '可选',
  blocked: '排除',
  done: '成功',
  pending: '未处理',
  skipped: '跳过',
  uncertain: '待核实',
};
const pageSize = 40;
const ready = (rows: Row[]) => rows.filter((r) => r.status === 'ready').map((r) => r.id);
const when = (at: number) => new Date(at).toLocaleString();
const fields = [
  ['find', '查找文字', '例如 照片'],
  ['replace', '替换为', '留空删除匹配文字'],
  ['start', '编号起点', '留空不编号'],
  ['width', '最少位数', '1–8'],
] as const;
const defaults = { find: '', replace: '', start: '1', width: '3' };
const freshFilter = { query: '', scope: 'all', page: 0 };

export default function BatchRename({ portal }: { portal?: boolean }) {
  const remote = portal || !isOpsDesktop();
  const access = remote ? remoteAccess() : null;
  if (remote && (access?.remoteAdmin !== true || access.services?.['batch-rename']?.edit !== true))
    return (
      <section className="br-local">
        <h1>本机文件批量改名</h1>
        <p>需要完整远程管理和本栏目的改名权限。也可以在 DevKit 桌面端操作。</p>
      </section>
    );
  return <LocalFiles remote={remote} />;
}

function LocalFiles({ remote }: { remote: boolean }) {
  const [picker, setPicker] = useState(false);
  const confirm = useConfirmation();
  const [dir, setDir] = useState<Directory>();
  const [preview, setPreview] = useState<Preview>();
  const [receipt, setReceipt] = useState<Receipt>();
  const [record, setRecord] = useState('');
  const [options, setOptions] = useState(defaults);
  const lastStart = useRef('1');
  const receipts = useWorkspaceResource('batch-rename') === 'receipts';
  const [historyOpen, showHistory] = useState(receipts);
  useEffect(() => { if (receipts) showHistory(true); }, [receipts]);
  const heading = useRef<HTMLHeadingElement>(null);
  const restore = useRef<{ scroll: number; target: HTMLElement | null }>(undefined);
  const [selected, setSelected] = useState(new Set<number>());
  const [filter, setFilter] = useState(freshFilter);
  const source = useRef({ selected, filter, scroll: 0 });
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState<Progress>();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const running = busy === 'apply';
  const locked = !!busy;
  const editing = !preview && !receipt;
  const stage = preview ?? receipt;
  const undo = stage?.mode === 'undo';
  const action = undo ? '撤回' : '改名';
  const draft = useMemo(() => {
    if (stage || !dir) return { rows: stage?.rows ?? [], error: '', example: undefined };
    const chosen = dir.rows.filter((row) => row.status === 'ready' && selected.has(row.id));
    const example = chosen[0] ?? dir.rows.find((row) => row.status === 'ready');
    const errorResult = (message: string) => ({ rows: dir.rows, example: undefined, error: message });
    if (!example) return errorResult('');
    try {
      // Follow the exact source order and name rules used by the service. Filtering
      // and paging must not alter numbering. A checked plan uses its frozen rows.
      const targets = namesFor(
        (chosen.length ? chosen : [example]).map((r) => r.from),
        options,
      );
      const byId = new Map(chosen.map((row, i) => [row.id, targets[i]]));
      return {
        rows: dir.rows.map((r) => (byId.has(r.id) ? { ...r, to: byId.get(r.id) } : r)),
        example: { from: example.from, to: targets[0] },
        error: '',
      };
    } catch (e) {
      return errorResult((e as Error).message);
    }
  }, [stage, dir, selected, options]);
  const { rows, example } = draft;
  const term = filter.query.toLowerCase();
  const filtered = useMemo(
    () =>
      rows.filter(
        (row) =>
          (filter.scope === 'all' ||
            filter.scope === row.status ||
            (filter.scope === 'selected' && selected.has(row.id))) &&
          (!term || row.from.toLowerCase().includes(term) || row.to?.toLowerCase().includes(term)),
      ),
    [term, rows, selected, filter.scope],
  );
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(pages - 1, filter.page);
  const visible = filtered.slice(page * pageSize, (page + 1) * pageSize);
  const totals = useMemo(() => {
    const counts = { ready: 0, blocked: 0, pending: 0, done: 0, skipped: 0, uncertain: 0 };
    for (const row of rows) counts[row.status]++;
    return counts;
  }, [rows]);
  const count = (status: Status) => totals[status];
  const blocked = count('blocked');

  const ids = useMemo(() => [...selected], [selected]);
  const current = record || dir?.history[0]?.id;
  useBeforeUnload(running);
  useEffect(() => {
    list.current?.scrollTo(0, 0);
  }, [page, filter.query, filter.scope, stage, dir?.grant]);
  useEffect(() => {
    if (locked || !restore.current) return;
    const target = restore.current;
    restore.current = undefined;
    const node = target.target?.isConnected ? target.target : heading.current;
    node?.focus();
    if (list.current && target.scroll >= 0) list.current.scrollTop = target.scroll;
  });
  function focusStage(scroll = 0) {
    restore.current = { scroll, target: null };
  }
  useEffect(() => {
    if (!running || !dir) return;
    let live = true,
      reading = false;
    const timer = setInterval(() => {
      if (reading || document.hidden) return;
      reading = true;
      void opsRequest<Progress | null>('batch-rename', 'progress', { grant: dir.grant })
        .then((value) => {
          if (live && value) setProgress(value);
        })
        .catch(() => {})
        .finally(() => {
          reading = false;
        });
    }, 400);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [running, dir]);
  function request<T>(action: string, input: object = {}) {
    return opsRequest<T>('batch-rename', action, { grant: dir?.grant, ...input });
  }
  function problem(reason: unknown) {
    setError(reason instanceof Error ? reason.message : '操作失败，请重新选择目录或刷新后重试。');
  }
  async function run(label: string, task: () => Promise<void>) {
    if (locked) return;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement) restore.current = { scroll: -1, target: focused };
    setBusy(label);
    setNotice('');
    setError('');
    try {
      await task();
    } catch (reason) {
      problem(reason);
    } finally {
      setBusy('');
    }
  }
  function reset(next?: Directory) {
    focusStage();
    showHistory(receipts);
    setDir(next);
    setPreview(undefined);
    setReceipt(undefined);
    setRecord('');
    setFilter(freshFilter);
    setSelected(new Set());
    setProgress(undefined);
  }
  function folder(what: 'choose' | 'refresh' | 'release', directory?: string) {
    if (remote && what === 'choose' && !directory) { setPicker(true); return; }
    return run(what, async () => {
      if (what === 'release') {
        await request(what);
        reset();
        return;
      }
      const next = await request<Directory | null>(what, {directory});
      if (next) reset(next);
    });
  }
  function select(ids: number[], checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const id of ids)
        if (checked) next.add(id);
        else next.delete(id);
      return next;
    });
  }
  function review(what: 'preview' | 'undo' | 'retry') {
    return run(what, async () => {
      const next = await request<Preview>(what, what === 'preview' ? { ids, options } : { record: receipt?.record });
      if (what === 'preview') source.current = { selected, filter, scroll: list.current?.scrollTop ?? 0 };
      focusStage();
      showHistory(false);
      setPreview(next);
      setFilter(freshFilter);
      setSelected(new Set(ready(next.rows)));
    });
  }
  function back() {
    focusStage(receipt ? 0 : source.current.scroll);
    setPreview(undefined);
    setNotice('');
    setError('');
    setSelected(receipt ? new Set() : source.current.selected);
    setFilter(receipt ? freshFilter : source.current.filter);
  }
  function report(next: Receipt) {
    if (next.history && dir) setDir({ ...dir, history: next.history });
    focusStage();
    showHistory(false);
    setReceipt(next);
    setRecord(next.record);
    setPreview(undefined);
    setSelected(new Set());
    setFilter(freshFilter);
    setProgress(undefined);
    setNotice(next.message ?? '');
  }
  function apply() {
    if (!preview || !dir || !ids.length) return;
    const first = preview.rows.find((row) => selected.has(row.id))!;
    const plan = preview.plan;
    return run('confirm', async () => {
      const accepted = await confirm({
        context: '本机文件批量' + action,
        title: action + ' ' + ids.length + ' 个文件？',
        detail: (
          <>
            <strong>
              仅{action}本次勾选的 {ids.length} 项
            </strong>
            （跨所有页）。排除 {blocked} 项，另有 {rows.length - blocked - ids.length} 项未勾选。
            <span className="br-confirm">
              <FolderOpen size={15} /> <bdi>{dir.root}</bdi>
            </span>
            <span className="br-confirm">
              <span>
                {undo ? '当前名' : '原名'}　<bdi>{first.from}</bdi>
              </span>
              <span>
                {undo ? '恢复为' : '改为'}　<bdi>{first.to}</bdi>
              </span>
            </span>
            逐项复查，不覆盖已有文件。回执将保存在本机配置中，包含完整路径和处理结果。
          </>
        ),
        cancel: '返回核对',
        confirm: '确认' + action,
      });
      if (!accepted) return;
      setBusy('apply');
      setProgress({ done: 0, total: ids.length, stopped: false });
      report(await request<Receipt>('apply', { plan, ids }));
    });
  }
  function save(which: 'preview' | 'receipt', recordId = current) {
    return run('export', async () => {
      const path = await request<string | { name: string; text: string } | null>(
        'export',
        which === 'preview' ? { plan: preview?.plan } : { record: recordId },
      );
      if (path && typeof path !== 'string') {
        const link = document.createElement('a');
        link.download = path.name;
        link.href = URL.createObjectURL(new Blob([path.text], { type: 'application/octet-stream' }));
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        setNotice('已交给浏览器下载 ' + path.name);
      } else if (path) setNotice('清单已保存到 ' + path);
    });
  }

  const allReady = ready(visible),
    matching = ready(filtered);
  const checked = allReady.filter((id) => selected.has(id)).length;
  const partial = checked > 0 && checked < allReady.length;
  const markable = editing || !!preview;
  const title = !dir ? '选择要整理的目录' : preview ? '核对' + action + '清单' : receipt ? action + '回执' : '改名规则';
  const stageHeading = (
    <h2 tabIndex={-1} ref={heading}>
      {title}
    </h2>
  );
  function option(index: number) {
    const [key, label, hint] = fields[index];
    return (
      <label>
        {label}
        <input
          value={options[key]}
          disabled={locked || (key === 'width' && !options.start)}
          placeholder={hint}
          maxLength={key === 'width' ? 1 : key === 'start' ? 8 : 255}
          inputMode={key === 'width' || key === 'start' ? 'numeric' : 'text'}
          onChange={(e) => {
            if (key === 'start' && e.target.value) lastStart.current = e.target.value;
            setOptions({ ...options, [key]: e.target.value });
          }}
        />
      </label>
    );
  }
  const resetRule = () => {
    lastStart.current = defaults.start;
    setOptions(defaults);
  };
  return (
    <section className="br-local" aria-label="本机文件批量改名">
      <h1 className="sr-only">本机文件批量改名</h1>
      {picker && <HostPathPicker name="共享主机" kind="directory" purpose="要整理的目录"
        request={directory => opsRequest<RemoteDirectory>('batch-rename', 'browse-host-path', {directory, kind:'directory'})}
        close={() => setPicker(false)} select={path => { setPicker(false); void folder('choose',path); }} />}
      <header className="br-start" data-empty={!dir}>
        <FolderOpen size={19} />
        <div className="br-main">
          {dir ? (
            <details className="br-path">
              <summary title={dir.root}>
                <bdi>{dir.root}</bdi>
              </summary>
              <code>{dir.root}</code>
            </details>
          ) : (
            <>
              {stageHeading}
              {receipts && <p>选择上次改名的原目录，核对本目录回执后再预览撤回。不会自动改名。</p>}
              <p>只读取所选目录当前层的名称与文件信息，最多 2,000 项。跳过子目录和链接，确认前不会改名。</p>
            </>
          )}
        </div>
        <button className={dir ? 'br-link' : 'br-primary'} disabled={locked} onClick={() => folder('choose')}>
          {dir ? '更换目录' : remote ? '选择共享主机目录' : '选择目录'}
        </button>
        {dir && (
          <div className="br-tools">
            <small>仅当前层 · {dir.rows.length} 项</small>
            {!preview && !!dir.history.length && (
              <button
                className="br-link"
                aria-expanded={historyOpen}
                disabled={locked}
                onClick={() => showHistory(!historyOpen)}
              >
                <HistoryIcon size={16} />
                本目录回执 · {dir.history.length}
              </button>
            )}
            <button disabled={locked} className="br-link" onClick={() => folder('refresh')}>
              <RefreshCw size={15} />
              {editing ? '刷新清单' : '重新选择文件'}
            </button>
            <WorkspaceMenu
              label="目录操作"
              disabled={locked}
              items={[{ label: '解除授权', run: () => void folder('release') }]}
            />
          </div>
        )}
      </header>
      {busy === 'choose' && <Skeleton kind="list" label="正在核对目录和文件身份" />}
      {receipts && dir && !dir.history.length && (
        <p role="status" className="br-notice">本目录没有可用回执。请在原操作的电脑上选择当时改名的目录。</p>
      )}
      {dir?.notice && (
        <p className="br-warning">
          <AlertTriangle size={16} />
          {dir.notice}
        </p>
      )}
      {error && (
        <p role="alert" className="br-warning">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="br-notice">
          {notice}
        </p>
      )}
      {dir && (
        <>
          {historyOpen && !preview && !!dir.history.length && (
            <div className="br-history br-card">
              <label>
                选择本目录回执
                <select value={current} disabled={locked} onChange={(e) => setRecord(e.target.value)}>
                  {dir.history.map((h, i) => (
                    <option key={h.id} value={h.id}>
                      {when(h.at)} · 第 {dir.history.length - i} 批
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={locked}
                onClick={() => run('record', async () => report(await request<Receipt>('record', { record: current })))}
              >
                查看回执
              </button>
              <button disabled={locked} onClick={() => save('receipt')}>
                <Download size={15} />
                导出所选回执
              </button>
              <p>
                JSONL 包含完整路径、文件身份和处理结果，仅另存为新文件。
                {receipt && '下方显示 ' + when(receipt.at) + ' 的操作。'}
              </p>
            </div>
          )}
          <div className="br-grid">
            <aside className="br-card br-rules">
              <div className="br-tools">
                {stageHeading}
                {editing && (
                  <button className="br-link" disabled={locked} onClick={resetRule}>
                    <RotateCcw size={15} />
                    重置
                  </button>
                )}
              </div>
              {editing ? (
                <>
                  <div className="br-replace">
                    {option(0)}
                    {option(1)}
                  </div>
                  <div className="br-sequence">
                    <label>
                      添加编号
                      <input
                        type="checkbox"
                        role="switch"
                        checked={!!options.start}
                        disabled={locked}
                        onChange={(e) => setOptions({ ...options, start: e.target.checked ? lastStart.current : '' })}
                      />
                    </label>
                    <div>
                      {option(2)}
                      {option(3)}
                    </div>
                    <p>按原名排序，区分大小写替换全部匹配文字。起点留空时不编号。</p>
                  </div>
                  {draft.error ? (
                    <p role="alert" className="br-warning">
                      {draft.error}
                    </p>
                  ) : (
                    example && (
                      <div className="br-example">
                        <small>改名示例</small>
                        <bdi>{example.from}</bdi>
                        <bdi>
                          <ArrowRight size={14} />
                          <NameChange from={example.from} to={example.to} />
                        </bdi>
                      </div>
                    )
                  )}
                </>
              ) : preview ? (
                <div className="br-check">
                  <strong>
                    {ids.length} 项已选 · 排除 {blocked} 项
                  </strong>
                  <p>预演锁定 10 分钟。取消勾选不会改变其他文件的编号。</p>
                  {undo && <p>仅恢复本次勾选且仍能核实文件身份的成功项。</p>}
                  <button disabled={locked} onClick={back}>
                    {receipt ? '返回回执' : '修改规则'}
                  </button>
                  <button disabled={locked} onClick={() => save('preview')}>
                    <Download size={15} />
                    导出全部预演
                  </button>
                  <p>JSON 包含完整目录和本次 {rows.length} 个候选项，仅另存为新文件。</p>
                </div>
              ) : (
                receipt && (
                  <div className="br-check">
                    <small>{when(receipt.at)}</small>
                    <strong>
                      <CheckCircle2 size={16} />
                      成功 {count('done')} 项
                    </strong>
                    <span>
                      待核实 {count('uncertain')} · 跳过 {count('skipped')} · 未处理 {count('pending')}
                    </span>
                    {(!receipt.complete || !!count('uncertain')) && (
                      <p className="br-warning">
                        本批未全部核实。请手动核对待核实项的新旧名称，这些项不会自动重试或撤回。
                      </p>
                    )}
                    {!!count('done') && !undo && (
                      <button disabled={locked} onClick={() => review('undo')}>
                        <RotateCcw size={15} />
                        预演撤回
                      </button>
                    )}
                    {!!(count('skipped') + count('pending')) && (
                      <button disabled={locked} onClick={() => review('retry')}>
                        重新核对未完成项
                      </button>
                    )}
                    <button disabled={locked} onClick={() => save('receipt', receipt.record)}>
                      <Download size={15} />
                      导出本次回执
                    </button>
                    <p>本机 JSONL 包含完整路径、文件身份和本次 {rows.length} 项结果，仅另存为新文件。</p>
                  </div>
                )
              )}
            </aside>
            <section className="br-card br-results" aria-label="文件核对">
              {!!rows.length ? (
                <>
                  <div className="br-tools br-filter">
                    <input
                      type="search"
                      aria-label="筛选文件名"
                      value={filter.query}
                      disabled={locked}
                      placeholder="按文件名筛选"
                      onChange={(e) => setFilter({ ...filter, page: 0, query: e.target.value })}
                    />
                    <select
                      aria-label="按状态筛选"
                      value={filter.scope}
                      disabled={locked}
                      onChange={(e) => setFilter({ ...filter, page: 0, scope: e.target.value })}
                    >
                      <option value="all">全部状态</option>
                      {markable && <option value="selected">仅已选</option>}
                      {(Object.keys(statusLabel) as Status[])
                        .filter((s) => count(s))
                        .map((s) => (
                          <option key={s} value={s}>
                            {statusLabel[s]} · {count(s)}
                          </option>
                        ))}
                    </select>
                    {markable && (
                      <>
                        <WorkspaceMenu
                          label="选择范围"
                          title={'跨页已选 ' + ids.length + ' 项'}
                          disabled={locked}
                          items={[
                            { label: '选本页可选项', disabled: !allReady.length, run: () => select(allReady, true) },
                            {
                              label: '选筛选结果 ' + matching.length + ' 项',
                              disabled: !matching.length,
                              run: () => select(matching, true),
                            },
                            { label: '取消本页选择', disabled: !checked, run: () => select(allReady, false) },
                          ]}
                        />
                        <button
                          className="br-link"
                          disabled={locked || !ids.length}
                          onClick={() => setSelected(new Set())}
                        >
                          清空全部已选
                        </button>
                      </>
                    )}
                    {pages > 1 && (
                      <div className="br-pager">
                        <button disabled={!page || locked} onClick={() => setFilter({ ...filter, page: page - 1 })}>
                          上一页
                        </button>
                        <span>
                          {page + 1} / {pages}
                        </span>
                        <button
                          disabled={page + 1 >= pages || locked}
                          onClick={() => setFilter({ ...filter, page: page + 1 })}
                        >
                          下一页
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="br-list" ref={list} aria-label="文件清单" role="region" tabIndex={0}>
                    <div className="br-columns">
                      <span>
                        {markable && (
                          <input
                            type="checkbox"
                            checked={!!allReady.length && checked === allReady.length}
                            ref={(e) => {
                              if (e) e.indeterminate = partial;
                            }}
                            aria-label="选择本页可选项"
                            disabled={locked || !allReady.length}
                            onChange={(e) => select(allReady, e.target.checked)}
                          />
                        )}
                      </span>
                      <span>{undo ? '当前名' : '原文件名'}</span>
                      <span>{undo ? '恢复为' : receipt && !preview ? '目标名' : '预计名称'}</span>
                      <span>检查</span>
                    </div>
                    {!visible.length && <p>没有符合条件的文件，请调整筛选。</p>}
                    {visible.map((row) => (
                      <label key={row.id} className="br-row" data-state={row.status}>
                        <span>
                          {row.status === 'ready' && (
                            <input
                              type="checkbox"
                              disabled={locked}
                              checked={selected.has(row.id)}
                              onChange={(e) => select([row.id], e.target.checked)}
                              aria-label={'选中 ' + row.from}
                            />
                          )}
                        </span>
                        <bdi>
                          <FileText size={15} />
                          {row.from}
                        </bdi>
                        <bdi>
                          {row.to !== undefined ? (
                            <NameChange from={row.from} to={row.to} />
                          ) : row.status === 'blocked' ? (
                            '已排除'
                          ) : selected.has(row.id) ? (
                            '待更正规则'
                          ) : (
                            '未勾选'
                          )}
                        </bdi>
                        <small>{row.reason || statusLabel[row.status]}</small>
                      </label>
                    ))}
                  </div>
                  <footer className="br-actions">
                    <span aria-live="polite">
                      {filter.query || filter.scope !== 'all' ? '筛选到 ' + filtered.length + ' 项 · ' : ''}共{' '}
                      {rows.length} 项{markable && ' · 跨页已选 ' + ids.length + ' 项'}
                    </span>
                    {editing ? (
                      <button
                        className="br-primary"
                        disabled={locked || !ids.length || !!draft.error}
                        onClick={() => review('preview')}
                      >
                        <ArrowRight size={15} />
                        预演 {ids.length} 项
                      </button>
                    ) : preview ? (
                      running ? (
                        <>
                          <strong role="status">
                            {progress?.stopped ? '正在停止' : '正在' + action} · {progress?.done ?? 0} / {ids.length}
                          </strong>
                          <button
                            disabled={progress?.stopped}
                            onClick={() => request<Progress>('stop').then(setProgress).catch(problem)}
                          >
                            停止后续操作
                          </button>
                        </>
                      ) : (
                        <button className="br-primary" disabled={locked || !!dir.notice || !ids.length} onClick={apply}>
                          {action} {ids.length} 项
                        </button>
                      )
                    ) : (
                      <button disabled={locked} onClick={() => folder('refresh')}>
                        返回文件清单
                      </button>
                    )}
                  </footer>
                </>
              ) : (
                <p className="br-empty">此目录为空。可添加文件后刷新，或更换目录。</p>
              )}
            </section>
          </div>
        </>
      )}
    </section>
  );
}

function NameChange({ from, to }: { from: string; to: string }) {
  if (!to) return <>（空名称）</>;
  // Work with whole Unicode characters so the emphasis never splits a surrogate pair.
  const a = Array.from(from),
    b = Array.from(to);
  let start = 0,
    end = 0;
  while (start < a.length && a[start] === b[start]) start++;
  while (end < Math.min(a.length, b.length) - start && a[a.length - end - 1] === b[b.length - end - 1]) end++;
  const limit = b.length - end;
  return (
    <>
      {b.slice(0, start).join('')}
      <mark>{b.slice(start, limit).join('')}</mark>
      {b.slice(limit).join('')}
    </>
  );
}
