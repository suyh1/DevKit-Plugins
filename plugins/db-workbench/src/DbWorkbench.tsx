import { focusEditorField } from '../../../tool-ui/fieldFocus';
import '../../../tool-ui/Operations.css';
import './workspace.css';
import { SchemaCompare } from './SchemaCompare';
import { useDraftEditor, type DraftSession } from '../../../sdk/workspace-draft';
import FloatingDetails from 'devkit:v1/FloatingDetails';
import { RedisKeys } from './RedisKeys';
import { mergeKeys, csvRows } from './db-display';
import { useConfirmation } from 'devkit:v1/Confirmation';
import { measureDirectoryRoom } from 'devkit:v1/directory';
import { Modal } from 'devkit:v1/forms';
import { useMemo, useCallback, useEffect, useRef, useState } from 'react';
import { Database, Bookmark, MoreHorizontal, Pencil, FolderOpen, Play, Plus, RefreshCw, Save, Search, Trash2, Zap } from 'lucide-react';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { MotionButton } from 'devkit:v1/Motion';
import { OpsEditor, EditorInput, EditorAction } from 'devkit:v1/OpsEditor';
import Skeleton from 'devkit:v1/Skeleton';
import { isOpsDesktop, opsRequest } from 'devkit:v1/operations';
import { saveText } from 'devkit:v1/files';
import { csv } from 'devkit:v1/csv';
import { useInputSeed, type InputSeed } from 'devkit:v1/useInputSeed';

type Connection = {
  id: string;
  name: string;
  engine: 'redis' | 'sqlite' | 'mysql' | 'postgresql';
  host: string;
  port: number;
  username: string;
  database: string;
  filePath: string;
  db: number;
  tls: boolean;
  project: string;
  readOnly: boolean;
  hasPassword: boolean;
  updatedAt: string;
};
type SavedQuery = { id: string; title: string; connectionId: string; sql: string; updatedAt: string };
type SchemaResult = {
  engine: string;
  dbsize?: number;
  cursor?: string;
  keys?: { key: string; type: string; ttl: number }[];
  tables?: { name: string; type: string; sql?: string; schema?: string; table?: string }[];
};
type QueryResult = {
  elapsedMs: number;
  columns: string[];
  rows: string[][];
  total?: number;
  truncated?: boolean;
  limit?: 'rows' | 'bytes';
};

function LongCell({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <button
      type="button"
      className="text-button"
      aria-expanded={expanded}
      style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', textAlign: 'left' }}
      onClick={() => setExpanded((v) => !v)}
    >
      {expanded ? text : text.slice(0, 128) + '… 展开（' + text.length + ' 字符）'}
    </button>
  );
}

const emptyDraft = {
  id: '',
  name: '',
  engine: 'sqlite' as Connection['engine'],
  host: '127.0.0.1',
  port: 6379,
  username: '',
  password: '',
  clearPassword: false,
  database: '',
  filePath: '',
  db: 0,
  tls: false,
  project: '',
  readOnly: true,
};

