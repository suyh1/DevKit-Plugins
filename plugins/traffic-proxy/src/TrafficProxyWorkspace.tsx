import { useActionFocus } from '../../../tool-ui/useActionFocus';
import '../../../tool-ui/Operations.css';
import './surface.css';
import { useDraftEditor, type DraftSession } from '../../../sdk/workspace-draft';
import { useLayoutEffect, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { contentType, statusTitle, routingSummary, harName } from './capture-view';
import {
  Copy,
  Download,
  Play,
  Plus,
  RefreshCw,
  Settings,
  Search,
  ShieldAlert,
  Square,
  Star,
  Trash2,
  Workflow,
} from 'lucide-react';
import { useConfirmation } from 'devkit:v1/Confirmation';
import { useDirectoryDetail } from 'devkit:v1/useDirectoryDetail';
import SegmentedControl from 'devkit:v1/SegmentedControl';
import { MotionButton } from 'devkit:v1/Motion';
import ProxySettings from './TrafficProxySettings';
import { Modal, ModalCancel } from 'devkit:v1/forms';
import Skeleton from 'devkit:v1/Skeleton';
import { copyText } from 'devkit:v1/clipboard';
import { saveText } from 'devkit:v1/files';
import { JsonViewer } from 'devkit:v1/JsonViewer';
import { jsonTree } from 'devkit:v1/json';
import { formatJson } from 'devkit:v1/tools';
import { opsRequest } from 'devkit:v1/operations';
import { localFileTimestamp } from 'devkit:v1/timestamp';
import { RelatedLink, workspaceRestriction } from 'devkit:v1/related';
import { canWriteTo, type WorkspaceAccess } from '../../../sdk/contributions';

type ProxyConfig = { listenHost: string; port: number; targetOrigin: string; stripPrefix: string };
export type ProxyProfile = { id: string; name: string; config: ProxyConfig; running: boolean; port: number; addresses: string[] };

type ChaosRule = {
  id: string;
  name: string;
  enabled: boolean;
  pathPattern: string;
  methods: string[];
  rate: number;
  kind: 'delay' | 'status' | 'throttle' | 'reset' | 'patch-json';
  delayMs: number;
  jitterMs: number;
  statusCode: number;
  responseBody: string;
  throttleKbps: number;
  jsonPatch: string;
};
type CaptureRow = {
  id: string;
  startedAt: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  resBytes: number;
  fault: string;
  traceIds: string[];
  mark?: { by: string; at: string };
};
type CaptureEntry = CaptureRow & {
  targetUrl: string;
  statusText: string;
  reqBytes: number;
  reqHeaders: Record<string, string | string[]>;
  resHeaders: Record<string, string | string[]>;
  reqBodyNote?: string;
  resBodyNote?: string;
  reqBodyIncomplete?: boolean;
  reqBodyBase64?: string;
  reqBody: string;
  resBody: string;
  error: string;
};
export type ProxyState = {
  captureVersion?: string;
  proxyId: string;
  proxies: ProxyProfile[];
  running: boolean;
  listenHost: string;
  port: number;
  addresses: string[];
  config: ProxyConfig;
  rules: ChaosRule[];
  captures: CaptureRow[];
  markedCaptures: CaptureRow[];
};
type ProxyTab = 'captures' | 'marked' | 'rules';
type CaptureDetailResult = { proxyId: string; id: string } & ({ entry: CaptureEntry } | { error: string });

const captureTime = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  fractionalSecondDigits: 3,
  hour12: false,
});
const methods = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace', 'connect']);

function filterCaptures(captures: CaptureRow[], query: string, statusGroup: string) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!terms.length && !statusGroup) return captures;
  return captures.filter((capture) => {
    if (statusGroup && String(Math.floor(capture.status / 100)) !== statusGroup) return false;
    const method = capture.method.toLowerCase();
    const search = [method, capture.path, capture.status, capture.fault, capture.id, ...capture.traceIds].join(' ').toLowerCase();
    return terms.every((term) => {
      if (methods.has(term)) return method === term;
      if (/^[1-5]\d{2}$/.test(term)) return String(capture.status) === term;
      if (term === 'rst') return capture.status === 0;
      return search.includes(term);
    });
  });
}

const faultLabels: Record<ChaosRule['kind'], string> = {
  delay: '延迟抖动',
  status: '自定义状态码',
  throttle: '弱网限速',
  reset: 'TCP 断流',
  'patch-json': 'JSON 响应改写',
};

const emptyRule: ChaosRule = {
  id: '',
  name: '',
  enabled: true,
  pathPattern: '/api/',
  methods: ['*'],
  rate: 100,
  kind: 'delay',
  delayMs: 800,
  jitterMs: 200,
  statusCode: 503,
  responseBody: '{"error":"chaos injected"}',
  throttleKbps: 16,
  jsonPatch: '{"debugInjected":true}',
};

