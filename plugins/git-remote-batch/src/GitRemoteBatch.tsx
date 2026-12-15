import { useEffect, useRef, useState } from 'react';
import { FolderOpen, GitBranch, History } from 'lucide-react';
import { opsRequest } from 'devkit:v1/operations';
import { useConfirmation } from 'devkit:v1/Confirmation';
import { useInputSeed, type InputSeed } from 'devkit:v1/useInputSeed';
import Skeleton from 'devkit:v1/Skeleton';
import './workspace.css';

const modes = {
  prefix: '地址前缀替换',
  host: '域名或 IP 替换',
  group: '组织路径替换',
  protocol: '协议转换',
  template: '自定义模板',
};
type Mode = keyof typeof modes;
const examples: Record<Mode, string[]> = {
  prefix: ['https://old.example.com/team/', 'git@new.example.com:group/'],
  host: ['old.example.com', 'new.example.com'],
  group: ['team/subgroup', 'newteam/subgroup'],
  protocol: ['https', 'ssh'],
  template: ['https://old.example.com/team/', 'git@new.example.com:group/{path}'],
};
type Rule = {
  root: string;
  name: string;
  remote: string;
  recursive: boolean;
  mode: Mode;
  from: string;
  to: string;
};
const empty: Rule = {
  root: '',
  name: '',
  remote: '',
  recursive: true,
  mode: 'prefix',
  from: '',
  to: '',
};
type Row = {
  relative: string;
  remote?: string;
  old?: string;
  next?: string;
  push?: string;
  reason?: string;
  state?: string;
};
type Batch = {
  id: string;
  actor: string;
  time: number;
  total: number;
  done: number;
  pending: number;
  undo: boolean;
  root: string;
  remote: string;
};
type Info = {
  roots: { name: string; id: string }[];
  targets: string[];
  rules: Rule[];
  history: Batch[];
};
type Result = {
  id?: string;
  root?: string;
  remote?: string;
  rows: Row[];
  undo?: boolean;
  remotes?: string[];
  ignored?: number;
  skipped?: number;
  time?: number;
  retry?: boolean;
};
type Props = {
  active: boolean;
  portal?: boolean;
  canModify?: boolean;
  canUndo?: boolean;
  seed?: InputSeed;
  visitor?: string;
};
const request = <T,>(action: string, input?: unknown) => opsRequest<T>('git-remote-batch', action, input);
const states: Record<string, string> = {
  waiting: '未执行',
  pending: '待核对',
  uncertain: '请核对',
  done: '成功',
  failed: '失败',
};
const usable = (r: Row) => !!r.next && !r.reason && !r.state;
const rowKey = (row: Row) => JSON.stringify([row.relative, row.remote]);
const pageSize = 30;