export default function DbWorkbench({
  active,
  draftSession,
  seed,
  canEdit = true,
  canQuery = true,
  canDictionary = false,
  canWrite = true,
}: {
  draftSession?: DraftSession;
  active: boolean;
  seed?: InputSeed;
  canEdit?: boolean;
  canQuery?: boolean;
  canDictionary?: boolean;
  canWrite?: boolean;
}) {
  const [maximized, maximize] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [savedQueries, setSavedQueries] = useState<SavedQuery[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [tab, setTab] = useState<'browse' | 'query'>('browse');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');

  const [pattern, setPattern] = useState('*');
  const [schema, setSchema] = useState<SchemaResult | null>(null);
  const [tableDetails, setTableDetails] = useState<{ title: string; columns: string[][]; indexes: string[][] } | null>(null);
  const [tableLimit, moreTables] = useState(100);
  const [columnOffset, scrollColumns] = useState(0);
  const [tableSearch, setTableSearch] = useState('');
  const picker = useRef<HTMLSelectElement>(null);
  const [showSaved, toggleSaved] = useState(false);
  const [showDirectory, toggleDirectory] = useState(false);
  const directoryTrigger = useRef<HTMLElement | null>(null);
  const currentCard = useRef<HTMLButtonElement>(null);
  const tableTrigger = useRef<HTMLButtonElement>(null);
  const filterInput = useRef<HTMLInputElement>(null);
  function browseDirectory(node: HTMLElement) {
    if (showDirectory) {
      toggleDirectory(false);
      requestAnimationFrame(() => directoryTrigger.current?.focus());
    } else {
      directoryTrigger.current = node;
      toggleDirectory(true);
      requestAnimationFrame(() => (currentCard.current ?? filterInput.current)?.focus());
    }
  }
  const [sql, setSql] = useState('SELECT name, type FROM sqlite_master LIMIT 50;');
  const pendingSql = useRef('');
  const [queryResult, setQueryResult] = useState<QueryResult | null>(null);
  const [page, setPage] = useState(1);

  const [editing, setEditing] = useDraftEditor<typeof emptyDraft>(draftSession, 'db-workbench-v1', canEdit);
  const [saveTitle, setSaveTitle] = useState('');

  const confirm = useConfirmation();
  const selected = useRef<Connection | undefined>(undefined);
  const readVersion = useRef(0);
  const listVersion = useRef(0);
  const [reading, setReading] = useState(false);
  const running = useRef<{ id: string; cancel: string } | null>(null);
  const releaseQuery = useCallback(() => {
    const ticket = running.current;
    running.current = null;
    if (ticket) void opsRequest('db-workbench', 'query', ticket).catch(() => {});
  }, []);
  async function cancelQuery() {
    const ticket = running.current;
    if (!ticket) return;
    try {
      await opsRequest('db-workbench', 'query', ticket);
    } catch (error) {
      if (running.current === ticket) setError((error as Error).message);
    }
  }
  const selectConnection = useCallback(
    (connection?: Connection, query?: string) => {
      releaseQuery();
      readVersion.current++;
      selected.current = connection;
      setSelectedId(connection?.id || '');
      setReading(false);
      setSchema(null);
      setTableDetails(null);
      setTableSearch('');
      setQueryResult(null);
      maximize(false);
      setPage(1);
      setPattern('*');
      setSaveTitle('');
      setError('');
      setNotice('');
      const incoming = query ?? (pendingSql.current || undefined);
      setSql(incoming ?? (connection?.engine === 'redis' ? 'INFO server' : 'SELECT 1;'));
      if (connection) pendingSql.current = '';
      if (incoming !== undefined) setTab('query');
    },
    [releaseQuery],
  );
  const load = useCallback(async () => {
    const version = ++listVersion.current;
    setLoading(true);
    try {
      const data = await opsRequest<{ connections: Connection[]; savedQueries: SavedQuery[] }>('db-workbench', 'get');
      if (version !== listVersion.current) return;
      setConnections(data.connections);
      setSavedQueries(data.savedQueries);
      const next = data.connections.find((c) => c.id === selected.current?.id) || data.connections[0];
      if (next?.id !== selected.current?.id || next?.updatedAt !== selected.current?.updatedAt) selectConnection(next);
      setError('');
    } catch (e) {
      if (version === listVersion.current) setError((e as Error).message);
    } finally {
      if (version === listVersion.current) setLoading(false);
    }
  }, [selectConnection]);

  useEffect(() => {
    if (active) void load();
    else {
      ++readVersion.current;
      setReading(false);
    }
    return releaseQuery;
  }, [active, load, releaseQuery]);
  useInputSeed(active && !loading && !editing, seed, (text) => {
    if (/^(?:postgres(?:ql)?|mysql|redis|rediss):\/\//i.test(text)) {
      if (!canEdit) return;
      try {
        const url = new URL(text);
        const engine = url.protocol.startsWith('postgres') ? 'postgresql' : url.protocol.startsWith('redis') ? 'redis' : 'mysql';
        const path = decodeURIComponent(url.pathname.slice(1));
        setEditing({
          ...emptyDraft,
          engine,
          name: url.hostname,
          host: url.hostname,
          port: Number(url.port) || { postgresql: 5432, mysql: 3306, redis: 6379 }[engine],
          username: decodeURIComponent(url.username),
          password: decodeURIComponent(url.password),
          database: engine === 'redis' ? '' : path,
          db: engine === 'redis' ? Number(path) || 0 : 0,
          tls: url.protocol === 'rediss:',
        });
      } catch {
        setError('数据库连接地址无法解析。');
      }
    } else {
      if (!selected.current) pendingSql.current = text;
      setSql(text);
      setQueryResult(null);
      setTab('query');
      setNotice(selected.current ? '已将查询带入编辑器。' : '已带入查询。选择或创建连接后可执行。');
    }
  });

  const byId = useMemo(() => new Map(connections.map((c) => [c.id, c])), [connections]);
  const current = byId.get(selectedId);
  const tables = useMemo(() => {
    const needle = tableSearch.trim().toLowerCase();
    return schema?.tables?.filter((table) => table.name.toLowerCase().includes(needle)) ?? [];
  }, [schema, tableSearch]);
  useEffect(() => moreTables(100), [schema, tableSearch]);
  useEffect(() => scrollColumns(0), [queryResult]);
  const visibleConnections = connections.filter((c) =>
    `${c.name} ${c.engine} ${c.host} ${c.project}`.toLowerCase().includes(filter.trim().toLowerCase()),
  );

  async function readConnection<T>(
    action: string,
    payload: Record<string, unknown>,
    apply: (data: T) => void,
    fail: (message: string) => void = setError,
  ) {
    if (!canQuery || !selected.current) return;
    const version = ++readVersion.current;
    setReading(true);
    setError('');
    setNotice('');
    try {
      const data = await opsRequest<T>('db-workbench', action, { ...payload, id: selected.current.id });
      if (version === readVersion.current) apply(data);
    } catch (e) {
      if (version === readVersion.current) fail((e as Error).message);
    } finally {
      if (version === readVersion.current) setReading(false);
    }
  }

  function loadSchema(cursor?: string) {
    if (!cursor) setSchema(null);
    return readConnection<SchemaResult>('schema', { pattern, cursor, summary: true }, (result) => {
      setSchema((current) => (cursor && result.keys ? { ...result, keys: mergeKeys(current?.keys, result.keys) } : result));
    });
  }

  function runQuery(customSql?: string) {
    if (busy || reading) return;
    const ticket =
      selected.current?.engine === 'sqlite'
        ? {
            id: selected.current.id,
            cancel: Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join(''),
          }
        : null;
    running.current = ticket;
    setQueryResult(null);
    return readConnection<QueryResult>('query', { sql: customSql ?? sql, ticket: ticket?.cancel }, (result) => {
      setQueryResult(result);
      setPage(1);
      setTab('query');
    }).finally(() => {
      if (running.current === ticket) running.current = null;
    });
  }

  async function saveConnection() {
    if (!editing) return;
    const res = await opsRequest<{ connections: Connection[]; savedQueries: SavedQuery[] }>('db-workbench', 'save-connection', editing);
    ++listVersion.current;
    setLoading(false);
    setConnections(res.connections);
    setEditing(null);
    const next = res.connections.find((c) => c.id === editing.id) || res.connections[0];
    if (next) {
      selectConnection(next);
      setFilter('');
      toggleDirectory(false);
      requestAnimationFrame(() => picker.current?.focus());
    }
    setNotice('连接档案已保存。');
  }

  async function removeConnection(connection: Connection) {
    const { id, name } = connection;
    const count = savedQueries.filter((q) => q.connectionId === id).length;
    if (
      !(await confirm({
        title: '移除连接档案？',
        context: name,
        detail:
          '移除　DevKit 中的连接配置及所存凭据。\n保留　数据库文件和数据。\n收藏　' +
          (count ? count + ' 个关联查询将标记为「原连接已移除」，不可直接执行。' : '此档案没有关联查询。'),
        confirm: '移除连接档案',
        cancel: '取消',
      }))
    )
      return;
    setBusy(true);
    setError('');
    try {
      const res = await opsRequest<{ connections: Connection[] }>('db-workbench', 'remove-connection', { id });
      ++listVersion.current;
      setLoading(false);
      setConnections(res.connections);
      if (selected.current?.id === id) {
        const index = connections.findIndex((c) => c.id === id);
        selectConnection(res.connections[index] ?? res.connections[index - 1]);
        if (count) toggleSaved(true);
      }
      setNotice('已删除连接档案。');
      requestAnimationFrame(() => picker.current?.focus({ preventScroll: true }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveCurrentQuery() {
    if (busy || !saveTitle.trim() || !sql.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await opsRequest<{ savedQueries: SavedQuery[] }>('db-workbench', 'save-query', {
        title: saveTitle,
        connectionId: selectedId,
        sql,
      });
      setSavedQueries(res.savedQueries);
      setSaveTitle('');
      setNotice('查询已收藏。');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const pageSize = 50;
  const pageRows = queryResult ? queryResult.rows.slice((page - 1) * pageSize, page * pageSize) : [];
  const totalPages = queryResult ? Math.max(1, Math.ceil(queryResult.rows.length / pageSize)) : 1;

  const redis = current?.engine === 'redis';
  const full = maximized && tab === 'query' && !!queryResult;
  function choose(connection?: Connection, query?: string) {
    if (!connection) return;
    toggleDirectory(false);
    if (query !== undefined || connection.id !== current?.id) selectConnection(connection, query);
    if (showDirectory || query !== undefined) requestAnimationFrame(() => picker.current?.focus({ preventScroll: true }));
  }
  function changedTab(v: string) {
    releaseQuery();
    ++readVersion.current;
    setReading(false);
    maximize(false);
    setTab(v === 'browse' ? 'browse' : 'query');
  }
  function dismiss(event: React.MouseEvent<HTMLDivElement>) {
    const root = event.currentTarget.closest('details');
    if (root) {
      root.open = false;
      root.querySelector('summary')?.focus();
    }
  }
  return (
    <section data-plugin-panel="" data-fluid="" className="ops-workspace db-workbench" data-full={full}>
      <h1 className="sr-only">数据库与缓存工作台</h1>
      {!full && (
        <header className="ops-toolbar db-session-head">
          {current ? (
            <div className="ops-row-actions db-identity">
              <select
                aria-label="切换数据库连接"
                ref={picker}
                title={current.name}
                value={current.id}
                disabled={busy}
                onChange={(e) => choose(byId.get(e.target.value))}
              >
                {connections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {c.engine === 'redis' ? 'Redis' : c.engine === 'sqlite' ? 'SQLite' : c.engine}
                  </option>
                ))}
              </select>
              <span className="ops-badge" data-tone={current.readOnly || !canWrite ? 'ok' : 'warn'}>
                {!canQuery ? '仅查看档案' : current.readOnly || !canWrite ? '只读执行' : '可读写'}
              </span>
              <span className="db-location">
                {current.engine === 'sqlite'
                  ? current.filePath
                  : current.host + ':' + current.port + (redis ? ' / ' + current.db : current.database ? '/' + current.database : '')}
              </span>
            </div>
          ) : (
            <strong>数据库连接</strong>
          )}
          <div className="ops-row-actions">
            {!!connections.length && (
              <button
                type="button"
                className="secondary-button db-directory-button"
                aria-expanded={showDirectory}
                onClick={(event) => browseDirectory(event.currentTarget)}
              >
                {showDirectory ? '返回工作台' : '连接列表'}
              </button>
            )}
            {canQuery && (
              <button className="secondary-button" onClick={() => setComparing(true)}>
                结构快照对比
              </button>
            )}
            {canQuery && current && (
              <button
                className="secondary-button"
                disabled={busy || reading}
                onClick={() => void readConnection<{ detail: string }>('test', {}, (result) => setNotice(result.detail))}
              >
                <Zap size={14} />
                测试连通
              </button>
            )}
            {canEdit && (
              <MotionButton
                className={current ? 'secondary-button' : 'run-button'}
                disabled={busy}
                onClick={() => setEditing({ ...emptyDraft })}
              >
                <Plus size={14} />
                新增连接
              </MotionButton>
            )}
            {current ? (
              <FloatingDetails className="db-tools" panelTitle="连接操作">
                <summary aria-label="连接操作" title="连接操作">
                  <MoreHorizontal size={18} />
                </summary>
                <div className="db-command-list" onClickCapture={dismiss}>
                  <button className="text-button" onClick={() => void load()} disabled={loading || busy}>
                    <RefreshCw size={14} />
                    刷新
                  </button>
                  {canEdit && (
                    <>
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => setEditing({ ...current, password: '', clearPassword: false })}
                      >
                        <Pencil size={14} />
                        编辑档案
                      </button>
                      <button className="text-button db-remove" disabled={busy} onClick={() => void removeConnection(current)}>
                        <Trash2 size={14} />
                        移除连接档案
                      </button>
                    </>
                  )}
                </div>
              </FloatingDetails>
            ) : (
              <button className="secondary-button" disabled={busy || loading} onClick={() => void load()}>
                <RefreshCw size={15} />
                刷新
              </button>
            )}
          </div>
        </header>
      )}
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

      <div
        className="ops-split db-session"
        data-expanded={full}
        data-selected={!!current}
        data-directory={showDirectory}
        ref={measureDirectoryRoom}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && showDirectory) {
            e.stopPropagation();
            e.preventDefault();
            toggleDirectory(false);
            directoryTrigger.current?.focus();
          }
        }}
      >
        <aside aria-label="数据库连接" className="ops-card">
          <div className="ops-toolbar">
            <strong>数据库连接</strong>
            <small>{visibleConnections.length} 项</small>
          </div>
          {(connections.length > 5 || filter || showDirectory) && (
            <div className="ops-search">
              <Search size={14} />
              <input
                ref={filterInput}
                type="search"
                aria-label="筛选连接档案"
                placeholder="筛选连接档案…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
            </div>
          )}
          {loading && !connections.length ? (
            <Skeleton kind="list" label="加载数据库连接" />
          ) : visibleConnections.length ? (
            <div className="ops-list db-connections">
              {visibleConnections.map((c) => (
                <button
                  type="button"
                  className="ops-list-item"
                  aria-current={c.id === selectedId ? true : undefined}
                  disabled={busy}
                  ref={c.id === selectedId ? currentCard : undefined}
                  onClick={() => choose(c)}
                  key={c.id}
                >
                  <Database size={16} />
                  <span>
                    <strong>{c.name}</strong>
                    <small>
                      {c.engine === 'sqlite' ? 'SQLite' : c.engine === 'redis' ? 'Redis' : c.engine.toUpperCase()}
                      {c.project ? ' · ' + c.project : ''}
                    </small>
                  </span>
                  <span className="ops-badge" data-tone={c.readOnly || !canWrite ? 'accent' : 'ok'}>
                    {!canQuery ? '档案' : c.readOnly || !canWrite ? '只读' : '读写'}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="ops-empty">
              {filter.trim() ? (
                <>
                  没有匹配的连接档案。
                  <button type="button" className="text-button" onClick={() => setFilter('')}>
                    清除筛选
                  </button>
                </>
              ) : canEdit ? (
                '暂无连接，可从上方添加。'
              ) : (
                '主机还没有共享连接。'
              )}
            </div>
          )}
          {!!savedQueries.length && (
            <>
              <button
                type="button"
                className="text-button db-saved-toggle"
                aria-expanded={showSaved}
                onClick={() => toggleSaved(!showSaved)}
              >
                <Bookmark size={15} />
                已收藏查询 ({savedQueries.length})
              </button>
              {showSaved && (
                <div className="ops-list db-favourites">
                  {savedQueries.map((q) => {
                    const original = q.connectionId ? byId.get(q.connectionId) : current;
                    return (
                      <div className="ops-list-item" key={q.id}>
                        <div className="ops-list-item-head">
                          <button
                            type="button"
                            className="text-button"
                            disabled={busy || !original || !canQuery}
                            onClick={() => choose(original, q.sql)}
                          >
                            {q.title}
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={'删除收藏 ' + q.title}
                              onClick={() => {
                                void opsRequest<{ savedQueries: SavedQuery[] }>('db-workbench', 'remove-query', { id: q.id })
                                  .then((r) => setSavedQueries(r.savedQueries))
                                  .catch((e) => setError(String(e)));
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                        <small>
                          {q.connectionId ? original?.name || '原连接已移除' : '未绑定连接 · ' + (current?.name || '请先选择连接')}
                        </small>
                        <code>{q.sql.slice(0, 60)}</code>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </aside>
        <div className="ops-card db-primary">
          {current && (
            <>
              <div className="ops-toolbar db-browse-bar">
                <h2 className="sr-only">{current.name}</h2>
                <SegmentedControl
                  label="数据库工作台视图"
                  value={tab}
                  options={[
                    { value: 'browse', label: redis ? 'Key 浏览器' : '表结构浏览' },
                    { value: 'query', label: redis ? 'Redis 命令台' : 'SQL 查询台' },
                  ]}
                  onChange={changedTab}
                />
                {tab === 'browse' && (
                  <>
                    {redis && (
                      <label className="ops-search">
                        <Search size={14} />
                        <input
                          value={pattern}
                          aria-label="扫描匹配模式"
                          placeholder="例如 order:*"
                          onChange={(e) => {
                            setPattern(e.target.value);
                            setSchema(null);
                            ++readVersion.current;
                            setReading(false);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && canQuery && !busy && !reading) void loadSchema();
                          }}
                        />
                      </label>
                    )}
                    <MotionButton className="run-button" disabled={busy || reading || !canQuery} onClick={() => void loadSchema()}>
                      <RefreshCw size={14} />
                      {redis ? '扫描 Key' : '读取表清单'}
                    </MotionButton>
                  </>
                )}
              </div>
              {reading && running.current && (
                <button className="secondary-button" onClick={() => void cancelQuery()}>
                  取消只读查询
                </button>
              )}
              {tab === 'browse' ? (
                <>
                  {schema?.keys && canQuery && (
                    <RedisKeys
                      key={current.id}
                      id={current.id}
                      keys={schema.keys}
                      cursor={schema.cursor}
                      reading={reading}
                      active={active}
                      more={() => void loadSchema(schema.cursor)}
                    />
                  )}
                  {schema?.tables && (
                    <section>
                      <label className="ops-field">
                        筛选表和视图
                        <input value={tableSearch} onChange={(event) => setTableSearch(event.target.value)} />
                      </label>
                      <div className="ops-table-wrap">
                        <table className="ops-table">
                          <thead>
                            <tr>
                              <th>对象名称</th>
                              <th>类型</th>
                              <th>操作</th>
                            </tr>
                          </thead>
                          <tbody>
                            {tables.slice(0, tableLimit).map((t) => (
                              <tr key={t.name}>
                                <td>
                                  <code>{t.name}</code>
                                </td>
                                <td>{t.type}</td>
                                <td>
                                  <button
                                    className="text-button"
                                    onClick={() => {
                                      const quote = current.engine === 'mysql' ? '`' : '"';
                                      const identifier = (name: string) => quote + name.replaceAll(quote, quote + quote) + quote;
                                      const table =
                                        t.schema && t.table ? identifier(t.schema) + '.' + identifier(t.table) : identifier(t.name);
                                      const q = `SELECT * FROM ${table} LIMIT 100;`;
                                      setSql(q);
                                      void runQuery(q);
                                    }}
                                  >
                                    预览前 100 行
                                  </button>
                                  <button
                                    className="text-button"
                                    disabled={reading}
                                    onClick={(event) => {
                                      tableTrigger.current = event.currentTarget;
                                      void readConnection<{ columns: string[][]; indexes: string[][] }>(
                                        'table-details',
                                        { table: t.table || t.name, schema: t.schema },
                                        (result) => setTableDetails({ title: t.name, ...result }),
                                      );
                                    }}
                                  >
                                    字段与索引
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {tables.length > tableLimit && (
                        <button className="secondary-button" onClick={() => moreTables((n) => n + 100)}>
                          再显示 100 项（共 {tables.length} 项）
                        </button>
                      )}
                    </section>
                  )}
                </>
              ) : (
                <>
                  <label className="ops-field db-statement">
                    {current.engine === 'redis'
                      ? 'Redis 命令（如 GET key、HGETALL user:1、INFO memory）'
                      : 'SQL 查询（只读模式仅放行单条 SELECT / PRAGMA / EXPLAIN / SHOW / WITH）'}
                    <textarea
                      value={sql}
                      onChange={(e) => setSql(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          e.preventDefault();
                          void runQuery();
                        }
                      }}
                    />
                  </label>
                  <div className="ops-toolbar">
                    <MotionButton
                      className="run-button"
                      busy={reading}
                      disabled={busy || reading || !canQuery}
                      onClick={() => void runQuery()}
                    >
                      <Play size={14} />
                      执行
                    </MotionButton>
                    {canEdit && (
                      <div className="ops-row-actions">
                        <input
                          style={{
                            padding: '6px 8px',
                            border: '1px solid var(--line)',
                            borderRadius: 8,
                            background: 'var(--surface)',
                            color: 'var(--text)',
                            fontSize: 12,
                          }}
                          placeholder="收藏名称…"
                          value={saveTitle}
                          onChange={(e) => setSaveTitle(e.target.value)}
                        />
                        <button
                          className="secondary-button"
                          disabled={busy || !saveTitle.trim()}
                          onClick={() => void saveCurrentQuery()}
                        >
                          <Save size={14} />
                          收藏查询
                        </button>
                      </div>
                    )}
                  </div>
                  {queryResult && (
                    <>
                      <div className="ops-pager db-pages">
                        <span>
                          来源：{current.name} · 耗时 {queryResult.elapsedMs} ms · 返回 {queryResult.rows.length} 行
                          {queryResult.truncated
                            ? queryResult.limit === 'bytes'
                              ? '（已达 4 MiB 上限，还有更多。仅导出已返回的完整行）'
                              : '（已达 500 行上限，还有更多。仅导出已返回行）'
                            : ''}
                        </span>
                        <div className="ops-row-actions">
                          <button className="secondary-button db-expand" aria-pressed={maximized} onClick={() => maximize(!maximized)}>
                            {maximized ? '返回查询' : '放大结果'}
                          </button>
                          <button
                            className="secondary-button"
                            onClick={() => {
                              void saveText(
                                csv(csvRows(queryResult.columns, queryResult.rows)),
                                `${current.name}-查询结果-${new Date().toLocaleDateString('sv-SE')}.csv`,
                              ).then(setNotice, (error) => setError(error.message));
                            }}
                          >
                            导出返回结果 CSV（{queryResult.rows.length} 行）
                          </button>
                          <button className="secondary-button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                            上一页
                          </button>
                          <span>
                            第 {page} / {totalPages} 页
                          </span>
                          <button className="secondary-button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                            下一页
                          </button>
                        </div>
                      </div>
                      <div className="ops-table-wrap">
                        <table className="ops-table">
                          {queryResult.columns.length > 40 && (
                            <caption>
                              <button className="text-button" disabled={!columnOffset} onClick={() => scrollColumns((c) => c - 40)}>
                                前 40 列
                              </button>
                              {columnOffset + 1}–{Math.min(columnOffset + 40, queryResult.columns.length)} /{' '}
                              {queryResult.columns.length} 列
                              <button
                                className="text-button"
                                disabled={columnOffset + 40 >= queryResult.columns.length}
                                onClick={() => scrollColumns((c) => c + 40)}
                              >
                                后 40 列
                              </button>
                            </caption>
                          )}
                          <thead>
                            <tr>
                              {queryResult.columns.slice(columnOffset, columnOffset + 40).map((c, i) => (
                                <th key={i}>{c}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {pageRows.map((row, ri) => (
                              <tr key={ri}>
                                {row.slice(columnOffset, columnOffset + 40).map((cell, ci) => (
                                  <td key={columnOffset + ci}>
                                    <code>{cell?.length > 256 ? <LongCell text={cell} /> : cell}</code>
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>

      {active && comparing && canQuery && (
        <SchemaCompare connections={connections} canExport={canDictionary} close={() => setComparing(false)} />
      )}
      {tableDetails && (
        <Modal
          className="db-structure"
          title={tableDetails.title + ' · 字段与索引'}
          wide
          closeLabel="关闭结构"
          close={() => {
            setTableDetails(null);
            requestAnimationFrame(() => tableTrigger.current?.focus());
          }}
        >
          {[
            { name: '字段', headers: ['名称', '类型', '必填', '默认值'], rows: tableDetails.columns },
            { name: '索引', headers: ['名称', '唯一', '字段或定义'], rows: tableDetails.indexes },
          ].map((section) => (
            <section key={section.name}>
              <h3>{section.name}</h3>
              {section.rows.length ? (
                <div className="ops-table-wrap">
                  <table className="ops-table">
                    <thead>
                      <tr>
                        {section.headers.map((header) => (
                          <th key={header}>{header}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {section.rows.map((row, i) => (
                        <tr key={i}>
                          {row.map((cell, j) => (
                            <td key={j}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="preview-note">暂无记录</p>
              )}
            </section>
          ))}
        </Modal>
      )}
      {editing && (
        <OpsEditor
          title={editing.id ? '编辑数据库连接' : '新增数据库连接'}
          draft={editing}
          save={saveConnection}
          saveLabel="保存连接"
          fieldForError={(message) => (message.includes('连接名称') ? 'name' : message.includes('文件路径') ? 'filePath' : undefined)}
          close={() => setEditing(null)}
          wide
        >
          <div className="ops-form-grid db-editor">
            <EditorInput
              label="连接名称"
              name="name"
              required
              data-required="请填写连接名称。"
              value={editing.name}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
              placeholder="例如：测试环境 Redis"
            />
            <label className="ops-field">
              引擎类型
              <select
                value={editing.engine}
                onChange={(e) => {
                  const eng = e.target.value as Connection['engine'];
                  const port = eng === 'redis' ? 6379 : eng === 'mysql' ? 3306 : eng === 'postgresql' ? 5432 : 0;
                  setEditing({ ...editing, engine: eng, port });
                }}
              >
                <option value="redis">Redis (原生 RESP)</option>
                <option value="sqlite">SQLite (内置引擎)</option>
                <option value="mysql">MySQL</option>
                <option value="postgresql">PostgreSQL</option>
              </select>
            </label>
            {editing.engine === 'sqlite' ? (
              <EditorInput
                label="数据库文件绝对路径"
                full
                name="filePath"
                required
                data-required="请填写 SQLite 数据库文件路径。"
                style={{ flex: '1 1 220px', minWidth: 0 }}
                title={editing.filePath}
                value={editing.filePath}
                onFocus={(e) => e.currentTarget.setSelectionRange(editing.filePath.length, editing.filePath.length)}
                onChange={(e) => setEditing({ ...editing, filePath: e.target.value })}
                placeholder="/path/to/app.sqlite"
                action={
                  isOpsDesktop() && (
                    <EditorAction
                      className="secondary-button"
                      run={async () => {
                        const field =
                          document.activeElement?.closest('form')?.querySelector<HTMLInputElement>('[name=filePath]') ?? null;
                        const path = await opsRequest<string>('db-workbench', 'pick-sqlite');
                        if (path) setEditing((old) => old && { ...old, filePath: path });
                        focusEditorField(field);
                      }}
                    >
                      <FolderOpen size={14} />
                      选择文件
                    </EditorAction>
                  )
                }
              />
            ) : (
              <>
                <label className="ops-field">
                  主机地址
                  <input value={editing.host} onChange={(e) => setEditing({ ...editing, host: e.target.value })} />
                </label>
                <label className="ops-field">
                  端口
                  <input
                    type="number"
                    value={editing.port}
                    onChange={(e) => setEditing({ ...editing, port: Number(e.target.value) })}
                  />
                </label>
                <label className="ops-field">
                  用户名（可选）
                  <input value={editing.username} onChange={(e) => setEditing({ ...editing, username: e.target.value })} />
                </label>
                <div className="db-credential">
                  <label className="ops-field">
                    {editing.id && byId.get(editing.id)?.hasPassword ? '密码（留空保留原密码）' : '密码（可选）'}
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={editing.password}
                      disabled={editing.clearPassword}
                      onChange={(e) => setEditing({ ...editing, password: e.target.value })}
                    />
                  </label>
                  {!!editing.id && byId.get(editing.id)?.hasPassword && (
                    <label className="ops-check-row">
                      <input
                        type="checkbox"
                        checked={editing.clearPassword}
                        onChange={(event) => setEditing({ ...editing, clearPassword: event.target.checked })}
                      />
                      清除已保存的密码
                    </label>
                  )}
                  <small>连接凭据以明文保存在主机上，完整配置备份含凭据。</small>
                </div>
                {editing.engine === 'redis' && (
                  <label className="ops-check-row">
                    <input
                      type="checkbox"
                      checked={editing.tls}
                      onChange={(event) => setEditing({ ...editing, tls: event.target.checked })}
                    />
                    使用 TLS
                  </label>
                )}

                {editing.engine === 'redis' ? (
                  <label className="ops-field">
                    DB 编号 (0–15)
                    <input
                      type="number"
                      min="0"
                      max="15"
                      value={editing.db}
                      onChange={(e) => setEditing({ ...editing, db: Number(e.target.value) })}
                    />
                  </label>
                ) : (
                  <label className="ops-field">
                    默认库名
                    <input value={editing.database} onChange={(e) => setEditing({ ...editing, database: e.target.value })} />
                  </label>
                )}
              </>
            )}
            <label className="ops-field">
              关联项目（可选）
              <input value={editing.project} onChange={(e) => setEditing({ ...editing, project: e.target.value })} />
            </label>
            <label className="ops-check-row full">
              <input
                type="checkbox"
                className="form-check"
                checked={editing.readOnly}
                onChange={(e) => setEditing({ ...editing, readOnly: e.target.checked })}
              />
              <span>启用只读保护（阻止写操作与 DDL 变更）</span>
            </label>
          </div>
        </OpsEditor>
      )}
    </section>
  );
}