function CaptureMessage({ capture }: { capture: CaptureEntry }) {
  const [side, setSide] = useState<'request' | 'response'>('response');
  const [mode, view] = useState<'pretty' | 'raw' | 'tree'>('pretty');
  const scroller = useRef<HTMLDivElement>(null);
  const positions = useRef<Record<string, number>>({});
  const last = useRef(0);
  const [notice, report] = useState('');
  const slot = side + mode;
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = positions.current[slot] ?? last.current;
    report('');
  }, [slot]);
  const request = side === 'request';
  const label = request ? '请求' : '响应';
  const headers = Object.entries(request ? capture.reqHeaders : capture.resHeaders);
  const body = request ? capture.reqBody : capture.resBody;
  const note = request ? capture.reqBodyNote : capture.resBodyNote;
  const preview = useMemo(() => {
    if (!body || note) return null;
    try {
      return { node: jsonTree(body, { length: 65536, nodes: 1200 }), formatted: formatJson(body, { indent: '2' }) };
    } catch {
      // Large JSON can still be indented without mounting a control for every field.
      try {
        return { formatted: formatJson(body, { indent: '2' }) };
      } catch {
        return null;
      }
    }
  }, [body, note]);

  const currentHeaders = request ? capture.reqHeaders : capture.resHeaders;
  const format = mode === 'tree' && !preview?.node ? 'pretty' : mode;
  return (
    <div className="capture-message">
      <div className="ops-toolbar">
        <SegmentedControl
          label="抓包报文"
          value={side}
          options={[
            { value: 'response', label: '响应 (' + capture.resBytes + ' B)' },
            { value: 'request', label: '请求 (' + capture.reqBytes + ' B)' },
          ]}
          onChange={(v) => {
            setSide(v);
            last.current = 0;
          }}
        />
        {preview && (
          <SegmentedControl
            label="正文显示"
            value={format}
            options={[
              { value: 'pretty', label: '结构' },
              { value: 'raw', label: '原文' },
              ...(preview.node ? [{ value: 'tree', label: '字段树' }] : []),
            ]}
            onChange={(v) => view(v as typeof mode)}
          />
        )}
      </div>
      <details className="traffic-headers">
        <summary>
          {label}头 ({headers.length})
        </summary>
        <dl>
          {headers.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{Array.isArray(value) ? value.join('\n') : value}</dd>
            </div>
          ))}
        </dl>
      </details>
      {note && <small className="traffic-body-note">{note}</small>}
      {!note && body && !preview?.node && /json/i.test(String(currentHeaders['content-type'])) && (
        <small className="traffic-body-note">
          {preview?.formatted ? '结构超出字段树预览范围，已显示文本。' : '无法生成字段树，已显示原文。'}
        </small>
      )}
      <div
        ref={scroller}
        className="capture-content"
        tabIndex={0}
        aria-label={label + '正文'}
        onScroll={(e) => {
          last.current = positions.current[slot] = e.currentTarget.scrollTop;
        }}
      >
        {format === 'tree' && preview?.node ? (
          <JsonViewer key={side} node={preview.node} text={body} />
        ) : body ? (
          <pre className="traffic-body">{format === 'raw' ? body : (preview?.formatted ?? body)}</pre>
        ) : (
          !note && <div className="ops-empty">无{label}正文</div>
        )}
      </div>
      <footer className="ops-toolbar">
        <small>{contentType(currentHeaders)}</small>
        {notice && <span role="status">{notice}</span>}
        {!!body && (
          <button
            className="text-button"
            onClick={() => {
              void copyText(body).then(
                () => report('已复制' + label + '原文'),
                (e) => report(e.message),
              );
            }}
          >
            <Copy size={14} />
            {note ? '复制预览' : '复制正文'}
          </button>
        )}
      </footer>
    </div>
  );
}