export default function GitRemoteBatch({
  active,
  portal = false,
  canModify = !portal,
  canUndo = !portal,
  visitor,
  seed,
}: Props) {
  const [info, setInfo] = useState<Info>(),
    [rule, setRule] = useState(empty),
    [targets, setTargets] = useState('');
  const [result, setResult] = useState<Result>(),
    [selected, setSelected] = useState(new Set<string>());
  const [filter, setFilter] = useState(''),
    [status, setStatus] = useState(''),
    [page, setPage] = useState(0);
  const [overrides, setOverrides] = useState(new Map<string, Pick<Row, 'relative' | 'remote' | 'next'>>());
  const [remotes, setRemotes] = useState<string[]>([]);
  const [message, setMessage] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState('');
  const [progress, setProgress] = useState(''),
    [history, setHistory] = useState(false);
  const generation = useRef(0),
    confirm = useConfirmation(),
    list = useRef<HTMLDivElement>(null);
  const errorBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) errorBox.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error]);
  const rootName = (id?: string) => info?.roots.find((r) => r.id === id)?.name ?? '目录已移除';
  const past = !!result?.time,
    locked = !!busy,
    running = busy === 'apply' || busy === 'undo';
  const rows = result?.rows ?? [],
    ready = !!result?.id && !past;
  const chosen = rows.filter((r) => usable(r) && selected.has(rowKey(r)));
  const duplicate = new Set(chosen.map((r) => r.next)).size !== chosen.length;
  const displayed = rows.filter(
    (r) =>
      (!filter ||
        [r.relative, r.remote, r.old, r.next].some((s) => s?.toLowerCase().includes(filter.toLowerCase()))) &&
      (!status || (status === 'ready' ? usable(r) : status === 'skip' ? !!r.reason : r.state === status)),
  );
  const pages = Math.max(1, Math.ceil(displayed.length / pageSize));
  const slice = displayed.slice(page * pageSize, (page + 1) * pageSize);
  function show(value?: Result, focus = true) {
    setResult(value);
    setSelected(new Set(value?.rows.filter(usable).map(rowKey)));
    if (value?.remotes) setRemotes(value.remotes);
    if (list.current) list.current.querySelector('.grb-rows')?.scrollTo?.(0, 0);
    setPage(0);
    setStatus('');
    setFilter('');
    setMessage('');
    if (value && focus)
      requestAnimationFrame(() => {
        list.current?.focus({ preventScroll: true });
        list.current?.scrollIntoView?.({ block: 'nearest' });
      });
  }
  function change(next: Partial<Rule>) {
    setRule((r) => ({ ...r, ...next }));
    setError('');
    setMessage('');
    if ('root' in next || 'recursive' in next) setRemotes([]);
    if (['remote', 'recursive', 'root'].some((key) => key in next)) {
      show();
      setOverrides(new Map());
    } else if (result) {
      if (past || result.undo || result.retry) show();
      else
        show(
          {
            ...result,
            id: undefined,
            rows: rows.map((r) => (r.next ? { relative: r.relative, remote: r.remote, old: r.old } : r)),
          },
          false,
        );
    }
  }
  async function load(tick: number, root?: string) {
    const next = await request<Info>('get');
    if (tick !== generation.current) return;
    setInfo(next);
    setTargets(next.targets.join('\n'));
    setRule((r) => ({
      ...r,
      root: root ?? (next.roots.some((x) => x.id === r.root) ? r.root : (next.roots[0]?.id ?? '')),
    }));
  }
  async function run(action: string, work: (tick: number) => Promise<void>) {
    const tick = ++generation.current;
    setError('');
    setMessage('');
    setBusy(action);
    try {
      await work(tick);
    } catch (e) {
      if (tick === generation.current) setError((e as Error).message);
    } finally {
      if (tick === generation.current) setBusy('');
    }
  }
  useEffect(() => {
    setRule(empty);
    setHistory(false);
  }, [visitor]);
  useEffect(() => {
    if (active) {
      show();
      setInfo(undefined);
      setRemotes([]);
      setOverrides(new Map());
      setProgress('');
      void run('get', (tick) => load(tick));
    }
    return () => {
      generation.current++;
    };
  }, [active, visitor, canModify, canUndo]);
  useInputSeed(active && !!info && !busy, seed, (text) => {
    const match = /^git\s+remote\s+set-url\s+([\p{L}\p{N}_][\p{L}\p{N}\p{M}./_-]*)(?:\s+(\S+))?$/iu.exec(
      text,
    );
    if (match) {
      const url = match[2] ?? '';
      const to =
        /^(https?:\/\/[^@/\s]+\/|git@[\w.-]+:|ssh:\/\/git@[\w.:-]+\/)/.test(url) && !/[?#]/.test(url)
          ? url.slice(0, Math.max(url.lastIndexOf('/'), url.lastIndexOf(':')) + 1)
          : '';
      change({ remote: match[1], mode: 'prefix', from: '', to });
      setMessage('已带入远端名称及可识别的目标前缀。请核对每个仓库的地址。');
    }
  });
  useEffect(() => {
    if (!running) return;
    let live = true;
    const timer = setInterval(
      () =>
        void request<{ finished: number; total: number; stop: boolean } | null>('status')
          .then((p) => {
            if (live && p) setProgress((p.stop ? '正在停止' : '已处理') + ' ' + p.finished + ' / ' + p.total);
          })
          .catch(() => {}),
      600,
    );
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [running]);
  function manage(action: string, input?: unknown) {
    void run(action, async (tick) => {
      let newRoot;
      if (action === 'add-root') {
        const path = await request<string>('choose');
        if (!path || tick !== generation.current) return;
        newRoot = await request<string>(action, { path });
      } else await request(action, input);
      if (tick !== generation.current) return;
      if (action.endsWith('root')) setRemotes([]);
      if (!action.endsWith('rule')) {
        show();
        setOverrides(new Map());
      }
      if (action === 'delete-rule' && rule.name === (input as Rule).name)
        setRule({ ...empty, root: rule.root });
      await load(tick, newRoot);
      if (tick === generation.current) setMessage(action === 'save-rule' ? '规则已保存。' : '设置已更新。');
    });
  }
  function fetchRows(action: string, input: unknown) {
    void run(action, async (tick) => {
      const data = await request<Result>(action, input);
      if (tick !== generation.current) return;
      if (action !== 'preview') setOverrides(new Map());
      show(data);
      setHistory(false);
    });
  }
  async function execute() {
    if (!result || !chosen.length || duplicate) return;
    const tick = generation.current;
    const title = (result.undo ? '撤销' : '修改') + ' ' + chosen.length + ' 个远端地址';
    if (
      !(await confirm({
        title,
        detail: (
          <span style={{ overflowWrap: 'anywhere' }}>
            共享主机目录 {rootName(result.root)}。推送也会使用新地址。只更新本地配置，不迁移代码。
            <span style={{ display: 'block', maxHeight: '32vh', overflow: 'auto' }}>
              {chosen.map((r) => (
                <span style={{ display: 'block' }} key={rowKey(r)}>
                  {r.relative} · {r.remote} → {r.next}
                </span>
              ))}
            </span>
          </span>
        ),
        confirm: result.undo ? '确认撤销' : '确认修改',
      })) ||
      tick !== generation.current
    )
      return;
    const action = result.undo ? 'undo' : 'apply';
    setProgress('正在核验配置…');
    void run(action, async (current) => {
      const batch = await request<Result>(action, {
        id: result.id,
        selected: rows.flatMap((r, index) => (usable(r) && selected.has(rowKey(r)) ? [index] : [])),
      });
      if (current !== generation.current) return;
      show(batch);
      setOverrides(new Map());
      await load(current);
    });
  }
  function select(items: Row[], mode: 'all' | 'invert' | 'clear') {
    const next = new Set(selected);
    for (const r of items.filter(usable)) {
      if (mode === 'clear' || (mode === 'invert' && next.has(rowKey(r)))) next.delete(rowKey(r));
      else next.add(rowKey(r));
    }
    setSelected(next);
  }
  const btn = 'secondary-button';
  const preview = () =>
    fetchRows('preview', {
      ...rule,
      overrides: [...overrides.values()],
    });
  return (
    <section className="grb" aria-label="Git 远端仓库统一修改">
      <header className="grb-line">
        <h1>
          <GitBranch size={22} />
          Git 远端仓库统一修改
        </h1>
        <button className={btn} disabled={locked} onClick={() => setHistory(!history)}>
          <History size={15} /> {history ? '收起历史' : '修改历史'}
        </button>
      </header>
      <p>只更新共享主机的 Git 配置，不迁移或推送代码。请先确认目标仓库已创建。</p>
      {!info && !error && <Skeleton kind="list" label="读取授权目录…" />}
      {history && (
        <div className="grb-box grb-history">
          {!info?.history.length && <p>暂无修改记录。</p>}
          {info?.history.map((b) => (
            <button key={b.id} disabled={locked} onClick={() => fetchRows('history', { id: b.id })}>
              {new Date(b.time).toLocaleString()} · {b.actor} · {b.undo ? '撤销' : '修改'}{' '}
              {b.remote || '按项目识别'} · 成功 {b.done}/{b.total}
              {b.pending > 0 && ' · 待核对 ' + b.pending} · {rootName(b.root)}
            </button>
          ))}
        </div>
      )}
      {info && (
        <div className="grb-layout">
          <aside className="grb-box">
            <div className="grb-line">
              <strong>已保存规则</strong>
              <button
                disabled={locked}
                className="text-button"
                onClick={() => change({ ...empty, root: rule.root })}
              >
                ＋ 新建规则
              </button>
            </div>
            <div className="grb-presets">
              {!info.rules.length && <p>保存常用设置，下次重新预览。</p>}
              {info.rules.map((r) => (
                <div className="grb-line" key={r.name}>
                  <button
                    className="grb-preset"
                    aria-pressed={r.name === rule.name}
                    disabled={locked}
                    onClick={() => change(r)}
                  >
                    {r.name}
                  </button>
                  {canModify && (
                    <button
                      className="text-button"
                      disabled={locked}
                      onClick={async () => {
                        if (
                          await confirm({
                            title: '删除规则',
                            detail: r.name,
                            confirm: '删除',
                          })
                        )
                          manage('delete-rule', { name: r.name });
                      }}
                    >
                      删除
                    </button>
                  )}
                </div>
              ))}
            </div>
            {!portal ? (
              <details>
                <summary>访客目标授权</summary>
                <p>每行一个完整地址前缀，留空禁止访客写入。撤销时原地址也须在允许范围内。</p>
                <textarea
                  aria-label="允许的地址前缀"
                  rows={4}
                  placeholder="git@example.com:team/"
                  value={targets}
                  disabled={locked}
                  onChange={(e) => setTargets(e.target.value)}
                />
                <button
                  className={btn}
                  disabled={locked}
                  onClick={() =>
                    manage('targets', {
                      targets: targets
                        .split('\n')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                >
                  保存授权
                </button>
              </details>
            ) : (
              <details>
                <summary>允许的目标地址</summary>
                {info.targets.map((t) => (
                  <p key={t}>{t}</p>
                ))}
                {!info.targets.length && <p>管理员尚未授权目标。</p>}
              </details>
            )}
          </aside>
          <div className="grb-main">
            <fieldset disabled={locked} className="grb-box">
              <div className="grb-line">
                <label className="grb-grow">
                  项目目录
                  <select value={rule.root} onChange={(e) => change({ root: e.target.value })}>
                    {!info.roots.length && <option value="">尚无授权目录</option>}
                    {info.roots.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </label>
                {!portal && (
                  <>
                    <button className={btn} onClick={() => manage('add-root')}>
                      <FolderOpen size={15} />
                      选择目录
                    </button>
                    {rule.root && (
                      <button
                        className="text-button"
                        onClick={async () => {
                          if (
                            await confirm({
                              title: '移除授权目录',
                              detail: rootName(rule.root) + ' 下的保存规则将一并删除。项目文件不会被删除。',
                              confirm: '移除',
                            })
                          )
                            manage('remove-root', { id: rule.root });
                        }}
                      >
                        移除授权
                      </button>
                    )}
                  </>
                )}
              </div>
              {rule.root ? (
                <p>{rootName(rule.root)}</p>
              ) : (
                <p>
                  {portal
                    ? '请联系管理员添加授权目录。'
                    : '选择项目父目录后，获准访问本栏目的访客可扫描其中的项目。'}
                </p>
              )}
              <div className="grb-line">
                <label className="grb-grow">
                  限定远端名称（可选）
                  <input
                    list="grb-remotes"
                    placeholder="留空自动读取每个项目的全部远端"
                    maxLength={100}
                    value={rule.remote}
                    onChange={(e) => change({ remote: e.target.value })}
                  />
                </label>
                <datalist id="grb-remotes">
                  {remotes.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </datalist>
                <label>
                  <input
                    type="checkbox"
                    checked={rule.recursive}
                    onChange={(e) => change({ recursive: e.target.checked })}
                  />{' '}
                  递归扫描
                </label>
                <button className={btn} disabled={!rule.root} onClick={() => fetchRows('scan', rule)}>
                  扫描项目
                </button>
              </div>
              <p>
                {rule.remote
                  ? '只检查指定名称的远端，清空可自动识别全部远端。'
                  : '自动读取每个项目的全部远端。一个项目有多个远端时，可分别勾选。'}
              </p>
              <label>
                修改方式
                <select
                  value={rule.mode}
                  onChange={(e) => {
                    const mode = e.target.value as Mode;
                    setOverrides(new Map());
                    change({
                      mode,
                      from: mode === 'protocol' ? 'https' : '',
                      to: mode === 'protocol' ? 'ssh' : '',
                    });
                  }}
                >
                  {Object.entries(modes).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grb-pair">
                {(['from', 'to'] as const).map((key, i) => (
                  <label key={key}>
                    {i ? '新' : '原'}
                    {rule.mode === 'prefix'
                      ? '地址前缀'
                      : rule.mode === 'protocol'
                        ? '协议'
                        : rule.mode === 'group'
                          ? '组织路径'
                          : rule.mode === 'host'
                            ? '主机'
                            : '地址'}
                    {rule.mode === 'protocol' ? (
                      <select value={rule[key]} onChange={(e) => change({ [key]: e.target.value })}>
                        {(i ? ['https', 'ssh'] : ['https', 'ssh', 'http']).map((s) => (
                          <option value={s} key={s}>
                            {s.toUpperCase()}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={rule[key]}
                        placeholder={examples[rule.mode][i]}
                        onChange={(e) => change({ [key]: e.target.value })}
                      />
                    )}
                  </label>
                ))}
              </div>
              {rule.mode === 'template' && (
                <p>
                  用 {'{path}'} 保留前缀后的完整路径，{'{repo}'} 只保留最后一段仓库名。
                </p>
              )}
              <div className="grb-line">
                {canModify && (
                  <>
                    <input
                      className="grb-grow"
                      aria-label="规则名称"
                      placeholder="规则名称"
                      maxLength={64}
                      value={rule.name}
                      onChange={(e) => setRule({ ...rule, name: e.target.value })}
                    />
                    <button
                      className={btn}
                      disabled={!rule.name.trim() || !rule.root}
                      onClick={() => manage('save-rule', rule)}
                    >
                      {info.rules.some((r) => r.name === rule.name) ? '更新规则' : '保存规则'}
                    </button>
                  </>
                )}
                <button
                  className="run-button"
                  disabled={!rule.root || !rule.from || !rule.to}
                  onClick={preview}
                >
                  生成预览
                </button>
              </div>
            </fieldset>
            {locked && (
              <div role="status" className="grb-line">
                {running
                  ? progress
                  : busy === 'scan' || busy === 'preview'
                    ? '正在扫描仓库…'
                    : '正在读取或保存设置…'}
                {running && (
                  <button
                    className={btn}
                    onClick={() => void request('stop').catch((e) => setError(e.message))}
                  >
                    停止剩余任务
                  </button>
                )}
              </div>
            )}
            {message && <p role="status">{message}</p>}
            {result && (
              <div className="grb-box" ref={list} tabIndex={-1}>
                <div className="grb-line">
                  <strong>
                    {past ? '执行结果' : ready ? (result.undo ? '撤销预览' : '修改预览') : '扫描结果'} ·{' '}
                    {rows.length} 项
                  </strong>
                  {past && (
                    <span>
                      {new Date(result.time!).toLocaleString()} · {rootName(result.root)} ·{' '}
                      {result.remote || '按项目识别'}
                    </span>
                  )}
                  {past &&
                    !result.undo &&
                    canUndo &&
                    rows.some((r) => ['done', 'pending', 'uncertain'].includes(r.state ?? '')) && (
                      <button
                        className={btn}
                        disabled={locked}
                        onClick={() => fetchRows('undo-preview', { id: result.id })}
                      >
                        预览撤销
                      </button>
                    )}
                  {past &&
                    !result.undo &&
                    canModify &&
                    rows.some((r) => r.state === 'failed' || r.state === 'waiting') && (
                      <button
                        className={btn}
                        disabled={locked}
                        onClick={() => fetchRows('retry-preview', { id: result.id })}
                      >
                        重新预览失败及未执行项
                      </button>
                    )}
                </div>
                {past ? (
                  <p>
                    成功 {rows.filter((r) => r.state === 'done').length} · 失败{' '}
                    {rows.filter((r) => r.state === 'failed').length} · 未执行{' '}
                    {rows.filter((r) => r.state === 'waiting').length} · 待核对{' '}
                    {rows.filter((r) => ['pending', 'uncertain'].includes(r.state ?? '')).length}
                  </p>
                ) : (
                  <p>
                    {ready
                      ? rootName(result.root) +
                        ' · ' +
                        (result.remote || '按项目识别') +
                        ' · 推送将跟随新地址。'
                      : ''}
                    {result.ignored != null
                      ? '非仓库目录 ' + result.ignored + ' 个，跳过链接及依赖目录 ' + result.skipped + ' 个。'
                      : ''}
                  </p>
                )}
                <div className="grb-line grb-filters">
                  <input
                    className="grb-grow"
                    type="search"
                    placeholder="搜索项目、远端或地址"
                    aria-label="筛选项目"
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setPage(0);
                    }}
                  />
                  <select
                    aria-label="按状态筛选"
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setPage(0);
                    }}
                  >
                    <option value="">全部状态</option>
                    {past ? (
                      Object.entries(states).map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))
                    ) : (
                      <>
                        {ready && <option value="ready">可修改</option>}
                        <option value="skip">已跳过</option>
                      </>
                    )}
                  </select>
                </div>
                {ready && (
                  <div className="grb-line">
                    {['全选本页', '全选筛选结果', '反选筛选结果', '清空选择'].map((label, i) => (
                      <button
                        key={label}
                        disabled={locked}
                        className="text-button"
                        onClick={() =>
                          select(
                            i === 0 ? slice : i === 3 ? rows : displayed,
                            i === 2 ? 'invert' : i === 3 ? 'clear' : 'all',
                          )
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {ready && (
                  <div className="grb-line">
                    <b>
                      已选 {chosen.length} / {rows.length} 项
                    </b>
                    {(result.undo ? canUndo : canModify) ? (
                      <button
                        className="run-button"
                        disabled={locked || duplicate || !chosen.length}
                        onClick={execute}
                      >
                        确认{result.undo ? '撤销' : '修改'} {chosen.length} 个远端
                      </button>
                    ) : (
                      <span>无此操作权限</span>
                    )}
                  </div>
                )}
                {duplicate && <p role="alert">多个远端指向同一地址，请取消重复勾选或单独设置目标。</p>}
                {overrides.size > 0 && (
                  <p>
                    已单独指定 {overrides.size} 个地址。
                    {!ready && '请重新生成预览。'}
                  </p>
                )}
                <div className="grb-rows" key={page + status + filter}>
                  {!slice.length && <p>没有符合条件的项目。</p>}
                  {slice.map((r, index) => (
                    <article key={r.remote ? rowKey(r) : index}>
                      <div className="grb-line">
                        <label>
                          {ready && (
                            <input
                              type="checkbox"
                              disabled={locked || !usable(r)}
                              checked={selected.has(rowKey(r))}
                              onChange={() => select([r], 'invert')}
                            />
                          )}{' '}
                          <b>{r.relative}</b>
                          {r.remote && <span className="grb-remote">远端 {r.remote}</span>}
                        </label>
                        <span>
                          {r.state ? states[r.state] : r.reason ? '已跳过' : ready ? '匹配' : '已发现'}
                        </span>
                      </div>
                      {r.old && <code>{r.old}</code>}
                      {r.push && <p>独立推送地址 {r.push}</p>}
                      {r.next && <code className="grb-next">→ {r.next}</code>}
                      {r.reason && <p>{r.reason}</p>}
                      {!past && !result.undo && !result.retry && r.old && !r.push && (
                        <div className="grb-line">
                          {rule.mode === 'prefix' && (
                            <button
                              className="text-button"
                              disabled={locked}
                              onClick={() =>
                                change({
                                  from: r.old!.slice(
                                    0,
                                    Math.max(r.old!.lastIndexOf('/'), r.old!.lastIndexOf(':')) + 1,
                                  ),
                                })
                              }
                            >
                              使用此前缀
                            </button>
                          )}
                          <details>
                            <summary>单独设置目标</summary>
                            <input
                              aria-label={'目标地址 ' + r.relative + ' · ' + r.remote}
                              placeholder="完整仓库地址，清空则按规则"
                              disabled={locked}
                              value={overrides.get(rowKey(r))?.next ?? ''}
                              onChange={(e) => {
                                const map = new Map(overrides);
                                if (e.target.value)
                                  map.set(rowKey(r), {
                                    relative: r.relative,
                                    remote: r.remote,
                                    next: e.target.value,
                                  });
                                else map.delete(rowKey(r));
                                setOverrides(map);
                                setResult({ ...result, id: undefined });
                              }}
                            />
                          </details>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
                {pages > 1 && (
                  <div className="grb-line">
                    <button className={btn} disabled={!page} onClick={() => setPage(page - 1)}>
                      上一页
                    </button>
                    {page + 1} / {pages}
                    <button className={btn} disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
                      下一页
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {error && (
        <div ref={errorBox} className="grb-error" role="alert">
          {error}{' '}
          {!info && (
            <button className="text-button" onClick={() => void run('get', (tick) => load(tick))}>
              重试
            </button>
          )}
        </div>
      )}
    </section>
  );
}
