import { archiveInput, findArchiveFolder, type ArchiveSeed } from './archive-path';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SegmentedControl,
  HostPathPicker,
  type RemoteDirectory,
  Skeleton,
  remoteRequest,
  opsRequest,
  isOpsDesktop,
  Modal,
  useBeforeUnload,
  useConfirmation,
} from './archive-plugin-api';
import ArchiveFolderAuthorization, { DirectoryField } from './ArchiveFolderAuthorization';
import ArchiveSourcePicker, { projectFolderPath } from './ArchiveSourcePicker';
import {
  Bookmark,
  Plus,
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  FileArchive,
  Folder,
  FolderOpen,
  FolderTree,
  Layers3,
  PackageOpen,
  Play,
  Save,
  History,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { ArchiveJobs, ArchivePreview, ArchiveSearch, type Job, type Preview } from './ArchiveResults';
import { captureScope, scopeFor, type ArchiveScope } from './archive-scope';
import './project-archive.css';

const shortcuts = ['.git', 'target', 'build', '.gradle', '.idea', '.vscode', 'out', '__pycache__'];
type Rule = {
  rootId: string;
  folder: string[];
  mode: 'children' | 'current';
  projects: string[];
  separate: boolean;
  format: 'zip' | 'tar.gz';
  level: number;
  hidden: boolean;
  env: boolean;
  excludes: { name: string; scope: 'first' | 'any' | 'path' }[];
  encrypt: boolean;
  splitMiB: number;
  saveOutput: boolean;
  outputPath: string;
  outputRef: string;
};
type Root = {
  id: string;
  label: string;
  host: string;
  mode: string;
  platform: string;
  path?: string;
  hostId?: string;
};
export type ArchiveState = {
  roots: Root[];
  hosts: { id: string; name: string; mode: string }[];
  jobs: Job[];
  presets: { id: string; name: string; rule: Rule; editable: boolean }[];
};
let deviceKey: string | undefined;
function presetDevice() {
  if (!deviceKey) {
    try {
      deviceKey = localStorage.getItem('devkit.archive.rule-device') || requestId();
      localStorage.setItem('devkit.archive.rule-device', deviceKey);
    } catch {
      deviceKey = requestId();
    }
  }
  return deviceKey;
}
async function request<T>(action: string, value: unknown = {}): Promise<T> {
  if (!isOpsDesktop())
    return remoteRequest<T>('project-archive', action, {
      ...(value as object),
      presetDevice: presetDevice(),
    });
  return opsRequest<T>('project-archive', action, value);
}
function defaultRule(root?: Root, level = 6): Rule {
  return {
    rootId: root?.id || '',
    folder: [],
    mode: 'current',
    projects: [],
    separate: false,
    format: root?.platform === 'win32' ? 'zip' : 'tar.gz',
    level,
    hidden: false,
    env: true,
    excludes: ['node_modules', 'dist', '.vite', 'devkit-vite-cache'].map((name) => ({ name, scope: 'any' })),
    encrypt: false,
    splitMiB: 0,
    saveOutput: false,
    outputPath: '',
    outputRef: '',
  };
}
function browseFolder(id: string, folder: string[]) {
  return request<string[]>('browse', { ...defaultRule(), rootId: id, folder });
}
function requestId() {
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
export default function ProjectArchive({
  active,
  access,
  seed,
  recovery,
}: {
  active: boolean;
  access?: { create: boolean; download: boolean };
  seed?: ArchiveSeed;
  recovery: {
    dirty?: boolean;
    draft?: { rule: Rule; presetId: string; presetName: string; password: string; newName: string; seed?: ArchiveSeed };
  };
}) {
  const confirm = useConfirmation();
  const admin = isOpsDesktop(),
    create = access?.create ?? admin,
    download = access?.download ?? admin;
  const [state, setState] = useState<ArchiveState>(),
    [rule, setRule] = useState<Rule>(() => recovery.draft?.rule ?? defaultRule()),
    [dirs, setDirs] = useState<string[]>([]);
  const [preview, setPreview] = useState<Preview>(),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(''),
    [loadError, setLoadError] = useState(''),
    [notice, setNotice] = useState('');
  const [filter, setFilter] = useState(''),
    [page, setPage] = useState(0),
    [newName, setNewName] = useState(recovery.draft?.newName ?? ''),
    [presetName, setPresetName] = useState(recovery.draft?.presetName ?? ''),
    [password, setPassword] = useState(recovery.draft?.password ?? '');
  const [authorizationPath, setAuthorizationPath] = useState<string>();
  const [resultId, setResultId] = useState('');
  const [resultsOpen, setResultsOpen] = useState(false);
  const [scopes, setScopes] = useState(() => new Map<string, ArchiveScope>());
  useEffect(() => {
    setScopes((previous) => {
      if (!previous.size) return previous;
      const retained = new Map<string, ArchiveScope>();
      if (create && state) {
        const roots = new Set(state.roots.map((r) => r.id));
        for (const job of state.jobs) {
          const scope = scopeFor(previous, job);
          if (scope && roots.has(scope.rootId)) retained.set(job.id, scope);
        }
      }
      return retained.size === previous.size ? previous : retained;
    });
  }, [create, state]);
  const [outputPicker, setOutputPicker] = useState(false);
  const [choosingPath, setChoosingPath] = useState(false);
  const [listedPath, setListedPath] = useState('');
  const [attempt, retryBrowse] = useState(0);
  const nameInput = useRef<HTMLInputElement>(null);
  const focusName = useRef(false);
  const [downloading, setDownloading] = useState(false);
  const [panel, setPanel] = useState<'rules' | 'exclude' | 'options' | 'preview' | null>(null);

  const [section, setSection] = useState<'projects' | 'settings'>('projects');
  const [presetId, setPresetId] = useState(recovery.draft?.presetId ?? '');
  const [presetFilter, setPresetFilter] = useState('');
  const root = state?.roots.find((r) => r.id === rule.rootId);
  const selected = state?.presets.find((p) => p.id === presetId);
  const baseline = selected?.rule ?? defaultRule();
  const modified =
    presetName.trim() !== (selected?.name ?? '') ||
    (Object.keys(rule) as (keyof Rule)[]).some((key) => JSON.stringify(rule[key]) !== JSON.stringify(baseline[key]));
  const dirty = create && (modified || !!password);
  useBeforeUnload(dirty);

  const [recent, setRecent] = useState<Pick<Rule, 'rootId' | 'folder'>[]>([]);
  const [depth, setDepth] = useState<'first' | 'any'>('any');
  const steps = useRef<HTMLElement>(null);
  const exclusionOrigin = useRef<string>('');
  useEffect(() => {
    if (panel !== 'exclude' || !exclusionOrigin.current) return;
    const name = exclusionOrigin.current;
    const id = requestAnimationFrame(() => {
      const row = Array.from(exclusionList.current?.querySelectorAll('code') ?? []).find(
        (item) => item.textContent === name,
      );
      row?.parentElement?.querySelector<HTMLElement>('select, button')?.focus();
      exclusionOrigin.current = '';
    });
    return () => cancelAnimationFrame(id);
  }, [panel]);
  const exclusionList = useRef<HTMLDivElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const goTo = (next: typeof section) => {
    setResultsOpen(false);
    setSection(next);
    requestAnimationFrame(() => steps.current?.querySelector<HTMLButtonElement>('[aria-current=step]')?.focus());
  };
  const allowReplace = useCallback(
    (action: 'new' | 'switch' | 'execute' | 'external', target = '', authorize = false) =>
      !(dirty || newName.trim()) ||
      confirm({
        title: '放弃当前打包规则的修改？',
        detail: (
          <>
            当前规则还有未保存的内容。
            <span className="ar-confirm-target">当前规则　{presetName.trim() || selected?.name || '未命名规则'}</span>
            {target && (
              <span className="ar-confirm-target">
                {action === 'external' ? '项目来源' : action === 'execute' ? '执行规则' : '切换到'}　{target}
              </span>
            )}
            {action === 'new'
              ? '放弃后将新建一条空白规则。'
              : action === 'execute'
                ? '将使用已保存的版本执行。加密规则需要先填写本次密码。'
                : action === 'switch'
                  ? '放弃后载入目标规则的来源、范围和归档设置。'
                  : authorize
                    ? '此路径尚未授权。下一步将打开文件夹授权窗口。'
                    : '放弃后将从该项目路径建立新规则。'}
          </>
        ),
        confirm: '放弃修改',
      }),
    [confirm, dirty, newName, presetName, selected?.name],
  );
  const stateRead = useRef(0);
  const [stateAttempt, retryState] = useState(0);
  const update = (fields: Partial<Rule>) => {
    generation.current++;
    setRule((r) => ({ ...r, ...fields }));
    setPreview(undefined);
    setNotice('');
  };
  const refresh = useCallback(async () => {
    const version = ++stateRead.current;
    const data = await request<ArchiveState>('get');
    if (version === stateRead.current) setState(data);
    return data;
  }, []);
  const generation = useRef(0),
    running = useRef(false),
    lastSeed = useRef<typeof seed>(recovery.draft?.seed);
  // The host keeps this tab-local object across disable, upgrade and re-enable.
  // Never write the password or the unsaved rule to disk.
  useEffect(() => {
    if (state) recovery.dirty = !!(dirty || newName);
    if (state)
      recovery.draft =
        dirty || newName ? { rule, presetId, presetName, password, newName, seed: lastSeed.current } : undefined;
  }, [state, recovery, dirty, rule, presetId, presetName, password, newName]);
  const runningIds = JSON.stringify(state?.jobs.filter((j) => !j.finished).map((j) => j.id) ?? []);
  useEffect(() => {
    if (!active) return;
    let disposed = false;
    const load = async () => {
      const version = ++stateRead.current;
      try {
        const data = await request<ArchiveState>('get');
        if (!disposed && version === stateRead.current) {
          setLoadError('');
          setState(data);
          setRule((r) => {
            if (!r.rootId || data.roots.some((item) => item.id === r.rootId)) return r;
            return defaultRule();
          });
        }
      } catch (e) {
        if (!disposed && version === stateRead.current) setLoadError((e as Error).message);
      }
    };
    void load();
    return () => {
      disposed = true;
    };
  }, [active, stateAttempt]);
  useEffect(() => {
    const jobIds: string[] = JSON.parse(runningIds);
    if (!active || !jobIds.length) return;
    let disposed = false;
    let timer: number;
    let delay = 1000;
    let previous = '';
    const poll = async () => {
      const version = stateRead.current;
      try {
        if (document.hidden) return;
        const { jobs } = await request<Pick<ArchiveState, 'jobs'>>('get', { jobIds });
        if (disposed || version !== stateRead.current) return;
        const revision = JSON.stringify(jobs);
        setLoadError('');
        if (revision === previous) {
          delay = Math.min(delay * 2, 5000);
          return;
        }
        previous = revision;
        delay = 1000;
        const updates = new Map(jobs.map((j) => [j.id, j]));
        const requested = new Set(jobIds);
        setState(
          (current) =>
            current && {
              ...current,
              // Omit jobs that expired or are no longer accessible.
              jobs: current.jobs.flatMap((j) => (requested.has(j.id) ? (updates.get(j.id) ?? []) : j)),
            },
        );
      } catch (e) {
        if (!disposed && version === stateRead.current) setLoadError((e as Error).message);
      } finally {
        if (!disposed) timer = window.setTimeout(() => void poll(), delay);
      }
    };
    timer = window.setTimeout(() => void poll(), 1000);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
    };
  }, [active, runningIds]);
  useEffect(() => {
    if (!active || !state || !seed || lastSeed.current === seed) return;
    lastSeed.current = seed;
    seed.consume?.();
    const input = archiveInput(seed);
    if (!input) {
      setError('请在打包命令后填写项目的绝对路径。');
      return;
    }
    const match = findArchiveFolder(state.roots, input.path);
    if (!match) {
      if (admin)
        void (async () => {
          if ((await allowReplace('external', input.path, true)) && lastSeed.current === seed)
            setAuthorizationPath(input.path);
        })();
      return;
    }
    void (async () => {
      if (!(await allowReplace('external', input.path)) || lastSeed.current !== seed) return;
      setSection('projects');
      setResultsOpen(false);
      setPanel(null);
      setNewName('');
      setChoosingPath(false);
      setError('');
      setNotice('');
      setPresetId('');
      setPresetName('');
      setPassword('');
      setPreview(undefined);
      setRule({ ...defaultRule(match.root, input.level), folder: match.folder });
      setAuthorizationPath(undefined);
    })();
  }, [active, admin, allowReplace, seed, state]);
  const folderKey = JSON.stringify(rule.folder);
  const browseKey = JSON.stringify([rule.rootId, rule.folder]);
  useEffect(() => {
    generation.current++;
    setListedPath('');
    setPreview(undefined);
    setFilter('');
    setPage(0);
    setDirs([]);
    if (!active || !create || !rule.rootId) {
      setLoading(false);
      return;
    }
    let disposed = false;
    setLoading(true);
    request<string[]>('browse', { ...rule, hidden: false })
      .then((list) => {
        if (disposed) return;
        setDirs(list);
        setListedPath(browseKey);
      })
      .catch((e) => {
        if (!disposed) setError(e.message);
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, [active, create, browseKey, attempt]);
  async function act(fn: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  function newDraft(next?: Root, level?: number) {
    setResultsOpen(false);
    setChoosingPath(false);
    setRule(defaultRule(next, level));
    setPresetId('');
    setPresetName('');
    setPassword('');
    setPreview(undefined);
    setNewName('');
    setSection('projects');
    setNotice('');
    setError('');
    setFilter('');
    setPage(0);
  }
  function choosePath(rootId: string, folder: string[]) {
    setRecent((items) =>
      [
        { rootId, folder },
        ...items.filter((item) => item.rootId !== rootId || JSON.stringify(item.folder) !== JSON.stringify(folder)),
      ].slice(0, 4),
    );
    setLoading(true);
    setDirs([]);
    setError('');
    const next = state?.roots.find((r) => r.id === rootId);
    const outputHost = (r?: Root) => (r?.mode === 'share' ? '' : r?.hostId || '');
    const keepPath = admin && outputHost(root) === outputHost(next) && !!rule.outputPath;
    update({
      rootId,
      folder,
      ...(!root && { format: defaultRule(next).format }),
      projects: [],
      ...(rootId !== rule.rootId && {
        outputPath: keepPath ? rule.outputPath : '',
        outputRef: '',
        saveOutput: keepPath,
      }),
    });
  }
  function changeOutput(outputPath: string) {
    update({ outputPath, outputRef: '', saveOutput: !!outputPath.trim() });
  }
  function browseOutput() {
    if (root?.hostId && root.mode !== 'share') {
      setOutputPicker(true);
      return;
    }
    void act(async () => {
      const selected = await request<string>('choose-directory', { purpose: 'output' });
      if (selected) changeOutput(selected);
    });
  }
  useEffect(() => {
    if (focusName.current) {
      nameInput.current?.focus();
      focusName.current = false;
    }
  });
  async function start(input: Rule, name: string, scan?: Preview) {
    if (input.encrypt && (password.length < 8 || password.length > 256))
      throw new Error('请输入本次 ZIP 密码（8–256 字）。');
    const result = await request<Job>('start', {
      ...input,
      ruleName: name.trim(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      password: input.encrypt ? password : undefined,
      requestId: requestId(),
    });
    setPassword('');
    const data = await refresh();
    if (data.jobs.some((job) => job.id === result.id && job.rootId === input.rootId)) {
      const scope = captureScope(input, result.created, scan?.items);
      setScopes((previous) => new Map(previous).set(result.id, scope));
    }
    setPanel(null);
    setResultId(result.id);
    setChoosingPath(false);
    setResultsOpen(true);
    setNotice('');
  }
  const filtered = dirs.filter(
    (n) => (!rule.hidden || !n.startsWith('.')) && n.toLocaleLowerCase().includes(filter.toLocaleLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / 50));
  const currentPage = Math.min(page, pages - 1);
  const resetPreset = (p: ArchiveState['presets'][number]) => {
    if (resultsOpen) setSection('projects');
    setResultsOpen(false);
    setNewName('');
    setPage(0);
    setFilter('');
    setChoosingPath(false);
    setRule(p.rule);
    setPresetId(p.id);
    setPanel(null);
    setNotice('');
    setError('');
    setPresetName(p.name);
    setPassword('');
    setPreview(undefined);
  };
  async function saveRule() {
    const name = presetName.trim();
    let id = presetId;
    if (selected?.editable) {
      await request('save-preset', { ...rule, id, name });
    } else {
      id = (await request<ArchiveState['presets'][number]>('create-preset', { ...rule, name })).id;
    }
    const data = await refresh();
    const saved = data.presets.find((p) => p.id === id);
    if (saved) {
      setPresetId(saved.id);
      setPresetName(saved.name);
      setRule(saved.rule);
    }
    setNotice('规则已保存。');
  }
  async function removePreset(preset: ArchiveState['presets'][number]) {
    const approved = await confirm({
      title: '删除打包规则？',
      detail: (
        <>
          <strong className="ar-confirm-target">{preset.name}</strong>
          仅删除这条规则。授权文件夹仍可供其他规则使用。
        </>
      ),
      confirm: '删除规则',
      cancel: '取消',
    });
    if (!approved) return;
    void act(async () => {
      await request('delete-preset', { id: preset.id });
      await refresh();
      if (preset.id === presetId) newDraft();
      setNotice('规则已删除。');
    });
  }
  async function removeSource(source: Root) {
    const approved = await confirm({
      title: '撤销文件夹授权？',
      detail: (
        <>
          将撤销以下位置的授权
          <strong className="ar-confirm-target">
            {source.host} · {(source.mode !== 'share' && source.path) || source.label}
          </strong>
          使用此授权的规则将被删除。
          <br />
          正在进行的相关执行将停止。
        </>
      ),
      confirm: '撤销授权',
      cancel: '取消',
    });
    if (!approved) return;
    void act(async () => {
      await request('remove-root', { id: source.id });
      const data = await refresh();
      setRecent((items) => items.filter((item) => item.rootId !== source.id));
      if (rule.rootId === source.id) newDraft();
      else if (presetId && !data.presets.some((p) => p.id === presetId)) setPresetId('');
      setNotice('文件夹授权已撤销。');
    });
  }
  const count = !root ? 0 : rule.mode === 'current' ? 1 : rule.projects.length;
  const invalidVolume = !!rule.splitMiB && (!Number.isInteger(rule.splitMiB) || rule.splitMiB < 0 || rule.splitMiB > 4096);
  const invalidPassword = rule.encrypt && (password.length < 8 || password.length > 256);
  useEffect(() => {
    if (panel === 'options' && rule.encrypt) {
      const id = requestAnimationFrame(() => passwordInput.current?.focus());
      return () => cancelAnimationFrame(id);
    }
  }, [panel, rule.encrypt]);
  const ready = !invalidVolume && !!root && listedPath === browseKey && !loading && count > 0;
  function savedProjectPath(rule: Rule) {
    const source = state?.roots.find((r) => r.id === rule.rootId);
    return source ? projectFolderPath(source, rule.folder) : '';
  }
  const projectPath = root ? projectFolderPath(root, rule.folder) : '';
  const previewOrigin = useRef<HTMLElement | null>(null);
  const optionsAction = useRef<HTMLButtonElement>(null);
  const close = () => {
    setPanel(null);
    if (panel === 'preview') {
      const trigger = previewOrigin.current;
      requestAnimationFrame(() => {
        if (trigger?.isConnected && !document.querySelector('dialog[open]')) trigger.focus();
      });
    }
    if (panel === 'options') setError('');
  };
  function run() {
    if (invalidPassword) {
      setSection('settings');
      setResultsOpen(false);
      setPanel('options');
      setError('请输入本次 ZIP 密码（8–256 字）。');
    } else void act(() => start(rule, presetName, preview));
  }
  function loadPreview(excludes = rule.excludes) {
    void act(async () => {
      const seq = generation.current;
      const result = await request<Preview>('preview', { ...rule, excludes });
      if (seq !== generation.current) return;
      // Only change the draft after the new preview succeeds. A failed scan
      // leaves the old preview and its corresponding exclusions together.
      if (excludes !== rule.excludes) update({ excludes });
      setPreview(result);
    });
  }
  function showPreview() {
    // The scan disables the triggering button before the dialog mounts.
    previewOrigin.current =
      panel === 'options'
        ? optionsAction.current
        : document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    setPanel('preview');
    setPreview(undefined);
    loadPreview();
  }
  const panelTitles = {
    rules: '切换打包规则',
    exclude: '排除规则',
    options: '归档选项',
    preview: '归档预览',
  };

  const step = panel === 'preview' ? 3 : resultsOpen ? 4 : section === 'settings' ? 2 : 1;
  const title = presetName.trim() || '新规则';
  const status = selected ? (modified ? '已修改' : '已保存') : '新规则';
  const separate = rule.mode === 'children' && rule.separate;
  const packages = separate ? count : count ? 1 : 0;
  const scopeTitle = rule.mode === 'current' ? '整个项目文件夹' : '已选 ' + count + ' 个子目录';
  const recentFolders = recent.flatMap((item) => {
    const source = state?.roots.find((r) => r.id === item.rootId);
    if (!source || (source.id === rule.rootId && JSON.stringify(item.folder) === folderKey)) return [];
    return [{ ...item, label: source.host + ' · ' + projectFolderPath(source, item.folder) }];
  });
  const excludeChecks = (
    <div className="ar-switches">
      <label>
        <input type="checkbox" checked={rule.env} onChange={(e) => update({ env: e.target.checked })} />
        排除 .env 和 .env.*，保留 .env.example
      </label>
      <label>
        <input
          type="checkbox"
          checked={rule.hidden}
          onChange={(e) => {
            update({
              hidden: e.target.checked,
              projects: e.target.checked ? rule.projects.filter((n) => !n.startsWith('.')) : rule.projects,
            });
          }}
        />
        递归忽略点目录（包括 .git）
      </label>
    </div>
  );
  const workingRoot = root || state?.roots[0];
  const activePath = workingRoot ? projectFolderPath(workingRoot, []) : '';
  return (
    <section className="project-archive">
      {!create && <h1 className="sr-only">代码项目打包</h1>}
      {error && !panel && (
        <p className="ar-alert" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="ar-notice" role="status">
          <Check size={15} />
          {notice}
        </p>
      )}
      {loadError && (
        <p className="ar-alert" role="alert">
          {loadError}{' '}
          <button
            className="text-button"
            onClick={() => {
              setLoadError('');
              retryState((value) => value + 1);
            }}
          >
            重新读取
          </button>
        </p>
      )}
      {!state && !loadError && <Skeleton kind="list" label="正在读取打包规则…" />}
      {create && state && (
        <>
          <div className="ar-toolbar" role="group" aria-label="打包规则操作">
            <div className="ar-rule-title">
              <span className="ar-icon">
                <FileArchive />
              </span>
              <h1>{title}</h1>
              {selected && <small>{status}</small>}
            </div>
            <div className="ar-actions">
              <button
                disabled={busy}
                onClick={async () => {
                  if (!(await allowReplace('new'))) return;
                  focusName.current = true;
                  newDraft();
                }}
              >
                <Plus />
                新建规则
              </button>
              {!!state.presets.length && (
                <button
                  disabled={busy}
                  onClick={() => {
                    setPresetFilter('');
                    setPanel('rules');
                  }}
                >
                  <ChevronDown />
                  切换规则
                </button>
              )}
              <button disabled={busy || !ready || !presetName.trim()} onClick={() => void act(saveRule)}>
                <Save />
                {selected && !selected.editable ? '另存为我的规则' : '保存规则'}
              </button>
              {selected?.editable && (
                <button disabled={busy} onClick={() => removePreset(selected)}>
                  <Trash2 />
                  删除规则
                </button>
              )}
            </div>
          </div>
          <nav className="ar-steps" aria-label="打包步骤" ref={steps}>
            {(['项目来源', '归档与排除', '预览', '成品'] as const).map((label, i) => (
              <button
                key={label}
                aria-current={step === i + 1 ? 'step' : undefined}
                disabled={busy || (i === 1 && !root) || (i === 2 && !ready) || (i === 3 && !state.jobs.length)}
                onClick={() =>
                  i === 3 ? setResultsOpen(true) : i === 2 ? showPreview() : goTo(i === 1 ? 'settings' : 'projects')
                }
              >
                <span>{i + 1}</span>
                {label}
              </button>
            ))}
          </nav>
          <fieldset className="ar-grid" data-section={section} disabled={busy} hidden={resultsOpen}>
            <section className="ar-card ar-projects" hidden={section !== 'projects'}>
              <div className="ar-card-heading">
                <span className="ar-icon">
                  <FolderOpen />
                </span>
                <h2>来源与保存位置</h2>
                <small>{workingRoot && (!admin || workingRoot.hostId) ? workingRoot.host : '本机'}</small>
              </div>
              <div className="ar-grants" aria-label="文件夹授权管理">
                {workingRoot ? (
                  <>
                    <div className="ar-delivery">
                      <FolderTree />
                      <div>
                        <strong>{workingRoot.label}</strong>
                        <small>{activePath}</small>
                      </div>
                    </div>
                    {admin && (
                      <details>
                        <summary>管理授权 · {state.roots.length}</summary>
                        <ul className="ar-scroll ar-grant-list">
                          {state.roots.map((r) => (
                            <li key={r.id}>
                              <div>
                                <strong>{r.label}</strong>
                                <small>
                                  {r.host}
                                  {r.path && r.mode !== 'share' && ' · ' + r.path}
                                </small>
                              </div>
                              <button disabled={busy} aria-label={'撤销授权 ' + r.label} onClick={() => removeSource(r)}>
                                撤销授权
                              </button>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </>
                ) : (
                  <small>{admin ? '请先授权一个项目所在的文件夹。' : '请联系管理员授权文件夹。'}</small>
                )}
                {admin && (
                  <button
                    className={workingRoot ? 'ar-link' : 'ar-primary'}
                    disabled={busy}
                    onClick={() => setAuthorizationPath('')}
                  >
                    <Plus />
                    添加授权
                  </button>
                )}
              </div>
              <label className="ar-field">
                规则名称
                <input
                  ref={nameInput}
                  maxLength={100}
                  value={presetName}
                  placeholder="例如：前端源码备份"
                  onChange={(e) => {
                    setPresetName(e.target.value);
                    setNotice('');
                  }}
                />
              </label>
              <div className="ar-field">
                <span id="ar-path-label">项目文件夹</span>
                <div className="ar-path-controls">
                  <output className="ar-project-path" aria-labelledby="ar-path-label">
                    {root
                      ? projectPath
                      : state.roots.length
                        ? '请选择此规则的项目文件夹'
                        : admin
                          ? '请先在上方添加授权文件夹'
                          : '请联系管理员授权文件夹'}
                  </output>
                  <button disabled={!state.roots.length} aria-haspopup="dialog" onClick={() => setChoosingPath(true)}>
                    <FolderOpen />
                    选择目录
                  </button>
                </div>
                {root && !loading && listedPath !== browseKey && (
                  <button
                    onClick={() => {
                      setError('');
                      retryBrowse((n) => n + 1);
                    }}
                  >
                    重新读取目录
                  </button>
                )}

                {!!recentFolders.length && (
                  <details className="ar-recent">
                    <summary>
                      <History />
                      最近目录 · {recentFolders.length}
                    </summary>
                    {recentFolders.slice(0, 3).map((item) => (
                      <button
                        key={JSON.stringify([item.rootId, item.folder])}
                        className="ar-link"
                        onClick={() => choosePath(item.rootId, item.folder)}
                      >
                        {item.label}
                      </button>
                    ))}
                  </details>
                )}
              </div>
              {root &&
                (admin ? (
                  <>
                    <DirectoryField
                      title="成品保存目录（可选）"
                      value={rule.outputPath || ''}
                      change={changeOutput}
                      browse={browseOutput}
                    />
                    <small className="ar-output-hint">
                      {root?.hostId && root.mode !== 'share' ? root.host : '本机'}保存。留空时可在执行结果中下载，保留 24
                      小时。
                    </small>
                    {rule.saveOutput && !rule.outputPath && rule.outputRef && (
                      <button onClick={() => changeOutput('')}>取消沿用旧远端保存位置</button>
                    )}
                  </>
                ) : selected?.rule.saveOutput && selected.rule.rootId === rule.rootId ? (
                  <label className="ar-output-choice">
                    <input
                      type="checkbox"
                      checked={!!rule.saveOutput}
                      onChange={(e) =>
                        update({ saveOutput: e.target.checked, outputRef: e.target.checked ? selected.id : '' })
                      }
                    />
                    另存到此规则的成品目录
                  </label>
                ) : (
                  <small className="ar-output-hint">成品可在执行结果中下载。</small>
                ))}
            </section>
            {section === 'projects' && root && (
              <section className="ar-card ar-scope">
                <div className="ar-card-heading">
                  <span className="ar-icon">
                    <FolderTree />
                  </span>
                  <h2>项目范围</h2>
                  <SegmentedControl
                    label="项目范围"
                    value={rule.mode}
                    options={[
                      { value: 'children', label: '勾选直属子目录' },
                      { value: 'current', label: '整个项目文件夹' },
                    ]}
                    onChange={(mode) => update({ mode })}
                  />
                </div>
                <div className="ar-filter-row">
                  <ArchiveSearch
                    label="筛选目录"
                    value={filter}
                    change={(q) => {
                      setFilter(q);
                      setPage(0);
                    }}
                  />
                  <div className="ar-list-tools">
                    <small>
                      {filtered.length} 个直属目录
                      {rule.mode === 'children' && ' · 已选 ' + rule.projects.length + ' 个'}
                    </small>
                    {rule.mode === 'children' && (
                      <>
                        <button
                          disabled={!filtered.length}
                          onClick={() => update({ projects: [...new Set([...rule.projects, ...filtered])] })}
                        >
                          全选筛选结果
                        </button>
                        <button disabled={!count} onClick={() => update({ projects: [] })}>
                          清空选择
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {loading && <Skeleton kind="list" label="正在扫描直属目录…" />}
                <div className="ar-scroll ar-directory-list" key={currentPage + ':' + filter + folderKey}>
                  {filtered.slice(currentPage * 50, currentPage * 50 + 50).map((name) => (
                    <div
                      className="ar-dir"
                      data-checked={rule.mode === 'current' || rule.projects.includes(name)}
                      key={name}
                    >
                      <label>
                        <Folder size={18} />
                        <span>
                          <strong>{name}</strong>
                          <small>
                            {rule.folder.at(-1) || root.label} / {name}
                          </small>
                        </span>
                        {rule.mode === 'children' && (
                          <input
                            type="checkbox"
                            aria-label={name}
                            checked={rule.projects.includes(name)}
                            onChange={(e) =>
                              update({
                                projects: e.target.checked
                                  ? [...rule.projects, name]
                                  : rule.projects.filter((n) => n !== name),
                              })
                            }
                          />
                        )}
                      </label>
                    </div>
                  ))}
                </div>

                {!loading && listedPath === browseKey && !filtered.length && (
                  <p className="ar-empty">
                    {filter
                      ? '没有匹配的子目录'
                      : rule.mode === 'current'
                        ? '没有可见的子目录，仍会检查项目文件。'
                        : '此处没有可选的子目录。'}
                  </p>
                )}
                {pages > 1 && (
                  <div className="ar-pager">
                    <button disabled={!currentPage} onClick={() => setPage(currentPage - 1)}>
                      上一页
                    </button>
                    <small>
                      {currentPage + 1} / {pages}
                    </small>
                    <button disabled={currentPage + 1 === pages} onClick={() => setPage(currentPage + 1)}>
                      下一页
                    </button>
                  </div>
                )}

                <div className="ar-selection">
                  {rule.mode === 'current' ? (
                    <>
                      打包整个文件夹 <strong>{rule.folder.at(-1) || root.label}</strong>
                    </>
                  ) : count ? (
                    <>
                      <small>已选 {count}</small>
                      <div className="ar-tags ar-scroll">
                        {rule.projects.slice(0, 50).map((name) => (
                          <button
                            className="ar-chip"
                            key={name}
                            aria-label={'取消选择 ' + name}
                            onClick={() => update({ projects: rule.projects.filter((n) => n !== name) })}
                          >
                            {name} ×
                          </button>
                        ))}
                        {count > 50 && <small>另有 {count - 50} 项，可筛选目录查看</small>}
                      </div>
                    </>
                  ) : (
                    <small role="status">请至少选择一个直属子目录，选好后即可预览。</small>
                  )}
                </div>
                <div className="ar-summary">
                  <div className="ar-card-heading">
                    <h3>归档摘要</h3>
                    <button className="ar-link" onClick={() => goTo('settings')}>
                      <Settings2 />
                      更改规则
                    </button>
                  </div>
                  <div className="ar-tags">
                    <span>{rule.format.toUpperCase()}</span>
                    <span>{rule.level === 0 ? '不压缩' : (rule.level ?? 6) + ' 级压缩'}</span>
                    <span>{separate ? '分别打包' : '整体打包'}</span>
                    <span>排除 {rule.excludes.length} 项</span>
                    {rule.encrypt && <span>AES-256</span>}
                    {!!rule.splitMiB && <span>每卷 {rule.splitMiB} MiB</span>}
                  </div>
                  <small>
                    {[
                      rule.excludes.length
                        ? '排除 ' +
                          rule.excludes
                            .slice(0, 4)
                            .map((e) => e.name)
                            .join('、') +
                          (rule.excludes.length > 4 ? ' 等' : '')
                        : '',
                      rule.hidden && '忽略点目录',
                      rule.env && '排除环境变量文件',
                    ]
                      .filter(Boolean)
                      .join('，')}
                  </small>
                  <div className="ar-delivery">
                    <FileArchive />
                    <div>
                      <strong>打包目标</strong>
                      <small>
                        {title} · {packages} 个压缩包 · {rule.saveOutput ? '另存到指定目录' : '执行后下载'}
                      </small>
                    </div>
                  </div>
                </div>
              </section>
            )}
            <div className="ar-side" hidden={section !== 'settings'}>
              <section className="ar-card">
                <div className="ar-card-heading">
                  <span className="ar-icon violet">
                    <PackageOpen />
                  </span>
                  <h2>归档设置</h2>
                </div>
                <label className="ar-field">
                  打包格式
                  <select
                    disabled={!root}
                    value={rule.format}
                    onChange={(e) => {
                      update({ format: e.target.value as Rule['format'], encrypt: false, splitMiB: 0 });
                      setPassword('');
                    }}
                  >
                    <option value="zip">ZIP (.zip)</option>
                    <option value="tar.gz">tar.gz</option>
                  </select>
                </label>
                <label className="ar-field">
                  压缩等级
                  <select
                    aria-label="压缩等级"
                    value={rule.level ?? 6}
                    onChange={(e) => update({ level: Number(e.target.value) })}
                  >
                    <option value={0}>仅打包 · 不压缩</option>
                    <option value={1}>极速压缩 · 1 级</option>
                    <option value={3}>快速压缩 · 3 级</option>
                    <option value={6}>普通压缩 · 6 级（默认）</option>
                    <option value={9}>极限压缩 · 9 级</option>
                  </select>
                </label>
                {rule.mode === 'children' && (
                  <div className="ar-field">
                    成品数量
                    <SegmentedControl
                      label="成品数量"
                      value={rule.separate ? 'each' : 'one'}
                      options={[
                        {
                          value: 'one',
                          label: '整体打包',
                          content: (
                            <>
                              <FileArchive />
                              整体打包
                            </>
                          ),
                        },
                        {
                          value: 'each',
                          label: '分别打包',
                          content: (
                            <>
                              <Layers3 />
                              分别打包
                            </>
                          ),
                        },
                      ]}
                      onChange={(v) => update({ separate: v === 'each' })}
                    />
                  </div>
                )}
                {rule.format === 'zip' && (
                  <button className="ar-link" ref={optionsAction} onClick={() => setPanel('options')}>
                    <Settings2 />
                    分卷与加密
                    <ChevronRight />
                  </button>
                )}
                <div className="ar-delivery">
                  <FileArchive size={18} />
                  <div>
                    <strong>预计 {packages} 个压缩包</strong>
                    {rule.saveOutput && (
                      <small>
                        {rule.separate && rule.mode === 'children'
                          ? '保存到按规则名和时间命名的文件夹，压缩包以项目名命名。'
                          : '压缩包直接保存到所选目录，以规则名和时间命名。'}
                      </small>
                    )}
                    <small>
                      {rule.splitMiB ? '每卷 ' + rule.splitMiB + ' MiB · ' : ''}
                      {rule.encrypt ? 'AES-256 加密 · ' : ''}执行结果中可下载 24 小时
                    </small>
                  </div>
                </div>
              </section>
              <section className="ar-card">
                <div className="ar-card-heading">
                  <span className="ar-icon mint">
                    <ShieldCheck />
                  </span>
                  <h2>排除规则</h2>
                  <button className="ar-link" onClick={() => setPanel('exclude')}>
                    编辑排除规则
                    <ChevronRight />
                  </button>
                </div>

                <small>按名称排除文件和目录。指定路径的规则只影响相应位置。</small>
                <ul className="ar-scope-list ar-scroll">
                  {rule.excludes.map((x) => (
                    <li key={x.name}>
                      <Folder />
                      <code>{x.name}</code>
                      <span>{x.scope === 'first' ? '仅项目第一层' : x.scope === 'path' ? '指定路径' : '任意深度'}</span>
                      <button
                        className="ar-link"
                        aria-label={'编辑排除项 ' + x.name}
                        onClick={() => {
                          exclusionOrigin.current = x.name;
                          setPanel('exclude');
                        }}
                      >
                        <ChevronRight />
                      </button>
                    </li>
                  ))}
                </ul>
                {!rule.excludes.length && <p className="ar-empty">无名称排除项</p>}
                {excludeChecks}
                <div className="ar-delivery">
                  <div>
                    <strong>按路径排除</strong>
                    <small>在预览中排除大文件或文件夹时，其他位置的同名文件仍会保留。</small>
                  </div>
                </div>
              </section>
            </div>
          </fieldset>
          {!resultsOpen && invalidVolume && (
            <p className="ar-alert" role="alert">
              请在「分卷与加密」中输入 0 至 4096 之间的整数。
            </p>
          )}
          {!resultsOpen && root && (
            <footer className="ar-bottom" aria-label="当前打包范围">
              <span className="ar-icon violet">
                <PackageOpen />
              </span>
              <div>
                <strong>{title}</strong> <small>{scopeTitle}</small>
              </div>
              {section === 'projects' ? (
                <button disabled={busy} onClick={() => goTo('settings')}>
                  <SlidersHorizontal />
                  设置归档规则
                </button>
              ) : (
                <button disabled={busy} onClick={() => goTo('projects')}>
                  返回来源
                </button>
              )}
              <button className="ar-primary" disabled={busy || !ready} onClick={showPreview}>
                <Eye />
                预览打包内容
              </button>
            </footer>
          )}
        </>
      )}
      {state && (resultsOpen || !create) && (
        <div role="region" aria-label="执行结果">
          <ArchiveJobs
            jobs={state.jobs}
            create={create}
            download={download}
            admin={admin}
            busy={busy || downloading}
            selectedId={resultId}
            select={setResultId}
            active={active}
            scopes={scopes}
            source={(job, folder) => {
              const source = state.roots.find((r) => r.id === job.rootId);
              return source
                ? (admin && !source.hostId ? '本机' : source.host) + ' · ' + projectFolderPath(source, folder)
                : '';
            }}
            back={() => goTo('settings')}
            edit={() => goTo('projects')}
            action={(type, id, name) => {
              if (type === 'download') {
                setDownloading(true);
                setNotice('');
                void request<string>(type, { id, name })
                  .then(setNotice, (error) => setError(error.message))
                  .finally(() => setDownloading(false));
              } else
                void act(async () => {
                  await request(type, { id, name });
                  await refresh();
                });
            }}
          />
        </div>
      )}
      {authorizationPath !== undefined && admin && state && (
        <ArchiveFolderAuthorization
          active={active}
          state={state}
          initialPath={authorizationPath}
          request={request}
          close={() => setAuthorizationPath(undefined)}
          added={(added) => {
            stateRead.current++;
            setState((s) => s && { ...s, roots: [...s.roots.filter((r) => r.id !== added.id), added] });
            if (authorizationPath) newDraft(added, lastSeed.current && archiveInput(lastSeed.current)?.level);
            setAuthorizationPath(undefined);
            setNotice('文件夹已授权。');
          }}
        />
      )}
      {choosingPath && state && (
        <ArchiveSourcePicker
          active={active}
          roots={state.roots}
          browse={browseFolder}
          close={() => setChoosingPath(false)}
          choose={(id, folder) => {
            setChoosingPath(false);
            if (id !== rule.rootId || JSON.stringify(folder) !== folderKey) choosePath(id, folder);
          }}
        />
      )}
      {outputPicker && active && root?.hostId && (
        <HostPathPicker
          kind="directory"
          purpose="成品保存目录"
          hint="仅更改保存位置，来源目录保持不变。"
          name={root.host}
          request={(directory) => request<RemoteDirectory>('browse-host-directory', { hostId: root.hostId, directory })}
          close={() => setOutputPicker(false)}
          select={(path) => {
            changeOutput(path);
            setOutputPicker(false);
          }}
        />
      )}
      {panel && create && state && (
        <Modal
          key={panel}
          title={panelTitles[panel]}
          active={active}
          closeLabel={'关闭' + panelTitles[panel]}
          close={close}
          busy={panel === 'preview' && busy}
          className={panel === 'preview' ? 'ar-modal ar-preview-modal' : 'ar-modal'}
          icon={panel === 'preview' ? <Eye /> : <SlidersHorizontal />}
          footer={
            <footer>
              {panel === 'preview' && preview && (preview.overLimit || !preview.files) && (
                <small role="alert">
                  {preview.overLimit
                    ? '超过单次打包上限 16 GiB，请排除部分文件或文件夹。'
                    : '没有可打包的文件，请检查已排除的条目或调整来源。'}
                </small>
              )}
              {panel === 'preview' && busy && preview && <small role="status">正在更新…</small>}
              <button onClick={close} disabled={panel === 'preview' && busy}>
                {panel === 'options' || panel === 'exclude' ? '完成' : '关闭'}
              </button>
              {(panel === 'preview' || panel === 'options') && (
                <button
                  className="ar-primary"
                  disabled={
                    busy ||
                    !ready ||
                    (panel === 'preview' && (!preview?.files || preview.overLimit)) ||
                    (panel === 'options' && invalidPassword)
                  }
                  onClick={panel === 'options' ? showPreview : run}
                >
                  {panel === 'options' ? (
                    <>
                      <Eye />
                      预览
                    </>
                  ) : (
                    <>
                      <Play />
                      执行规则
                    </>
                  )}
                </button>
              )}
            </footer>
          }
        >
          {error && (
            <p className="ar-alert" role="alert">
              {error}
            </p>
          )}
          {panel === 'preview' &&
            (busy && !preview ? (
              <Skeleton kind="list" label="正在扫描归档条目…" />
            ) : (
              preview && (
                <>
                  <div className="ar-delivery ar-confirm">
                    <div>
                      <strong>
                        {rule.format.toUpperCase()} ·{' '}
                        {rule.separate && rule.mode === 'children' ? count + ' 个项目分别打包' : '整体打包'}
                        {rule.splitMiB ? ' · 每卷 ' + rule.splitMiB + ' MiB' : ''}
                      </strong>
                      <small>来源　{projectPath}</small>
                      <small>
                        {rule.saveOutput ? '另存到 ' + (rule.outputPath || '已授权规则的成品目录') : '在执行结果中下载'} ·
                        执行结果保留 24 小时
                      </small>
                    </div>
                  </div>
                  <ArchivePreview
                    data={preview}
                    packages={packages}
                    current={rule.mode === 'current'}
                    full={rule.excludes.length >= 100}
                    excludedPaths={rule.excludes.filter((e) => e.scope === 'path').map((e) => e.name)}
                    togglePath={(name, restore) =>
                      loadPreview(
                        restore
                          ? rule.excludes.filter((e) => e.scope !== 'path' || e.name !== name)
                          : [...rule.excludes, { name, scope: 'path' }],
                      )
                    }
                  />
                </>
              )
            ))}
          {panel === 'rules' && (
            <>
              <small>
                当前规则　{title} · {projectPath || '未选目录'}
              </small>
              <ArchiveSearch label="搜索已保存规则" value={presetFilter} change={setPresetFilter} />
              <div className="ar-scroll ar-presets">
                {state.presets
                  .filter((p) => p.name.toLowerCase().includes(presetFilter.trim().toLowerCase()))
                  .map((p) => (
                    <div className="ar-preset" key={p.id}>
                      <button
                        disabled={busy}
                        onClick={async () => {
                          if (await allowReplace('switch', p.name)) resetPreset(p);
                        }}
                      >
                        <Bookmark />
                        <span>
                          <strong>{p.name}</strong>
                          <small>
                            {p.rule.format.toUpperCase()} ·{' '}
                            {p.rule.mode === 'current' ? '当前项目' : p.rule.separate ? '分别打包' : '整体打包'} ·{' '}
                            {savedProjectPath(p.rule)}
                          </small>
                        </span>
                        {p.id === presetId && <Check />}
                      </button>
                      <button
                        disabled={busy}
                        aria-label={'执行规则 ' + p.name}
                        title="执行规则"
                        onClick={async () => {
                          if (!(await allowReplace('execute', p.name))) return;
                          resetPreset(p);
                          if (p.rule.encrypt) {
                            setSection('settings');
                            setPanel('options');
                          } else void act(() => start(p.rule, p.name));
                        }}
                      >
                        <Play />
                      </button>
                      {p.editable && (
                        <button disabled={busy} aria-label={'删除规则 ' + p.name} onClick={() => removePreset(p)}>
                          <Trash2 />
                        </button>
                      )}
                    </div>
                  ))}
              </div>
              {!state.presets.some((p) => p.name.toLowerCase().includes(presetFilter.trim().toLowerCase())) && (
                <p className="ar-empty">没有匹配的规则</p>
              )}
            </>
          )}
          {panel === 'exclude' && (
            <div className="ar-excludes">
              <strong>快捷添加</strong>
              <div className="ar-tags ar-shortcuts">
                {shortcuts.map((name) => {
                  const added = rule.excludes.some((item) => item.name === name);
                  return (
                    <button
                      key={name}
                      disabled={added || rule.excludes.length >= 100}
                      aria-label={(added ? '已添加 ' : '添加排除项 ') + name}
                      onClick={() => update({ excludes: [...rule.excludes, { name, scope: 'any' }] })}
                    >
                      {added ? <Check /> : <Plus />}
                      {name}
                    </button>
                  );
                })}
              </div>
              <small>
                {rule.hidden
                  ? '已忽略所有点目录，包括 .git 和 .gradle。'
                  : rule.excludes.some((item) => item.name === '.git')
                    ? '.git 已加入排除列表。'
                    : '当前保留 .git，点击上方名称可添加排除项。'}
              </small>
              <strong>排除列表 · {rule.excludes.length} / 100</strong>
              <div className="ar-scroll ar-exclude-list" ref={exclusionList}>
                {rule.excludes.map((x, i) => (
                  <div className="archive-row" key={x.name}>
                    <code>{x.name}</code>
                    {x.scope === 'path' ? (
                      <small>指定路径</small>
                    ) : (
                      <select
                        aria-label={x.name + ' 排除范围'}
                        value={x.scope}
                        onChange={(e) =>
                          update({
                            excludes: rule.excludes.map((r, k) =>
                              k === i ? { ...r, scope: e.target.value as 'first' | 'any' } : r,
                            ),
                          })
                        }
                      >
                        <option value="any">任意深度</option>
                        <option value="first">仅项目第一层</option>
                      </select>
                    )}
                    <button
                      aria-label={'移除 ' + x.name}
                      onClick={() => update({ excludes: rule.excludes.filter((_, k) => k !== i) })}
                    >
                      移除
                    </button>
                  </div>
                ))}
              </div>
              <div className="archive-row">
                <input aria-label="排除名称" value={newName} onChange={(e) => setNewName(e.target.value)} />

                <select
                  value={depth}
                  aria-label="新排除项范围"
                  onChange={(event) => setDepth(event.target.value as 'any' | 'first')}
                >
                  <option value="any">任意深度</option>
                  <option value="first">仅项目第一层</option>
                </select>
                <button
                  disabled={
                    rule.excludes.length >= 100 ||
                    !newName.trim() ||
                    /[\\/]/.test(newName) ||
                    rule.excludes.some((e) => e.name === newName.trim())
                  }
                  onClick={() => {
                    update({ excludes: [...rule.excludes, { name: newName.trim(), scope: depth }] });
                    setNewName('');
                  }}
                >
                  添加排除项
                </button>
              </div>

              {/[\\/]/.test(newName) && <small role="alert">这里仅填写名称。指定路径请在预览中排除。</small>}
              <strong>递归规则</strong>
              {excludeChecks}
            </div>
          )}
          {panel === 'options' && (
            <div className="ar-options">
              {rule.format === 'zip' && (
                <>
                  <label>
                    每卷大小（MiB，0 为不分卷）
                    <input
                      type="number"
                      min="0"
                      max="4096"
                      value={rule.splitMiB}
                      onChange={(e) => update({ splitMiB: Number(e.target.value) })}
                    />
                  </label>

                  {invalidVolume && <small role="alert">请输入 0 至 4096 之间的整数。0 表示不分卷。</small>}
                  <label>
                    <input
                      type="checkbox"
                      checked={rule.encrypt}
                      onChange={(e) => {
                        update({ encrypt: e.target.checked });
                        if (!e.target.checked) setPassword('');
                        setError('');
                      }}
                    />
                    AES-256 加密文件内容
                  </label>
                  {rule.encrypt && (
                    <label>
                      本次密码（8–256 字，不随规则保存）
                      <input
                        type="password"
                        ref={passwordInput}
                        aria-invalid={invalidPassword}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => {
                          setPassword(e.target.value);
                          setError('');
                        }}
                      />
                      {invalidPassword && !!password && <small role="alert">密码长度应为 8 至 256 字。</small>}
                    </label>
                  )}
                  {(rule.encrypt || !!rule.splitMiB) && (
                    <p>使用 7-Zip 等兼容工具打开 .zip。分卷需放在同一目录。加密 ZIP 的文件名仍可见。</p>
                  )}
                </>
              )}
            </div>
          )}
        </Modal>
      )}
    </section>
  );
}
