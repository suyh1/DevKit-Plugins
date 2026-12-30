import { archiveInput, findArchiveFolder, type ArchiveSeed } from './archive-path';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  SegmentedControl,
  HostPathPicker,
  type RemoteDirectory,
  Skeleton,
  remoteAccess,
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
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Plus,
  Check,
  ChevronDown,
  ChevronRight,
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

const stages = ['选择项目', '打包设置', '预览确认', '打包结果'] as const;
type EditorStep = 1 | 2 | 3;
type Step = EditorStep | 4;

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
  personal?: boolean;
  peerPath?: string;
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
  const desktop = isOpsDesktop(),
    create = access?.create ?? desktop,
    download = access?.download ?? desktop,
    personal = !desktop && create && remoteAccess()?.remoteAdmin === true,
    admin = desktop || personal;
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
  const [step, setStep] = useState<Step>(1);
  const [historyFrom, setHistoryFrom] = useState<EditorStep>();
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
  const [panel, setPanel] = useState<'rules' | 'exclude' | 'options' | null>(null);
  const [presetId, setPresetId] = useState(recovery.draft?.presetId ?? '');
  const [presetFilter, setPresetFilter] = useState('');
  const root = state?.roots.find((r) => r.id === rule.rootId);
  const removableRoots = state?.roots.filter((r) => desktop || (personal && r.personal)) ?? [];
  const remoteOutput = root?.hostId && (root.mode !== 'share' || !!root.peerPath);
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
  const goTo = useCallback((next: Step) => {
    setStep(next);
    setError('');
    setNotice('');
    if (next < 3) setPreview(undefined);
  }, []);
  useLayoutEffect(() => {
    if (!steps.current) return;
    steps.current.parentElement?.scrollIntoView({ block: 'start' });
    if (step === 4 || focusName.current) return;
    const target = steps.current.querySelector<HTMLButtonElement>('[aria-current=step]');
    target?.focus({ preventScroll: true });
  }, [step]);
  const allowReplace = useCallback(
    (action: 'new' | 'switch' | 'external', target = '', authorize = false) =>
      !(dirty || newName.trim()) ||
      confirm({
        title: '放弃当前打包规则的修改？',
        detail: (
          <>
            当前规则还有未保存的内容。
            <span className="ar-confirm-target">当前规则　{presetName.trim() || selected?.name || '未命名规则'}</span>
            {target && (
              <span className="ar-confirm-target">
                {action === 'external' ? '项目来源' : '切换到'}　{target}
              </span>
            )}
            {action === 'new'
              ? '放弃后将新建一条空白规则。'
              : action === 'switch'
                ? '放弃后载入目标规则的来源、范围和归档设置。'
                : authorize
                  ? personal ? '下一步将选择个人来源目录。' : '此路径尚未授权。下一步将打开文件夹授权窗口。'
                  : '放弃后将从该项目路径建立新规则。'}
          </>
        ),
        confirm: '放弃修改',
      }),
    [confirm, dirty, newName, personal, presetName, selected?.name],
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
  }, [active, personal, stateAttempt]);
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
    if (!active || busy || !create || !state || !seed || lastSeed.current === seed) return;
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
      goTo(1);
      setPanel(null);
      setNewName('');
      setChoosingPath(false);
      setPresetId('');
      setPresetName('');
      setPassword('');
      setRule({ ...defaultRule(match.root, input.level), folder: match.folder });
      setAuthorizationPath(undefined);
    })();
  }, [active, admin, allowReplace, busy, create, goTo, seed, state]);
  const folderKey = JSON.stringify(rule.folder);
  const browseKey = JSON.stringify([rule.rootId, rule.folder]);
  useEffect(() => {
    generation.current++;
    setPreview(undefined);
    setFilter('');
    setPage(0);
  }, [browseKey, create]);
  useEffect(() => {
    setListedPath('');
    setDirs([]);
    if (!active || !create || !rule.rootId) {
      setLoading(false);
      return;
    }
    let disposed = false;
    setLoading(true);
    browseFolder(rule.rootId, rule.folder)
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
    goTo(1);
    setPanel(null);
    setChoosingPath(false);
    setRule(defaultRule(next, level));
    setPresetId('');
    setPresetName('');
    setPassword('');
    setNewName('');
    setFilter('');
    setPage(0);
  }
  function choosePath(rootId: string, folder: string[], added?: Root) {
    setRecent((items) =>
      [
        { rootId, folder },
        ...items.filter((item) => item.rootId !== rootId || JSON.stringify(item.folder) !== JSON.stringify(folder)),
      ].slice(0, 4),
    );
    setLoading(true);
    setDirs([]);
    setError('');
    const next = added ?? state?.roots.find((r) => r.id === rootId);
    const outputHost = (r?: Root) => (r?.mode === 'share' && !r.peerPath ? '' : r?.hostId || '');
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
    if (personal || remoteOutput) {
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
  async function start() {
    if (!canStart || !preview) return;
    const result = await request<Job>('start', {
      ...rule,
      ruleName: presetName.trim(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      password: rule.encrypt ? password : undefined,
      requestId: requestId(),
    });
    setPassword('');
    // A successful submission already owns a job. A failed refresh must not invite a duplicate run.
    setResultId(result.id);
    setHistoryFrom(undefined);
    goTo(4);
    setState((s) => s && { ...s, jobs: [result, ...s.jobs.filter((job) => job.id !== result.id)] });
    const data = await refresh();
    if (data.jobs.some((job) => job.id === result.id && job.rootId === rule.rootId)) {
      const scope = captureScope(rule, result.created, preview.items);
      setScopes((previous) => new Map(previous).set(result.id, scope));
    }
  }
  const filtered =
    rule.mode === 'current' || step !== 1
      ? []
      : dirs.filter(
          (n) => (!rule.hidden || !n.startsWith('.')) && n.toLocaleLowerCase().includes(filter.toLocaleLowerCase()),
        );
  const pages = Math.max(1, Math.ceil(filtered.length / 50));
  const currentPage = Math.min(page, pages - 1);
  const resetPreset = (p: ArchiveState['presets'][number]) => {
    goTo(1);
    setNewName('');
    setPage(0);
    setFilter('');
    setChoosingPath(false);
    setRule(p.rule);
    setPresetId(p.id);
    setPanel(null);
    setPresetName(p.name);
    setPassword('');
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
          仅删除这条规则。来源文件夹仍可供其他规则使用。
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
      title: personal ? '移除个人目录？' : '撤销文件夹授权？',
      detail: (
        <>
          {personal ? '仅移除目录记录，不删除磁盘文件' : '将撤销以下位置的授权'}
          <strong className="ar-confirm-target">
            {source.host} · {projectFolderPath(source, [])}
          </strong>
          使用此目录的规则将被删除。{source.peerPath && '对端账号的个人目录记录仍会保留。'}
          <br />
          正在进行的相关执行将停止。
        </>
      ),
      confirm: personal ? '移除目录' : '撤销授权',
      cancel: '取消',
    });
    if (!approved) return;
    void act(async () => {
      await request('remove-root', { id: source.id });
      const data = await refresh();
      setRecent((items) => items.filter((item) => item.rootId !== source.id));
      if (rule.rootId === source.id) newDraft();
      else if (presetId && !data.presets.some((p) => p.id === presetId)) setPresetId('');
      setNotice(personal ? '个人目录已移除。' : '文件夹授权已撤销。');
    });
  }
  const count = !root ? 0 : rule.mode === 'current' ? 1 : rule.projects.length;
  const invalidVolume =
    !!rule.splitMiB && (!Number.isInteger(rule.splitMiB) || rule.splitMiB < 0 || rule.splitMiB > 4096);
  const invalidPassword = rule.encrypt && (password.length < 8 || password.length > 256);
  useEffect(() => {
    if (panel === 'options' && rule.encrypt) {
      const id = requestAnimationFrame(() => passwordInput.current?.focus());
      return () => cancelAnimationFrame(id);
    }
  }, [panel, rule.encrypt]);
  const hasScope = !!root && listedPath === browseKey && !loading && count > 0;
  const canPreview = hasScope && !invalidVolume && !invalidPassword;
  const canStart = step === 3 && canPreview && !!preview?.files && !preview.overLimit;
  useEffect(() => {
    if (!create) {
      setPanel(null);
      setChoosingPath(false);
      setOutputPicker(false);
    }
    if ((!create && step !== 1) || (state && !root && (step === 2 || step === 3))) goTo(1);
  }, [create, state, root, step, goTo]);
  function savedProjectPath(rule: Rule) {
    const source = state?.roots.find((r) => r.id === rule.rootId);
    return source ? projectFolderPath(source, rule.folder) : '';
  }
  const projectPath = root ? projectFolderPath(root, rule.folder) : '';
  const close = () => {
    setPanel(null);
    if (panel === 'options') setError('');
  };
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
    if (!canPreview || busy) return;
    goTo(3);
    setPreview(undefined);
    loadPreview();
  }
  const panelTitles = {
    rules: '切换打包规则',
    exclude: '排除规则',
    options: '归档选项',
  };
  // Looking up history never unlocks later stages of the draft.
  const returnStep = historyFrom ?? (rule.encrypt ? 2 : 3);
  const progress = step === 4 ? (historyFrom ?? step) : step;
  function canVisit(target: Step) {
    if (target === step) return true;
    if (busy || target === 4) return false;
    if (target <= progress) return target === 1 || (!!root && (target === 2 || !invalidPassword));
    if (step === 4) return false;
    return target === 2 ? hasScope : step === 2 && canPreview;
  }
  function visit(target: Step) {
    if (target === step || !canVisit(target)) return;
    if (target === 3 && step === 2) showPreview();
    else goTo(target);
  }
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
  const scopeHint = !root
    ? state?.roots.length
      ? '请选择项目文件夹'
      : personal
        ? '请先选择项目目录'
      : desktop
        ? '请先添加文件夹授权'
        : '请联系管理员授权文件夹'
    : loading
      ? '正在读取目录…'
      : listedPath !== browseKey
        ? '请重新读取项目目录'
        : !count
          ? '请至少选择一个直属子目录'
          : '';
  const settingsHint = invalidVolume
    ? '请在「分卷与加密」中输入 0 至 4096 之间的整数'
    : invalidPassword
      ? '请在「分卷与加密」中填写本次 ZIP 密码（8–256 字）'
      : '';
  const previewHint = preview?.overLimit
    ? '超过 16 GiB，请排除部分文件或文件夹'
    : preview && !preview.files
      ? '没有可打包的文件，请调整来源或排除项'
      : '';
  const hint = scopeHint || (step >= 2 && settingsHint) || (step === 3 && previewHint);

  return (
    <section
      className="project-archive"
      onFocusCapture={(event) => {
        // Nested lists scroll independently. Keep the focused row above the sticky actions.
        const list = event.target.closest<HTMLElement>('fieldset .ar-scroll');
        const footer = event.currentTarget.querySelector('.ar-bottom');
        if (list && footer && event.target.getBoundingClientRect().bottom > footer.getBoundingClientRect().top) {
          list.scrollIntoView({ block: 'nearest' });
        }
      }}
    >
      <h1 className="sr-only">代码项目打包</h1>
      {error && !panel && step !== 3 && (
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
              {step === 4 ? (
                <strong>打包结果</strong>
              ) : (
                <>
                  <input
                    ref={nameInput}
                    aria-label="规则名称"
                    maxLength={100}
                    disabled={busy}
                    value={presetName}
                    placeholder="规则名称（保存规则时填写）"
                    onChange={(e) => {
                      setPresetName(e.target.value);
                      setNotice('');
                    }}
                  />
                  {selected && <small>{status}</small>}
                </>
              )}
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
              {step !== 4 && (
                <>
                  <button
                    disabled={busy || !hasScope || invalidVolume || !presetName.trim()}
                    onClick={() => void act(saveRule)}
                  >
                    <Save />
                    {selected && !selected.editable ? '另存为我的规则' : '保存规则'}
                  </button>
                  {selected?.editable && (
                    <button disabled={busy} onClick={() => removePreset(selected)}>
                      <Trash2 />
                      删除规则
                    </button>
                  )}
                  {!!state.jobs.length && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        setHistoryFrom(step);
                        goTo(4);
                      }}
                    >
                      <History />
                      历史任务
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
          <nav className="ar-steps" aria-label="打包步骤" ref={steps}>
            {stages.map((label, i) => {
              const target = (i + 1) as Step;
              const completed = target < progress;
              return (
                <button
                  key={label}
                  aria-current={step === target ? 'step' : undefined}
                  aria-label={'第 ' + target + ' 步，' + label}
                  data-complete={completed}
                  disabled={!canVisit(target)}
                  onClick={() => visit(target)}
                >
                  <span>
                    <b>{completed ? <Check /> : target}</b>
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>
          {step === 1 && (
            <fieldset className="ar-grid" aria-label="选择项目" disabled={busy}>
              <section className="ar-card ar-projects">
                <div className="ar-card-heading">
                  <span className="ar-icon">
                    <FolderOpen />
                  </span>
                  <h2>项目文件夹</h2>
                  {root && <small>{desktop && !root.hostId ? '本机' : root.host}</small>}
                </div>
                {!!state.roots.length && (
                  <div className="ar-field">
                    <div className="ar-path-controls">
                      <output className="ar-project-path" aria-label="项目文件夹">
                        {root ? projectPath : '请选择此规则的项目文件夹'}
                      </output>
                      <button
                        className={root ? undefined : 'ar-primary'}
                        aria-haspopup="dialog"
                        onClick={() => setChoosingPath(true)}
                      >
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
                )}
                <div className="ar-grants" aria-label={personal ? '个人目录管理' : '文件夹授权管理'}>
                  {!state.roots.length ? (
                    <p>
                      {personal
                        ? '选择共享主机或已获授权的远程主机上的项目目录，不会向普通访客发布。'
                        : desktop
                        ? '添加项目所在的文件夹，授权后即可选择其中的项目。'
                        : '请联系管理员授权项目所在的文件夹。'}
                    </p>
                  ) : (
                    !!removableRoots.length && (
                      <details>
                        <summary>{personal ? '个人目录' : '管理授权'} · {removableRoots.length}</summary>
                        <ul className="ar-scroll ar-grant-list">
                          {removableRoots.map((r) => (
                            <li key={r.id}>
                              <div>
                                <strong>{r.label}</strong>
                                <small>
                                  {r.host}
                                  {(r.peerPath || (r.path && r.mode !== 'share')) && ' · ' + projectFolderPath(r, [])}
                                </small>
                              </div>
                              <button
                                disabled={busy}
                                aria-label={(personal ? '移除目录 ' : '撤销授权 ') + r.label}
                                onClick={() => removeSource(r)}
                              >
                                {personal ? '移除目录' : '撤销授权'}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )
                  )}
                  {admin && (
                    <button
                      className={state.roots.length ? 'ar-link' : 'ar-primary'}
                      onClick={() => setAuthorizationPath('')}
                    >
                      <Plus />
                      {personal ? '选择主机目录' : '添加授权'}
                    </button>
                  )}
                </div>
              </section>
              {root && (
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
                        { value: 'current', label: '整个项目文件夹' },
                        { value: 'children', label: '勾选直属子目录' },
                      ]}
                      onChange={(mode) => update({ mode })}
                    />
                  </div>
                  {rule.mode === 'current' ? (
                    <p className="ar-whole">
                      <strong>{rule.folder.at(-1) || root.label}</strong>
                      包含项目根目录下的文件和所有子目录。
                    </p>
                  ) : (
                    <>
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
                            {' · 已选 ' + count + ' 个'}
                          </small>
                          <button
                            disabled={!filtered.length}
                            onClick={() => update({ projects: [...new Set([...rule.projects, ...filtered])] })}
                          >
                            全选筛选结果
                          </button>
                          <button disabled={!count} onClick={() => update({ projects: [] })}>
                            清空选择
                          </button>
                        </div>
                      </div>
                      {loading && <Skeleton kind="list" label="正在扫描直属目录…" />}
                      <div className="ar-scroll ar-directory-list" key={currentPage + ':' + filter + folderKey}>
                        {filtered.slice(currentPage * 50, currentPage * 50 + 50).map((name) => (
                          <div className="ar-dir" data-checked={rule.projects.includes(name)} key={name}>
                            <label>
                              <Folder size={18} />
                              <span>
                                <strong>{name}</strong>
                                <small>
                                  {rule.folder.at(-1) || root.label} / {name}
                                </small>
                              </span>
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
                            </label>
                          </div>
                        ))}
                      </div>

                      {!loading && listedPath === browseKey && !filtered.length && (
                        <p className="ar-empty">{filter ? '没有匹配的子目录' : '此目录没有可选的子目录。'}</p>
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

                      {count > 0 && (
                        <div className="ar-selection">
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
                        </div>
                      )}
                    </>
                  )}
                </section>
              )}
            </fieldset>
          )}
          {step === 2 && (
            <fieldset className="ar-grid ar-side" aria-label="打包设置" disabled={busy}>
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
                  <button className="ar-link" onClick={() => setPanel('options')}>
                    <Settings2 />
                    分卷与加密
                    <ChevronRight />
                  </button>
                )}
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
                        {remoteOutput ? root.host : desktop ? '本机' : '共享主机'}保存。留空时仅在打包结果中提供下载。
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
                    <small className="ar-output-hint">
                      {download ? '成品可在打包结果中下载。' : '当前账号没有成品下载权限。'}
                    </small>
                  ))}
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
                      {rule.encrypt ? 'AES-256 加密 · ' : ''}临时成品保留 24 小时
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
            </fieldset>
          )}
          {step === 3 && (
            <fieldset className="ar-grid ar-review" aria-label="预览确认" disabled={busy}>
              <section className="ar-card ar-confirm">
                <div className="ar-card-heading">
                  <span className="ar-icon">
                    <PackageOpen />
                  </span>
                  <h2>打包清单</h2>
                </div>
                <dl>
                  <dt>来源</dt>
                  <dd>
                    {root && (desktop && !root.hostId ? '本机' : root.host)} · {projectPath}
                  </dd>
                  <dt>范围</dt>
                  <dd>
                    {scopeTitle}
                    {rule.mode === 'children' && (separate ? '，分别打包' : '，整体打包')}
                  </dd>
                  <dt>格式</dt>
                  <dd>
                    {rule.format.toUpperCase()} · {rule.level === 0 ? '不压缩' : (rule.level ?? 6) + ' 级压缩'}
                    {rule.splitMiB ? ' · 每卷 ' + rule.splitMiB + ' MiB' : ''}
                    {rule.encrypt && ' · AES-256 加密'}
                  </dd>
                  <dt>成品</dt>
                  <dd>
                    {rule.saveOutput
                      ? '另存到 ' + (remoteOutput ? root?.host + ' · ' : '') + (rule.outputPath || '已授权规则的成品目录')
                      : download
                        ? '在打包结果中下载'
                        : '当前账号没有成品下载权限'}
                    <small>{separate ? '每个项目生成一个同名压缩包' : '生成一个压缩包'}，临时成品保留 24 小时。</small>
                  </dd>
                </dl>
              </section>
              <section className="ar-card ar-contents">
                <h2 className="sr-only">打包内容</h2>
                {error && (
                  <p className="ar-alert" role="alert">
                    {error}
                  </p>
                )}
                {!preview ? (
                  busy ? (
                    <Skeleton kind="list" label="正在扫描打包内容…" />
                  ) : (
                    <p className="ar-empty">请重新扫描项目，或返回上一步调整设置。</p>
                  )
                ) : (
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
                )}
              </section>
            </fieldset>
          )}
          {step !== 4 && (
            <footer className="ar-bottom" aria-label="打包步骤操作">
              <div role="status" aria-live="polite">
                {hint || (step === 3 ? (busy ? '正在处理…' : preview && '确认无误后开始打包') : scopeTitle)}
              </div>
              {step > 1 && (
                <button disabled={busy} onClick={() => visit(step === 2 ? 1 : 2)}>
                  <ArrowLeft />
                  上一步：{stages[step - 2]}
                </button>
              )}
              {step === 3 ? (
                !busy && !preview ? (
                  <button className="ar-primary" disabled={!canPreview} onClick={showPreview}>
                    重新扫描
                  </button>
                ) : (
                  <button className="ar-primary" disabled={busy || !canStart} onClick={() => void act(start)}>
                    <Play />
                    开始打包
                  </button>
                )
              ) : (
                <button
                  className="ar-primary"
                  disabled={busy || (step === 1 ? !hasScope : !canPreview)}
                  onClick={() => visit(step === 1 ? 2 : 3)}
                >
                  下一步：{stages[step]}
                  <ArrowRight />
                </button>
              )}
            </footer>
          )}
        </>
      )}
      {state && (step === 4 || !create) && (
        <div role="region" aria-label="执行结果">
          <ArchiveJobs
            jobs={state.jobs}
            create={create}
            download={download}
            admin={desktop}
            busy={busy || downloading}
            selectedId={resultId}
            select={setResultId}
            active={active}
            scopes={scopes}
            source={(job, folder) => {
              const source = state.roots.find((r) => r.id === job.rootId);
              return source
                ? (desktop && !source.hostId ? '本机' : source.host) + ' · ' + projectFolderPath(source, folder)
                : '';
            }}
            backLabel={'返回' + stages[returnStep - 1]}
            back={() => goTo(returnStep)}
            edit={returnStep === 1 ? undefined : () => goTo(1)}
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
          personal={personal}
          active={active}
          state={state}
          initialPath={authorizationPath}
          request={request}
          close={() => setAuthorizationPath(undefined)}
          added={(added) => {
            stateRead.current++;
            setState((s) => s && { ...s, roots: [...s.roots.filter((r) => r.id !== added.id), added] });
            if (authorizationPath) newDraft(added, lastSeed.current && archiveInput(lastSeed.current)?.level);
            else if (personal) choosePath(added.id, [], added);
            setAuthorizationPath(undefined);
            setNotice(personal ? '已选择个人目录，未向访客授权。' : '文件夹已授权。');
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
      {outputPicker && active && root && (personal || remoteOutput) && (
        <HostPathPicker
          kind="directory"
          purpose="成品保存目录"
          hint="仅更改保存位置，来源目录保持不变。"
          name={remoteOutput ? root.host : '共享主机'}
          request={(directory) => remoteOutput
            ? request<RemoteDirectory>('browse-host-directory', { hostId: root.hostId, directory })
            : request<RemoteDirectory>('browse-host-path', { directory, kind: 'directory' })}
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
          className="ar-modal"
          icon={<SlidersHorizontal />}
          footer={
            <footer>
              <button onClick={close}>{panel === 'rules' ? '关闭' : '完成'}</button>
            </footer>
          }
        >
          {error && (
            <p className="ar-alert" role="alert">
              {error}
            </p>
          )}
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