export default function TrafficProxyWorkspace({
  active,
  draftSession,
  canEdit = true,
  canControl = true,
  ...access
}: WorkspaceAccess & {
  draftSession?: DraftSession;
  active: boolean;
  canEdit?: boolean;
  canControl?: boolean;
}) {
  const canSaveMock = canEdit && canWriteTo(access, 'suyh1/mock-data/workspaces/mock');
  const [tab, setTab] = useState<ProxyTab>('captures');
  const [state, setState] = useState<ProxyState | null>(null);
  const [managing, setManaging] = useState(false);
  const proxyId = useRef('');
  const snapshot = useRef<ProxyState | null>(null);
  const revision = useRef(0);
  const [selectedId, setSelectedId] = useState('');
  const [filter, setFilter] = useState('');
  const [statusGroup, setStatusGroup] = useState('');
  const [detail, setDetail] = useState<CaptureDetailResult | null>(null);
  const [detailRetry, setDetailRetry] = useState(0);
  const [editingRule, setEditingRule] = useDraftEditor<ChaosRule>(draftSession, 'traffic-proxy-v1', canEdit);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const returnToExport = useActionFocus(busy);
  const [error, setError] = useState('');
  const [notice, updateNotice] = useState('');
  const [created, setCreated] = useState<string>();
  function setNotice(message: string, id?: string) {
    updateNotice(message);
    setCreated(id);
  }
  const directory = useDirectoryDetail('抓包记录');
  const resetDirectory = directory.reset;
  const [paused, pause] = useState(false);
  const [refreshed, setRefreshed] = useState('');
  const control = useRef(canControl);
  control.current = canControl;
  const controlRevision = useRef(0);
  useLayoutEffect(() => {
    controlRevision.current++;
  }, [canControl]);
  const [sideBySide, pin] = useState(true);
  const [wide, widen] = useState(() => window.innerWidth > 1100);
  const panel = useRef<HTMLElement>(null);
  const rulePanel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!panel.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) widen(entry.contentRect.width >= 950);
    });
    observer.observe(panel.current);
    return () => observer.disconnect();
  }, []);
  const reviewing = directory.split?.['data-detail-open'] === true;
  const confirm = useConfirmation();

  const applyState = useCallback(
    (next: ProxyState) => {
      revision.current++;
      if (next.proxyId !== proxyId.current) {
        pin(true);
        pause(false);
        setFilter('');
        setStatusGroup('');
        setSelectedId('');
        setEditingRule(null);
        setNotice('');
        resetDirectory();
      }
      const prior = snapshot.current;
      if (!next.captures && prior && prior.proxyId === next.proxyId && prior.captureVersion === next.captureVersion) {
        next.captures = prior.captures;
        next.markedCaptures = prior.markedCaptures;
      }
      snapshot.current = next;
      proxyId.current = next.proxyId;
      setState(next);
      setRefreshed(new Date().toLocaleTimeString());
    },
    [resetDirectory],
  );

  const load = useCallback(
    async (id = proxyId.current, background = false) => {
      const version = ++revision.current;
      if (!background) {
        setLoading(true);
        setError('');
      }
      try {
        const next = await opsRequest<ProxyState>('traffic-proxy', 'get', {
          proxyId: id,
          view: 'list',
          ...(background && { captureVersion: snapshot.current?.captureVersion }),
        });
        if (version === revision.current) applyState(next);
      } catch (e) {
        if (version === revision.current) setError((e as Error).message);
      } finally {
        if (!background) setLoading(false);
      }
    },
    [applyState],
  );

  useEffect(() => {
    if (active) void load();
    return () => {
      revision.current++;
    };
  }, [active, load]);

  useEffect(() => {
    if (!active || paused || !state?.proxyId || !state.running || loading || busy || managing || editingRule) return;
    let cancelled = false;
    let timer = window.setTimeout(poll, 2500);
    async function poll() {
      if (!document.hidden && tab !== 'rules') await load(proxyId.current, true);
      if (!cancelled) timer = window.setTimeout(poll, 2500);
    }
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [active, paused, tab, state?.proxyId, state?.running, loading, busy, managing, editingRule, load]);

  const currentProxyId = state?.proxyId;
  const captures = state?.captures ?? [];
  const markedCaptures = state?.markedCaptures ?? [];
  const rules = state?.rules ?? [];
  const captureList = tab === 'marked' ? markedCaptures : captures;
  const visibleCaptures = useMemo(() => filterCaptures(captureList, filter, statusGroup), [captureList, filter, statusGroup]);
  const selectedRow = selectedId ? visibleCaptures.find((c) => c.id === selectedId) : undefined;
  const firstCapture = visibleCaptures[0]?.id;
  useEffect(() => {
    if (firstCapture && !selectedId && tab !== 'rules') setSelectedId(firstCapture);
  }, [firstCapture, selectedId, tab]);
  const detailId = tab === 'rules' || (!wide && !reviewing) ? undefined : selectedRow?.id;
  const currentDetail = detail?.proxyId === currentProxyId && detail?.id === detailId ? detail : null;

  useEffect(() => {
    if (!active || !currentProxyId || !detailId) return;
    let cancelled = false;
    const identity = { proxyId: currentProxyId, id: detailId };
    setDetail(null);
    void opsRequest<CaptureEntry>('traffic-proxy', 'capture-detail', identity)
      .then((entry) => {
        if (!cancelled) setDetail({ ...identity, entry });
      })
      .catch((error: Error) => {
        if (!cancelled) setDetail({ ...identity, error: error.message });
      });
    return () => {
      cancelled = true;
    };
  }, [active, currentProxyId, detailId, detailRetry]);

  function changeTab(next: ProxyTab) {
    if (tab === next) return;
    if (tab === 'rules' && !paused) void load(proxyId.current, true);
    setTab(next);
    setSelectedId((id) => ((next === 'marked' ? markedCaptures : captures).some((c) => c.id === id) ? id : ''));
    resetDirectory();
  }

  async function toggleMark(capture: CaptureRow) {
    if (busy || !currentProxyId) return;
    setBusy(true);
    setError('');
    try {
      const action = capture.mark ? 'unmark-capture' : 'mark-capture';
      const next = await opsRequest<ProxyState>('traffic-proxy', action, {
        proxyId: currentProxyId,
        id: capture.id,
        view: 'list',
      });
      applyState(next);
      if (tab === 'marked' && capture.id === selectedId) {
        setSelectedId('');
        directory.returnToList();
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleProxy(start: boolean) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const next = await opsRequest<ProxyState>('traffic-proxy', start ? 'start' : 'stop', {
        proxyId: currentProxyId,
        view: 'list',
      });
      applyState(next);
      pause(false);
      setNotice(start ? `流量代理已启动（端口 ${next.port}）。` : '流量代理已停止。');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function latestCaptures(id: string) {
    const latest = await opsRequest<ProxyState>('traffic-proxy', 'get', { proxyId: id, view: 'list' });
    if (latest.proxyId !== id || !latest.captureVersion) throw Error('代理已变化，请刷新后重新选择。');
    return latest;
  }

  async function clearCaptures() {
    if (!state || !canControl || busy) return;
    const version = ++revision.current;
    const grant = controlRevision.current;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const latest = await latestCaptures(state.proxyId);
      if (version !== revision.current || grant !== controlRevision.current || !control.current) return;
      if (latest.captureVersion !== state.captureVersion || latest.running !== state.running) {
        applyState(latest);
        setError(
          '实时记录、标记或监听状态已变化，未清空。上次显示 ' +
            state.captures.length +
            ' 条，当前实时 ' +
            latest.captures.length +
            ' 条。已刷新列表，请重新核对。',
        );
        return;
      }
      const approved = await confirm({
        title: '清空全部 ' + latest.captures.length + ' 条实时记录？',
        context: latest.proxies.find((item) => item.id === latest.proxyId)?.name,
        detail:
          '当前筛选显示 ' +
          visibleCaptures.length +
          ' 条。清空范围包括未显示的记录，无法撤销。\n' +
          '独立保留标记列表 ' +
          latest.markedCaptures.length +
          ' 条。' +
          (latest.running ? '代理仍将继续采集。' : '代理已停止。'),
        confirm: '清空全部实时记录',
        cancel: '取消',
      });
      if (!approved || version !== revision.current || grant !== controlRevision.current || !control.current) return;
      const next = await opsRequest<ProxyState>('traffic-proxy', 'clear', {
        proxyId: latest.proxyId,
        view: 'list',
        captureVersion: latest.captureVersion,
        running: latest.running,
      });
      if (version !== revision.current) return;
      applyState(next);
      pause(false);
      setSelectedId('');
      resetDirectory();
      setNotice('已清空 ' + latest.captures.length + ' 条实时记录，保留标记 ' + next.markedCaptures.length + ' 条。');
    } catch (e) {
      if (version === revision.current) {
        setError((e as Error).message);
        if (control.current) await load(state.proxyId, true);
      }
    } finally {
      setBusy(false);
    }
  }

  const ruleToFocus = useRef<string | null>(null);
  useEffect(() => {
    if (busy || editingRule || ruleToFocus.current === null) return;
    const id = ruleToFocus.current;
    ruleToFocus.current = null;
    const button = Array.from(rulePanel.current?.querySelectorAll<HTMLButtonElement>('button[data-rule]') ?? []).find(
      (node) => node.dataset.rule === id,
    );
    (button ?? rulePanel.current?.querySelector<HTMLButtonElement>('.run-button'))?.focus();
  }, [state, busy, editingRule]);

  async function saveRule(rule = editingRule) {
    if (!rule || busy || !canEdit) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const next = await opsRequest<ProxyState>('traffic-proxy', 'upsert-rule', {
        ...rule,
        proxyId: currentProxyId,
        view: 'list',
      });
      applyState(next);
      setEditingRule(null);
      setNotice('混沌故障规则已保存。');
      ruleToFocus.current = rule.id || next.rules.find((row) => !rules.some((old) => old.id === row.id))?.id || '';
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function removeRule(rule: ChaosRule) {
    if (
      !(await confirm({
        title: '删除混沌规则？',
        context: rule.name,
        detail: '删除后，匹配「' + rule.pathPattern + '」的请求不再触发此规则。代理仍可继续使用。',
        confirm: '删除规则',
        cancel: '取消',
      }))
    )
      return;
    setBusy(true);
    setError('');
    try {
      const next = await opsRequest<ProxyState>('traffic-proxy', 'remove-rule', {
        proxyId: currentProxyId,
        id: rule.id,
        view: 'list',
      });
      applyState(next);
      ruleToFocus.current =
        next.rules[
          Math.min(
            rules.findIndex((item) => item.id === rule.id),
            next.rules.length - 1,
          )
        ]?.id ?? '';
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function exportHar(id?: string, filtered = false) {
    if (!state || busy || (filtered && !visibleCaptures.length)) return;
    returnToExport();
    const version = ++revision.current;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const scope = id ? '当前请求' : filtered ? '已筛选' : '最新全部';
      let selection: { id?: string; ids?: string[]; captureVersion?: string };
      let count = 1;
      let name = profile?.name || '代理';
      if (id) selection = { id };
      else if (filtered) {
        selection = { ids: visibleCaptures.map((row) => row.id) };
        count = visibleCaptures.length;
      } else {
        const latest = await latestCaptures(state.proxyId);
        if (version !== revision.current) return;
        count = latest.captures.length;
        if (!count) throw Error('当前没有可导出的实时记录。');
        name = latest.proxies.find((item) => item.id === latest.proxyId)?.name || name;
        if (
          !(await confirm({
            title: '导出最新全部 ' + count + ' 条实时记录？',
            context: name,
            detail:
              '包含未筛选的请求，独立标记列表不另加。HAR 可能包含敏感请求数据，请妥善保管。\n' +
              '记录变化时会停止导出，另存当前筛选可固定画面中的记录。',
            confirm: '另存全部 HAR',
            cancel: '取消',
          })) ||
          version !== revision.current
        )
          return;
        selection = { captureVersion: latest.captureVersion };
      }
      const res = await opsRequest<{ text: string; count: number }>('traffic-proxy', 'export-har', {
        ...selection,
        proxyId: state.proxyId,
      });
      if (version !== revision.current) return;
      if (res.count !== count) throw Error('导出记录数已变化，未生成文件。请重新核对。');
      const result = await saveText(res.text, harName(name, localFileTimestamp(), !!id, filtered));
      setNotice(result + ' · ' + scope + ' ' + res.count + ' 条');
    } catch (e) {
      if (version === revision.current) setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveToMock(cap: CaptureEntry) {
    if (!canSaveMock) return;
    if (
      !(await confirm({
        title: '将响应转存到接口模拟服务？',
        context: cap.method + ' ' + cap.path.split('?')[0],
        detail: '不按查询参数区分。请确认响应可共享并检查同路径场景。',
        confirm: '创建模拟接口',
      }))
    )
      return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const saved = await opsRequest<{ id?: string; name: string }>('traffic-proxy', 'save-to-mock', { proxyId: state?.proxyId, id: cap.id });
      setNotice(`已在接口模拟服务中创建「${saved.name}」。`, saved.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copyCurl(cap: CaptureEntry, redact: boolean) {
    const sensitive = (key: string) => /cookie|authorization|token|api[-_]?key|secret/i.test(key);
    const keys = Object.keys(cap.reqHeaders || {}).filter(sensitive);
    if (
      !redact &&
      (keys.length || cap.targetUrl.includes('?') || cap.reqBytes) &&
      !(await confirm({
        title: '复制完整请求？',
        detail: '会复制原始地址和正文。' + (keys.length ? '包含请求头 ' + keys.join('、') + '。' : '') + '请勿分享凭据。',
        confirm: '复制原文',
      }))
    )
      return;
    try {
      const url = new URL(cap.targetUrl);
      url.search = '';
      url.username = '';
      url.password = '';
      const filtered = redact
        ? {
            ...cap,
            targetUrl: url.href,
            reqBody: '',
            reqBodyBase64: '',
            reqHeaders: Object.fromEntries(Object.entries(cap.reqHeaders || {}).filter(([k]) => !sensitive(k))),
          }
        : cap;
      await copyText(toCurl(filtered));
      setNotice(redact ? '已复制 cURL，移除了常见凭据头、查询串和正文。分享前请检查路径及其他请求头。' : 'cURL 已复制。');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function toCurl(cap: CaptureEntry) {
    const quote = (value: string) => "'" + value.replace(/'/g, "'\\''") + "'";
    const hdrs = Object.entries(cap.reqHeaders || {})
      .filter(([k]) => !['host', 'content-length', 'transfer-encoding'].includes(k.toLowerCase()))
      .map(([k, v]) => `-H ${quote(k + ': ' + v)}`);
    const args = ['curl', '-X', cap.method, quote(cap.targetUrl), ...hdrs];
    if (cap.reqBodyBase64) return `printf %s ${quote(cap.reqBodyBase64)} | base64 -d | ${args.join(' ')} --data-binary @-`;
    if (cap.reqBody) args.push('--data-raw', quote(cap.reqBody));
    return args.join(' ');
  }

  const profile = state?.proxies.find((item) => item.id === currentProxyId);
  const longest = captureList.reduce((max, item) => Math.max(max, item.durationMs), 1);
  const selected = currentDetail && 'entry' in currentDetail ? currentDetail.entry : undefined;

  return (
    <section ref={panel} data-plugin-panel="" data-fluid="" className="ops-workspace traffic-workspace capture-surface">
      <header className="ops-toolbar traffic-header">
        <h1 className="sr-only">HTTP 代理与故障注入</h1>
        <div className="traffic-identity">
          {state?.proxies.length ? (
            <select
              className="traffic-switch"
              aria-label="当前代理"
              value={state.proxyId}
              disabled={busy || loading}
              onChange={(e) => void load(e.target.value)}
            >
              {state.proxies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.running ? '运行中' : '已停止'}
                  {p.port ? ' :' + p.port : ''}
                </option>
              ))}
            </select>
          ) : (
            <strong>流量代理</strong>
          )}
          {profile && state && (
            <span title={profile.config.targetOrigin}>
              {routingSummary(profile.config, state.running, state.port, state.listenHost)}
            </span>
          )}
        </div>
        <div className="ops-header-actions">
          <button className="secondary-button" disabled={!state || busy || loading} onClick={() => setManaging(true)}>
            <Settings size={14} />
            代理管理
          </button>
          <button className="secondary-button" onClick={() => void load()} disabled={busy || loading}>
            <RefreshCw size={14} />
            刷新
          </button>
          {state?.running && state.addresses.length > 0 && (
            <button
              className="text-button"
              title={state.addresses.join(' · ')}
              onClick={() =>
                void copyText(state.addresses[state.addresses.length - 1]).then(() => setNotice('代理接入地址已复制。'))
              }
            >
              <Copy size={13} />
              复制地址
            </button>
          )}
          {canControl &&
            state?.proxyId &&
            (state.running ? (
              <MotionButton className="secondary-button" busy={busy} disabled={loading} onClick={() => void toggleProxy(false)}>
                <Square size={14} />
                停止代理
              </MotionButton>
            ) : (
              <MotionButton className="run-button" busy={busy} disabled={loading} onClick={() => void toggleProxy(true)}>
                <Play size={14} />
                启动代理
              </MotionButton>
            ))}
        </div>
      </header>

      {error && (
        <div className="ops-banner-note" data-tone="error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="ops-banner-note" role="status">
          {notice}
          {created && canSaveMock && !workspaceRestriction('mock') && (
            <RelatedLink page="mock" id={created}>查看刚创建的模拟接口</RelatedLink>
          )}
        </div>
      )}

      <div className="ops-toolbar traffic-view">
        <SegmentedControl<ProxyTab>
          label="流量代理视图"
          value={tab}
          options={[
            { value: 'captures', label: `实时流量 (${captures.length})` },
            { value: 'marked', label: `标记列表 (${markedCaptures.length})` },
            { value: 'rules', label: `混沌故障规则 (${rules.length})` },
          ]}
          onChange={changeTab}
        />
        {tab === 'captures' && (captures.length > 0 || paused) && (
          <div className="ops-row-actions">
            {paused && (
              <small role="status">
                显示截至 {refreshed} 的记录，{state?.running ? '采集仍在继续' : '代理已停止'}。
              </small>
            )}
            {(state?.running || paused) && (
              <button
                className="secondary-button"
                disabled={busy || loading}
                onClick={() => {
                  if (paused) void load(proxyId.current, true);
                  else revision.current++;
                  pause(!paused);
                }}
              >
                {paused ? '恢复自动刷新' : '暂停自动刷新'}
              </button>
            )}
            <button
              className="secondary-button"
              disabled={busy || loading || !visibleCaptures.length}
              onClick={() => void exportHar(undefined, true)}
            >
              <Download size={13} />
              另存已筛选 {visibleCaptures.length} 条 HAR
            </button>
            <button className="secondary-button" disabled={busy || loading} onClick={() => void exportHar()}>
              导出最新全部
            </button>
            {canControl && (
              <button className="text-button" disabled={busy || loading || !captures.length} onClick={() => void clearCaptures()}>
                清空实时…
              </button>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <Skeleton kind="list" label="读取代理状态" />
      ) : !state?.proxyId ? (
        <div className="ops-empty">
          {state ? '暂无代理。' + (canEdit ? '打开「代理管理」即可新增代理。' : '') : '暂时无法读取代理状态。'}
        </div>
      ) : tab !== 'rules' ? (
        <div className="ops-split" data-pin={sideBySide} data-wide={wide} {...directory.split}>
          <aside className="ops-card">
            <div className="ops-toolbar">
              <div className="ops-search traffic-search">
                <Search size={14} />
                <input
                  type="search"
                  aria-label="筛选请求"
                  placeholder="如 POST /orders 500 或请求 ID"
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value);
                    setSelectedId('');
                  }}
                />
              </div>
              <select
                className="traffic-switch"
                aria-label="状态码范围"
                value={statusGroup}
                onChange={(e) => {
                  setStatusGroup(e.target.value);
                  setSelectedId('');
                }}
              >
                <option value="">全部状态</option>
                <option value="1">1xx</option>
                <option value="2">2xx</option>
                <option value="3">3xx</option>
                <option value="4">4xx</option>
                <option value="5">5xx</option>
                <option value="0">RST</option>
              </select>
              {(filter.trim() || statusGroup) && (
                <small className="traffic-list-count">
                  {visibleCaptures.length} / {captureList.length} 条
                </small>
              )}
            </div>
            {visibleCaptures.length ? (
              <div key={tab} className="ops-list traffic-queue">
                {visibleCaptures.map((c) => (
                  <div key={c.id} className="traffic-list-row">
                    <button
                      type="button"
                      className="ops-list-item"
                      aria-current={c.id === selectedRow?.id}
                      onClick={(e) => {
                        directory.open(e.currentTarget);
                        setSelectedId(c.id);
                        if (!wide)
                          requestAnimationFrame(() =>
                            panel.current?.querySelector<HTMLButtonElement>('.ops-directory-back')?.focus(),
                          );
                      }}
                    >
                      <div className="ops-list-item-head">
                        <strong title={`${c.method} ${c.path}`}>
                          <code>{c.method}</code> {c.path}
                        </strong>
                        <span
                          className="ops-badge"
                          data-tone={c.status >= 500 || c.status === 0 ? 'danger' : c.status >= 400 ? 'warn' : 'ok'}
                        >
                          {c.status || 'RST'}
                        </span>
                      </div>
                      <small className="capture-timing">
                        <time dateTime={c.startedAt}>{captureTime.format(new Date(c.startedAt))}</time>
                        <span aria-hidden="true">
                          <i style={{ width: Math.max(3, (100 * c.durationMs) / longest) + '%' }} />
                        </span>
                        <span>{c.durationMs} ms</span>
                        <span>{c.resBytes} B</span>
                      </small>
                      {c.fault && <small>{c.fault}</small>}
                    </button>
                    {canEdit ? (
                      <button
                        type="button"
                        className="secondary-button traffic-mark-button"
                        aria-disabled={busy}
                        aria-label={c.mark ? '取消标记' : '标记请求'}
                        title={c.mark ? `取消 ${c.mark.by} 的标记` : '加入共享标记列表'}
                        onClick={() => void toggleMark(c)}
                      >
                        <Star size={15} fill={c.mark ? 'currentColor' : 'none'} />
                      </button>
                    ) : (
                      c.mark && (
                        <span className="traffic-mark-icon" title={`${c.mark.by} 已标记`}>
                          <Star size={15} fill="currentColor" aria-label="已标记" role="img" />
                        </span>
                      )
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="ops-empty">
                {captureList.length
                  ? '没有符合筛选条件的请求。'
                  : tab === 'marked'
                    ? '暂无共享标记。标记实时流量中的请求后，同事可在这里查看。'
                    : '暂无抓包。将请求发往已启动代理的接入地址即可查看。'}
              </div>
            )}
            {captureList.length > 0 && (
              <footer className="ops-toolbar">
                <small>
                  {tab === 'captures'
                    ? paused
                      ? '已暂停自动刷新'
                      : state.running
                        ? '实时接收 · 每 2.5 秒刷新'
                        : '代理已停止'
                    : '共享标记'}
                </small>
                <small>共 {captureList.length} 条</small>
              </footer>
            )}
          </aside>

          <div className="ops-card traffic-detail">
            <div className="ops-toolbar capture-navigation">
              {!wide && directory.back}
              <strong>请求详情</strong>
              {wide && (
                <button className="text-button capture-pin" aria-pressed={sideBySide} onClick={() => pin(!sideBySide)}>
                  {sideBySide ? '收起记录' : '并排查看记录'}
                </button>
              )}
            </div>
            {!selectedRow ? (
              <div className="ops-empty">
                {selectedId ? '这条请求已移出当前列表，请重新选择。' : '选择一条抓包记录查看请求和响应。'}
              </div>
            ) : (
              <>
                <div className="capture-status" data-error={!selectedRow.status || selectedRow.status >= 400}>
                  <div>
                    <strong className="capture-summary">{statusTitle(selectedRow.status)}</strong>
                    <details className="capture-path">
                      <summary>
                        <code>{selectedRow.method}</code> {selectedRow.path}
                      </summary>
                    </details>{' '}
                    <span className="ops-badge" data-tone={selectedRow.status >= 400 || !selectedRow.status ? 'danger' : 'ok'}>
                      {selectedRow.status || 'TCP_RESET'}
                    </span>{' '}
                    <span className="ops-badge">{selectedRow.durationMs} ms</span>
                    {selectedRow.fault && (
                      <span className="ops-badge" data-tone="warn">
                        <ShieldAlert size={12} />
                        {selectedRow.fault}
                      </span>
                    )}
                  </div>
                  <div className="ops-row-actions">
                    {canEdit && (
                      <button
                        type="button"
                        className="secondary-button"
                        aria-disabled={busy}
                        onClick={() => void toggleMark(selectedRow)}
                      >
                        <Star size={14} fill={selectedRow.mark ? 'currentColor' : 'none'} />
                        {selectedRow.mark ? '取消标记' : '标记请求'}
                      </button>
                    )}
                    <button
                      className="secondary-button"
                      onClick={() => void copyText(selectedRow.id).then(() => setNotice('抓包 ID 已复制。'))}
                    >
                      <Copy size={13} />
                      复制抓包 ID
                    </button>
                    {selected && (
                      <button
                        className="secondary-button"
                        disabled={selected.reqBodyIncomplete}
                        title={selected.reqBodyIncomplete ? '请求正文超出采集范围' : undefined}
                        onClick={() => void copyCurl(selected, false)}
                      >
                        <Copy size={13} />
                        复制 cURL
                      </button>
                    )}
                    {selected && (
                      <button
                        className="secondary-button"
                        title="去掉常见凭据头、查询串和正文"
                        onClick={() => void copyCurl(selected, true)}
                      >
                        复制精简 cURL
                      </button>
                    )}
                    <button className="secondary-button" disabled={busy} onClick={() => void exportHar(selectedRow.id)}>
                      <Download size={13} />
                      单条 HAR
                    </button>
                    {canSaveMock && selected && (
                      <button
                        className="run-button"
                        disabled={busy || !!selected.resBodyNote}
                        title={selected.resBodyNote}
                        onClick={() => void saveToMock(selected)}
                      >
                        <Workflow size={13} />
                        转存 Mock
                      </button>
                    )}
                  </div>
                </div>
                <small className="traffic-body-note">
                  抓包时间 {new Date(selectedRow.startedAt).toLocaleDateString('zh-CN')}{' '}
                  {captureTime.format(new Date(selectedRow.startedAt))}
                  {selectedRow.mark &&
                    ` · ${selectedRow.mark.by} 于 ${new Date(selectedRow.mark.at).toLocaleString('zh-CN', { hour12: false })} 标记`}
                  {selected && ` · 上游 ${selected.targetUrl}`}
                </small>
                {selected ? (
                  <>
                    {selected.error && (
                      <div className="ops-banner-note" data-tone="error">
                        {selected.error}
                      </div>
                    )}
                    <CaptureMessage key={selected.id} capture={selected} />
                  </>
                ) : currentDetail && 'error' in currentDetail ? (
                  <div className="ops-banner-note" data-tone="error" role="alert">
                    {currentDetail.error}
                    <button className="secondary-button" onClick={() => setDetailRetry((value) => value + 1)}>
                      重试
                    </button>
                  </div>
                ) : (
                  <Skeleton kind="list" label="读取请求和响应" />
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="ops-card traffic-rules" ref={rulePanel}>
          <div className="ops-toolbar">
            <strong>按路径注入弱网延迟、随机 5xx、TCP 断流或热改写 JSON 响应</strong>
            {canEdit && (
              <MotionButton className="run-button" onClick={() => setEditingRule({ ...emptyRule })}>
                <Plus size={14} />
                新增混沌规则
              </MotionButton>
            )}
          </div>
          {rules.length ? (
            <div className="ops-table-wrap">
              <table className="ops-table">
                <thead>
                  <tr>
                    <th>规则名称</th>
                    <th>匹配路径</th>
                    <th>故障类型</th>
                    <th>命中率</th>
                    <th>状态</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {rules.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.name}</strong>
                      </td>
                      <td>
                        <code>{r.pathPattern || '*'}</code>
                      </td>
                      <td>
                        <span className="ops-badge" data-tone="warn">
                          {faultLabels[r.kind]}
                        </span>
                      </td>
                      <td>{r.rate}%</td>
                      <td>
                        <span className="ops-badge" data-tone={r.enabled ? 'ok' : undefined}>
                          {r.enabled ? '生效中' : '已停用'}
                        </span>
                      </td>
                      <td>
                        <div className="ops-row-actions">
                          {canEdit && (
                            <button
                              data-rule={r.id}
                              disabled={busy}
                              className="text-button"
                              onClick={() => setEditingRule({ ...r })}
                            >
                              编辑
                            </button>
                          )}
                          {canEdit && (
                            <button
                              className="text-button"
                              disabled={busy}
                              onClick={() => void saveRule({ ...r, enabled: !r.enabled })}
                            >
                              {r.enabled ? '停用' : '启用'}
                            </button>
                          )}
                          {canEdit && (
                            <button className="text-button" onClick={() => void removeRule(r)}>
                              <Trash2 size={13} />
                              删除
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ops-empty">暂无混沌故障规则，点击「新增混沌规则」开始模拟弱网与异常。</div>
          )}
        </div>
      )}

      {managing && state && (
        <ProxySettings
          state={state}
          canEdit={canEdit}
          canControl={canControl}
          close={() => setManaging(false)}
          onSaved={(next, message) => {
            applyState(next);
            setManaging(false);
            setError('');
            setNotice(message);
          }}
        />
      )}

      {editingRule && (
        <Modal
          className="traffic-rule"
          title={editingRule.id ? '编辑混沌故障规则' : '新增混沌故障规则'}
          closeLabel="关闭"
          close={() => setEditingRule(null)}
          draft={editingRule}
          busy={busy}
          feedback={error}
          wide
          footer={
            <footer>
              <small className="traffic-rule-scope">
                {editingRule.enabled ? '启用' : '停用'} · {editingRule.methods.join(' / ') || '*'}{' '}
                {editingRule.pathPattern || '/api/'} · {editingRule.rate}%
              </small>
              <ModalCancel>取消</ModalCancel>
              <MotionButton className="run-button" busy={busy} onClick={() => void saveRule()}>
                保存规则
              </MotionButton>
            </footer>
          }
        >
          <div className="ops-form-grid">
            <label className="ops-field full">
              规则名称
              <input
                value={editingRule.name}
                onChange={(e) => setEditingRule({ ...editingRule, name: e.target.value })}
                placeholder="例如：支付接口随机 503"
              />
            </label>
            <label className="ops-field full">
              路径正则或前缀
              <input
                value={editingRule.pathPattern}
                onChange={(e) => setEditingRule({ ...editingRule, pathPattern: e.target.value })}
                placeholder="/api/pay"
              />
            </label>
            <label className="ops-field">
              故障类型
              <select
                value={editingRule.kind}
                onChange={(e) => setEditingRule({ ...editingRule, kind: e.target.value as ChaosRule['kind'] })}
              >
                <option value="delay">延迟抖动 (ms)</option>
                <option value="status">直接返回指定状态码</option>
                <option value="throttle">弱网限速 (KB/s)</option>
                <option value="reset">TCP Reset 中途断流</option>
                <option value="patch-json">热改写 JSON 响应字段</option>
              </select>
            </label>
            <label className="ops-field">
              触发概率 (0–100%)
              <input
                type="number"
                min="0"
                max="100"
                value={editingRule.rate}
                onChange={(e) => setEditingRule({ ...editingRule, rate: Number(e.target.value) })}
              />
            </label>
            {editingRule.kind === 'delay' && (
              <>
                <label className="ops-field">
                  固定延迟 (ms)
                  <input
                    type="number"
                    min="0"
                    max="30000"
                    value={editingRule.delayMs}
                    onChange={(e) => setEditingRule({ ...editingRule, delayMs: Number(e.target.value) })}
                  />
                </label>
                <label className="ops-field">
                  随机抖动 (ms)
                  <input
                    type="number"
                    min="0"
                    max="15000"
                    value={editingRule.jitterMs}
                    onChange={(e) => setEditingRule({ ...editingRule, jitterMs: Number(e.target.value) })}
                  />
                </label>
              </>
            )}
            {editingRule.kind === 'status' && (
              <>
                <label className="ops-field">
                  HTTP 状态码
                  <input
                    type="number"
                    min="200"
                    max="599"
                    value={editingRule.statusCode}
                    onChange={(e) => setEditingRule({ ...editingRule, statusCode: Number(e.target.value) })}
                  />
                </label>
                <label className="ops-field full">
                  响应正文
                  <textarea
                    value={editingRule.responseBody}
                    onChange={(e) => setEditingRule({ ...editingRule, responseBody: e.target.value })}
                  />
                </label>
              </>
            )}
            {editingRule.kind === 'throttle' && (
              <label className="ops-field">
                限速带宽 (KB/s)
                <input
                  type="number"
                  min="1"
                  max="10000"
                  value={editingRule.throttleKbps}
                  onChange={(e) => setEditingRule({ ...editingRule, throttleKbps: Number(e.target.value) })}
                />
              </label>
            )}
            {editingRule.kind === 'patch-json' && (
              <label className="ops-field full">
                合并到 JSON 响应的对象补丁
                <textarea
                  value={editingRule.jsonPatch}
                  onChange={(e) => setEditingRule({ ...editingRule, jsonPatch: e.target.value })}
                  placeholder='{"balance":0,"maintenance":true}'
                />
              </label>
            )}
            <label className="ops-check-row full">
              <input
                type="checkbox"
                className="form-check"
                checked={editingRule.enabled}
                onChange={(e) => setEditingRule({ ...editingRule, enabled: e.target.checked })}
              />
              <span>立即启用此规则</span>
            </label>
          </div>
        </Modal>
      )}
    </section>
  );
}
