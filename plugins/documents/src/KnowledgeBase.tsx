import { useNarrowWorkspace } from 'devkit:v1/useNarrowWorkspace';
import { Modal as WorkspaceDialog } from 'devkit:v1/forms';
import { TextInput } from 'devkit:v1/TextControl';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import FloatingDetails from 'devkit:v1/FloatingDetails';
import { BookOpen, FileText, FolderOpen, FolderPlus, Plus, RefreshCw, Search } from 'lucide-react';
import { useConfirmation } from 'devkit:v1/Confirmation';
import {
  DocumentSectionContext,
  useDocumentLibrary,
  type DocumentSection,
  templates,
  type KnowledgePage,
  type Template,
} from './knowledge-api';
import { articleFields, createDraft, draftPrefix, readDraft, savedDrafts, type WritingDraft } from './knowledge-drafts';
import { ReferenceCheck, type CheckState } from './ReferenceCheck';
import type { SessionIndex } from './reference-check';
import { KnowledgeEditor, outlines } from './KnowledgeEditor';
import { ManualReader } from './ManualReader';
import { KnowledgeReader } from './KnowledgeReader';
import { Versions } from './KnowledgeVersions';
import { loadResources, type ResourceChoice } from './KnowledgeResourcePicker';
import { type bodyMatch, referenceText, resourceNames } from './knowledge-markdown';
import { openWorkspaceLink, ResourceLink, useWorkspaceResource } from 'devkit:v1/navigation';
import { useCardLight } from 'devkit:v1/card';
import Skeleton from 'devkit:v1/Skeleton';
import './knowledge.css';
import './library.css';

type LibraryProps = {
  active: boolean;
  portal?: boolean;
  canEdit?: boolean;
  visitor?: string;
  features?: Record<string, string>;
  revisions?: Record<string, string>;
  managePlugin?: (id: string) => void;
};

// Keep the stored path and legacy links unchanged.
const manualFolder = 'Linux 命令大全';
const manualLabel = 'Linux 命令手册';
type Summary = Omit<KnowledgePage, 'body'> & { body?: string };
type Hit = NonNullable<ReturnType<typeof bodyMatch>>;
function hasBody(page: Summary): page is KnowledgePage {
  return typeof page.body === 'string';
}

function matchesFolder(page: Summary, folder: string | null) {
  return folder === null || page.folder === folder || (!!folder && page.folder.startsWith(folder + '/'));
}

function matchesSearch(page: Summary, term: string, hits: Map<string, Hit>) {
  return (
    !term ||
    hits.has(page.id) ||
    [page.title, page.folder, page.project, ...page.tags].some((value) => value.toLowerCase().includes(term))
  );
}

export default function KnowledgeBase({ section = 'knowledge', ...props }: LibraryProps & { section?: DocumentSection }) {
  return (
    <DocumentSectionContext.Provider value={section}>
      <DocumentLibrary key={draftPrefix(!!props.portal, props.visitor ?? '', section)} {...props} />
    </DocumentSectionContext.Provider>
  );
}

function DocumentLibrary({
  active,
  portal = false,
  canEdit = !portal,
  visitor = '',
  features,
  revisions,
  managePlugin,
}: LibraryProps) {
  const provider = features?.['linux-manual'];
  const manualRevision = provider && revisions?.[provider];
  const onManageManual = provider && managePlugin ? () => managePlugin(provider) : undefined;
  const { section, name, request } = useDocumentLibrary();
  const developer = section === 'dev-docs';
  const resource = useWorkspaceResource(section),
    prefix = draftPrefix(portal, visitor, section);
  const seedQuery = developer && resource?.startsWith('search:') ? resource.slice(7) : undefined;
  const seedFolder = developer && resource?.startsWith('folder:') ? resource.slice(7) : undefined;
  const token = resource?.startsWith('write:') ? resource.slice(6) : '';
  const initial = useMemo(() => (token && canEdit ? readDraft(prefix, token) : undefined), [prefix, token, canEdit]);
  const related = useMemo(() => {
    const match = /^related:(jar|nginx):(.+)$/.exec(resource ?? '');
    return match ? { page: match[1] as 'jar' | 'nginx', id: match[2] } : undefined;
  }, [resource]);
  const [origin, setOrigin] = useState<ResourceChoice>(),
    [originLoading, setOriginLoading] = useState(false);
  useEffect(() => {
    setOrigin(undefined);
    if (!related || !active) return;
    let live = true;
    setOriginLoading(true);
    void loadResources(related.page, (rows) => {
      const row = rows.find((r) => r.id === related.id);
      if (live && row) setOrigin(row);
    })
      .catch(() => {})
      .finally(() => {
        if (live) setOriginLoading(false);
      });
    return () => {
      live = false;
    };
  }, [related, active]);
  const viewportNarrow = useNarrowWorkspace();
  const [compact, setCompact] = useState(false);
  const [wide, allowOutline] = useState(false);
  const [twoColumns, allowColumns] = useState(false);
  const positions = useRef(new Map<string, number>());
  const shelfTop = useRef(0);
  const currentSheet = useRef<HTMLDivElement>(null);
  const [returnLink, setReturn] = useState('');
  const cardFocus = useRef('');
  const [readingOnly, focusReading] = useState(false);
  const measure = useCallback((element: HTMLElement | null) => {
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (width > 0) {
        setCompact(width < 880);
        allowOutline(width >= 1120);
        allowColumns(width >= 1240);
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const narrow = viewportNarrow || compact;
  const [checking, setChecking] = useState<
    CheckState & {
      reading?: boolean;
      editing?: { token: string; id: string; revision: number; line: number };
    }
  >();
  const referenceCache = useRef<SessionIndex>(new Map());
  const checkRequest = useRef<number | undefined>(undefined);
  const [checkLoad, setCheckLoad] = useState<{ pending: boolean; failure?: string }>({ pending: false });
  const [browsing, setBrowsing] = useState(false);
  const switchFocus = useRef<Element | null>(null);
  const [pages, setPages] = useState<Summary[]>(),
    [directories, setDirectories] = useState<string[]>([]);
  const [manual, setManual] = useState<{ ids: string[]; error?: string; hidden?: number }>();
  const [folder, setFolder] = useState<string | null>(null),
    [project, setProject] = useState(''),
    [tag, setTag] = useState(''),
    [query, setQuery] = useState('');
  const [folderInput, setFolderInput] = useState<string | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [versions, setVersions] = useState<KnowledgePage>(),
    [jump, setJump] = useState<{ id: string; line: number }>();
  const readerHeading = useRef<HTMLHeadingElement>(null);
  const seq = useRef(0),
    grid = useRef<HTMLDivElement>(null),
    selectedHere = useRef<string>(''),
    confirm = useConfirmation();
  const refresh = useCallback(
    async (check = false) => {
      if (check && checkRequest.current === seq.current) return;
      const tick = ++seq.current;
      checkRequest.current = check ? tick : undefined;
      setCheckLoad({ pending: check });
      try {
        const lib = await request<{ pages: Summary[]; folders: string[]; manual?: typeof manual }>(
          'library',
          check ? { check: true } : { summary: true },
        );
        if (tick === seq.current) {
          setPages(lib.pages);
          setDirectories(lib.folders);
          setManual(lib.manual);
          setError('');
          if (check) setCheckLoad({ pending: false });
        }
      } catch (e) {
        if (tick !== seq.current) return;
        if (check) setCheckLoad({ pending: false, failure: (e as Error).message || '读取文档失败。' });
        else setError((e as Error).message);
        if (portal) setPages(undefined);
      } finally {
        if (checkRequest.current === tick) checkRequest.current = undefined;
      }
    },
    [request, portal, visitor],
  );
  useEffect(() => {
    if (active) void refresh(!!checking && !checking.reading);
    return () => {
      ++seq.current;
    };
  }, [active, refresh, manualRevision]);
  useEffect(() => {
    if (!active || error) {
      referenceCache.current.clear();
      setChecking(undefined);
    }
    return () => referenceCache.current.clear();
  }, [section, active, visitor, error]);
  const checkPages = useMemo(() => {
    const excluded = new Set(manual?.ids);
    return (pages ?? []).filter((p): p is KnowledgePage => !excluded.has(p.id) && hasBody(p));
  }, [pages, manual]);
  const folders = useMemo(() => {
    const all = new Set<string>();
    for (const path of [...directories, ...(pages ?? []).map((p) => p.folder)]) {
      let prefix = '';
      for (const part of path.split('/').filter(Boolean)) {
        prefix = prefix ? prefix + '/' + part : part;
        all.add(prefix);
      }
    }
    return [...all].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  }, [directories, pages]);
  const projects = useMemo(() => [...new Set(pages?.map((p) => p.project).filter(Boolean))].sort(), [pages]);
  const tags = useMemo(() => [...new Set(pages?.flatMap((p) => p.tags))].sort(), [pages]);
  const readFailure = useCallback(
    (e: unknown) => {
      setError((e as Error).message);
      if (portal) setPages(undefined);
    },
    [portal],
  );
  const [searchOwner] = useState(() =>
    Array.from(crypto.getRandomValues(new Uint8Array(18)), (byte) => byte.toString(16).padStart(2, '0')).join(''),
  );
  const term = query.trim().toLowerCase();
  const libraryKey = useMemo(() => ({}), [pages]);
  const [search, setSearch] = useState<{ libraryKey: object; term: string; hits: Map<string, Hit> }>();
  useEffect(() => {
    if (!active || !pages || !term || initial) return;
    let live = true;
    const timer = window.setTimeout(() => {
      void request<{ hits: [string, Hit][] }>('library', { search: term, searchOwner })
        .then((result) => {
          if (live) setSearch({ libraryKey, term, hits: new Map(result.hits) });
        })
        .catch((e) => {
          if (live) readFailure(e);
        });
    }, 140);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [active, request, pages, libraryKey, term, initial, readFailure]);
  const hits = useMemo(() => {
    if (term && search?.term === term && search.libraryKey === libraryKey) return search.hits;
    return new Map<string, Hit>();
  }, [libraryKey, search, term]);
  const [scope, setScope] = useState<{ libraryKey: object; source: typeof related; ids: Set<string> }>();
  useEffect(() => {
    if (!active || !related || !pages || initial) return;
    let live = true;
    void request<{ ids: string[] }>('library', { references: related })
      .then((result) => {
        if (live) setScope({ libraryKey, source: related, ids: new Set(result.ids) });
      })
      .catch((e) => {
        if (live) readFailure(e);
      });
    return () => {
      live = false;
    };
  }, [active, request, related, initial, pages, libraryKey, readFailure]);
  const visible = useMemo(
    () =>
      (pages ?? [])
        .filter(
          (p) =>
            matchesFolder(p, folder) &&
            (!project || p.project === project) &&
            (!tag || p.tags.includes(tag)) &&
            (!related || (scope?.libraryKey === libraryKey && scope.source === related && scope.ids.has(p.id))) &&
            matchesSearch(p, term, hits),
        )
        .sort(
          (a, b) =>
            Number(!!hits.get(b.id)?.heading) - Number(!!hits.get(a.id)?.heading) || b.updated.localeCompare(a.updated),
        ),
    [pages, folder, project, tag, related, scope, libraryKey, term, hits],
  );
  const [id, anchor] = (seedQuery !== undefined || seedFolder !== undefined ? '' : (resource ?? '')).split('~');
  const missing = !!id && !related && !token && !!pages && !pages.some((p) => p.id === id);
  const chapters = useMemo(() => {
    const catalog = new Map(pages?.map((item) => [item.id, item]));
    return manual?.ids.flatMap((chapter) => catalog.get(chapter) ?? []) ?? [];
  }, [pages, manual]);
  const manualStart = developer && seedFolder === manualFolder;
  const readingManual = developer && chapters.length > 0 && (manualStart || !!manual?.ids.includes(id));
  const selected = missing
    ? undefined
    : readingManual
      ? (chapters.find((item) => item.id === id) ?? chapters[0])
      : ((related ? visible : pages)?.find((p) => p.id === id) ?? visible[0]);
  const copyOrigin = useRef<{ token: string; link: string } | undefined>(undefined);
  const lastChapter = useRef('');
  const restoreCard = useRef('');
  const [detail, setDetail] = useState<{ selected: Summary; page: KnowledgePage }>();
  const page = selected && hasBody(selected) ? selected : detail?.selected === selected ? detail?.page : undefined;
  const reading = active && !initial && (!checking || checking.reading) && (readingManual || !narrow || (!!id && !browsing));
  useEffect(() => {
    if (!selected || hasBody(selected)) {
      setDetail(undefined);
      return;
    }
    if (!reading) return;
    let live = true;
    void request<KnowledgePage[]>('list', { documentId: selected.id })
      .then((rows) => {
        if (!live) return;
        const value = rows.find((row) => row.id === selected.id);
        if (!value || value.revision !== selected.revision) {
          void refresh();
          return;
        }
        setDetail({ selected, page: value });
      })
      .catch((e) => {
        if (live) readFailure(e);
      });
    return () => {
      live = false;
    };
  }, [reading, selected, request, readFailure, refresh]);
  useLayoutEffect(() => {
    if (cardFocus.current && page?.id === cardFocus.current && readerHeading.current) {
      readerHeading.current.focus({ preventScroll: true });
      cardFocus.current = '';
    }
  }, [page?.id, browsing]);
  const [cardLimit, setCardLimit] = useState(100);
  useEffect(() => {
    setCardLimit(100);
  }, [folder, project, tag, related, term]);
  const cards = useMemo(() => {
    const first = visible.slice(0, cardLimit);
    if (selected && visible.includes(selected) && !first.includes(selected)) first.push(selected);
    return first;
  }, [visible, cardLimit, selected]);
  const byFolder = useMemo(() => {
    const groups = new Map<string, Summary[]>();
    if (developer && !term)
      for (const item of cards) {
        const group = groups.get(item.folder);
        if (group) group.push(item);
        else groups.set(item.folder, [item]);
      }
    return groups;
  }, [developer, term, cards]);
  const reference = page && manual?.ids.includes(page.id);
  function editManual(source: KnowledgePage, link: string) {
    const draft = createDraft({ ...articleFields(source), folder: '' });
    copyOrigin.current = { token: draft.token, link };
    openDraft(draft);
  }
  function leaveManual(link: string) {
    lastChapter.current = link;
    restoreCard.current = selected?.id ?? '';
    setJump(undefined);
    navigate();
  }
  useLayoutEffect(() => {
    if (readingManual || !restoreCard.current || !pages || !active) return;
    const card = Array.from(grid.current?.querySelectorAll<HTMLButtonElement>('.kb-card') ?? []).find(
      (node) => node.dataset.id === restoreCard.current,
    );
    restoreCard.current = '';
    if (card) {
      const folder = card.closest('details');
      if (folder) folder.open = true;
      card.focus();
    } else grid.current?.closest('.kb-library')?.querySelector('input')?.focus();
  }, [readingManual, pages, active]);
  const seededJump = useMemo(() => {
    const hit = page && seedQuery === query ? hits.get(page.id) : undefined;
    return page && hit ? { id: page.id, line: hit.line } : undefined;
  }, [page, seedQuery, query, hits]);
  const [incoming, setIncoming] = useState<{ libraryKey: object; id: string; ids: Set<string> }>();
  const pageId = page?.id;
  const documentKey = page && page.id + '/' + page.revision;
  const restoreReading = !!documentKey && jump?.id !== page?.id && !seededJump && !anchor;
  useLayoutEffect(() => {
    const host = currentSheet.current;
    if (!host || !documentKey || initial || (checking && !checking.reading)) return;
    const scroller = host.querySelector<HTMLElement>('.kb-article');
    if (scroller && restoreReading) scroller.scrollTop = positions.current.get(documentKey) ?? 0;
    if (!scroller) return;
    const record = () => {
      if (scroller.getClientRects().length) positions.current.set(documentKey, scroller.scrollTop);
    };
    scroller.addEventListener('scroll', record, { passive: true });
    return () => scroller.removeEventListener('scroll', record);
  }, [documentKey, initial, checking?.reading, browsing, readingManual, restoreReading]);
  useLayoutEffect(() => {
    if (grid.current && !initial && (!checking || checking.reading)) grid.current.scrollTop = shelfTop.current;
  }, [!!initial, !!checking && !checking.reading, readingManual]);

  useLayoutEffect(() => {
    const source = switchFocus.current;
    if (!source || !active || !narrow || !source.isConnected || document.activeElement !== source) {
      switchFocus.current = null;
      return;
    }
    if (!browsing && !readerHeading.current) return;
    switchFocus.current = null;
    if (!browsing) {
      readerHeading.current?.focus();
      return;
    }
    const chosen = grid.current?.querySelector<HTMLButtonElement>('[aria-current="page"]');
    const group = chosen?.closest('details');
    if (group) group.open = true;
    (chosen ?? grid.current?.closest('aside')?.querySelector('input'))?.focus();
  }, [active, narrow, browsing, pageId]);
  useEffect(() => {
    if (!reading || !pageId || !pages) return;
    let live = true;
    void request<{ ids: string[] }>('library', { references: { page: section, id: pageId } })
      .then((result) => {
        if (live) setIncoming({ libraryKey, id: pageId, ids: new Set(result.ids) });
      })
      .catch((e) => {
        if (live) readFailure(e);
      });
    return () => {
      live = false;
    };
  }, [reading, request, pages, libraryKey, pageId, section, readFailure]);
  const backlinks = useMemo(
    () =>
      incoming?.libraryKey === libraryKey && incoming.id === pageId
        ? (pages ?? []).filter((p) => p.id !== pageId && incoming.ids.has(p.id))
        : [],
    [pages, libraryKey, incoming, pageId],
  );
  useCardLight(grid, active && !!pages && !initial, '[data-resource-card]');
  useLayoutEffect(() => {
    setBrowsing(false);
    if (manualStart || manual?.ids.includes(id)) {
      if (id) lastChapter.current = id + (anchor ? '~' + anchor : '');
      return;
    }
    if ((seedQuery !== undefined || seedFolder !== undefined) && !token) {
      setQuery(seedQuery ?? '');
      setFolder(seedFolder ?? null);
      setProject('');
      setTag('');
      setJump(undefined);
    } else if (id && !token && !related && id !== selectedHere.current) {
      // A link can point outside the previous search or folder. Reconcile once
      // on navigation so typing a new search remains possible afterward.
      const target = pages?.find((p) => p.id === id);
      if (target) revealDocument(target);
    }
    selectedHere.current = '';
  }, [id, token, seedQuery, seedFolder]);
  const [draftVersion, setDraftVersion] = useState(0);
  useEffect(() => {
    const changed = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith(prefix)) setDraftVersion((n) => n + 1);
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [prefix]);
  const drafts = useMemo(
    () => (canEdit && !initial && active ? savedDrafts(prefix) : []),
    [canEdit, initial, active, prefix, draftVersion],
  );
  function navigate(id?: string) {
    openWorkspaceLink(section, id);
  }
  function openDraft(draft: WritingDraft) {
    try {
      localStorage.setItem(prefix + draft.token, JSON.stringify(draft));
      navigate('write:' + draft.token);
    } catch {
      setError('无法建立本机草稿，请检查浏览器存储空间。');
    }
  }
  function start(template?: Template) {
    let body = template ? outlines[template] : '';
    if (related && origin) {
      const link = referenceText(related.page, related.id, [origin.label, origin.host].filter(Boolean).join(' · '));
      if (!template) body = link + '\n';
      else if (body.includes('1. ')) body = body.replace('1. ', '1. ' + link);
      else body = body.trimEnd() + '\n\n' + link + '\n';
    }
    openDraft(createDraft({ title: '', folder: folder ?? '', project, tags: tag ? [tag] : [], body }));
  }
  function updated(p: KnowledgePage) {
    ++seq.current;
    setPages((old) => [...(old ?? []).filter((item) => item.id !== p.id), p]);
    revealDocument(p);
  }
  function revealDocument(p: Summary) {
    if (!matchesFolder(p, folder)) setFolder(null);
    if (project && p.project !== project) setProject('');
    if (tag && !p.tags.includes(tag)) setTag('');
    if (!matchesSearch(p, term, hits) && !p.body?.toLowerCase().includes(term)) setQuery('');
    setJump(undefined);
  }
  async function action(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function documentCard(row: Summary) {
    const hit = hits.get(row.id);
    return (
      <button
        key={row.id}
        data-resource-card
        data-id={row.id}
        className="kb-card"
        aria-current={selected?.id === row.id ? 'page' : undefined}
        onClick={() => {
          setBrowsing(false);
          setReturn('');
          selectedHere.current = row.id;
          setJump(hit ? { id: row.id, line: hit.line } : undefined);
          const remembered = lastChapter.current.split('~')[0] === row.id ? lastChapter.current : '';
          navigate(!hit && remembered ? remembered : row.id);
          if ((developer || narrow) && !hit) {
            if (page?.id === row.id && !narrow) readerHeading.current?.focus({ preventScroll: true });
            else cardFocus.current = row.id;
          }
        }}
      >
        <FileText size={16} aria-hidden="true" />
        <strong title={row.title}>{row.title}</strong>
        <span className="kb-card-path">
          {[
            manual?.ids.includes(row.id) ? manualLabel : row.folder || '未归档',
            row.project,
            row.updated && new Date(row.updated).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        <span className="kb-version">v{row.revision}</span>
        {hit && (
          <small>
            第 {hit.line + 1} 行 · {hit.snippet}
          </small>
        )}
      </button>
    );
  }
  if (initial && canEdit) {
    const target = checking?.editing?.token === token ? checking.editing : undefined;
    const source = target && checkPages.find((p) => p.id === target.id && p.revision === target.revision);
    // A draft can change in another window after the check. Resolve its position
    // against the latest local draft, never write back the copy from the list.
    const sameBody = source && source.id === initial.documentId && source.body === initial.form.body;
    const lines = sameBody ? source.body.split(/\r\n?|\n/) : [];
    const line = target && target.line >= 0 && target.line < lines.length ? target.line : undefined;
    const anchor = line ? lines.slice(0, line).join('\n').length + 1 : 0;
    return (
      <KnowledgeEditor
        key={prefix + token}
        initial={line === undefined ? initial : { ...initial, position: { anchor, head: anchor, top: -1 } }}
        fromCheck={!!target}
        unmatchedLine={target && line === undefined ? target.line + 1 : undefined}
        prefix={prefix}
        active={active}
        folders={folders}
        projects={projects}
        saved={updated}
        manualCopy={copyOrigin.current?.token === token}
        leave={(documentId) =>
          navigate(documentId ?? (copyOrigin.current?.token === token ? copyOrigin.current.link : undefined))
        }
      />
    );
  }
  if (active && checking && !checking.reading && !error)
    return (
      <ReferenceCheck
        pages={checkLoad.pending || checkLoad.failure ? undefined : checkPages}
        failure={checkLoad.failure}
        section={section}
        state={checking}
        cache={referenceCache}
        setState={setChecking}
        close={() => {
          setChecking(undefined);
          referenceCache.current.clear();
          void refresh();
        }}
        refresh={() => void refresh(true)}
        open={(p, line) => {
          if (canEdit) {
            const existing = savedDrafts(prefix).find((d) => d.documentId === p.id);
            const draft = existing ?? createDraft(articleFields(p), p);
            setChecking(
              (prev) => prev && { ...prev, editing: { token: draft.token, id: p.id, revision: p.revision, line } },
            );
            if (existing) navigate('write:' + draft.token);
            else openDraft(draft);
          } else {
            selectedHere.current = p.id;
            revealDocument(p);
            setJump({ id: p.id, line });
            setChecking((prev) => prev && { ...prev, reading: true, editing: undefined });
            navigate(p.id);
          }
        }}
      />
    );

  if (readingManual && selected)
    return (
      <ManualReader
        chapters={chapters}
        selected={selected.id}
        page={page}
        anchor={anchor}
        line={jump?.id === selected.id ? jump.line : undefined}
        active={active}
        error={error}
        back={leaveManual}
        refresh={() => void refresh()}
        edit={canEdit ? editManual : undefined}
        manage={portal ? undefined : onManageManual}
        references={backlinks}
        navigate={(link, line) => {
          if (manual?.ids.includes(link.split('~')[0])) lastChapter.current = link;
          setJump(line === undefined ? undefined : { id: link, line });
          navigate(link);
        }}
      />
    );
  const shelf = !developer && twoColumns && visible.length > 4;
  return (
    <section ref={measure} className="kb-center" data-library={section} aria-label={name}>
      <header className="kb-header">
        <div>
          <BookOpen size={18} />
          <h1>{developer ? '团队文档' : '文档库'}</h1>
          {pages && <span className="kb-count">{visible.length} 篇</span>}
        </div>
        <div>
          {developer && !!manual?.ids.length && (
            <button
              type="button"
              className="secondary-button kb-manual"
              onClick={() => {
                setJump(undefined);
                navigate(
                  chapters.some((chapter) => lastChapter.current.split('~')[0] === chapter.id)
                    ? lastChapter.current
                    : 'folder:' + manualFolder,
                );
              }}
            >
              Linux 命令手册 · {manual.ids.length} 篇
            </button>
          )}
          <button
            className="secondary-button"
            disabled={!pages || !!error}
            onClick={() => {
              setChecking(
                checking?.reading
                  ? { ...checking, reading: false }
                  : { folder: folder || '', source: '', kind: '', limit: 50, top: 0 },
              );
              void refresh(true);
            }}
          >
            {checking?.reading ? '返回引用检查' : '检查引用'}
          </button>
          <button className="icon-button" aria-label="刷新文档" onClick={() => void refresh()}>
            <RefreshCw size={16} />
          </button>
          {canEdit && (
            <>
              <select
                aria-label="从模板新建"
                value=""
                disabled={!pages || (!!related && !origin)}
                onChange={(e) => start(e.target.value as Template)}
              >
                <option value="">从模板新建</option>
                {templates.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
              <button className="run-button" disabled={!pages || (!!related && !origin)} onClick={() => start()}>
                <Plus size={15} />
                新建文档
              </button>
            </>
          )}
        </div>
      </header>
      {developer && !portal && !!manual?.hidden && (
        <p className="pc-notice" role="status">
          旧版文档设置隐藏了 {manual.hidden} 篇 Linux 命令手册。
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={async () => {
              if (
                !(await confirm({
                  title: '恢复隐藏的手册章节',
                  detail: (
                    <>
                      将重新显示 <strong>{manual.hidden} 篇只读章节</strong>。自建文档和已编辑的副本都会保留。
                    </>
                  ),
                  confirm: '恢复显示',
                  cancel: '取消',
                  primary: true,
                }))
              )
                return;
              setBusy(true);
              try {
                await request('restore-manual');
                await refresh();
                setJump(undefined);
                navigate('folder:' + manualFolder);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            恢复显示
          </button>
        </p>
      )}
      {developer && manualRevision && manual?.error && (
        <p className="pc-notice" role="status">
          {portal ? '共享主机暂未提供 Linux 命令手册。' : manual.error}{' '}
          {!portal && onManageManual && (
            <button type="button" className="text-button" onClick={onManageManual}>
              管理 Linux 命令手册插件
            </button>
          )}
        </p>
      )}
      {folderInput === null && error && (
        <p role="alert" className="pc-notice">
          {error}
        </p>
      )}
      {token && !initial && (
        <p role="status">
          此草稿已结束或仅保存在原设备上。
          <button className="text-button" onClick={() => navigate()}>
            返回文档目录
          </button>
        </p>
      )}
      {!pages && !error && <Skeleton kind="list" label={developer ? '正在读取开发文档' : '正在读取知识库'} />}
      {pages && (
        <div className="kb-layout" data-compact={narrow} data-shelf={shelf} data-focus={!narrow && readingOnly && !!page}>
          {narrow && id && selected && (
            <button
              className="secondary-button kb-reader-switch"
              aria-expanded={browsing}
              onClick={(event) => {
                // Keyboard activation and pointer activation must have the same
                // restoration target, even on platforms that do not focus buttons.
                event.currentTarget.focus({ preventScroll: true });
                switchFocus.current = event.currentTarget;
                setBrowsing(!browsing);
              }}
            >
              {browsing ? '返回正文' : '文档目录'}
            </button>
          )}
          <aside className="kb-library" hidden={narrow ? !!id && !!selected && !browsing : readingOnly && !!page}>
            <div className="kb-search-row">
              <label className="kb-search">
                <Search size={16} />
                <TextInput
                  embedded
                  type="search"
                  aria-label={developer ? '开发文档全文搜索' : '知识库全文搜索'}
                  placeholder={developer ? '搜索全部文档、命令或用法' : '搜索标题或正文'}
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setJump(undefined);
                    if (developer) {
                      setFolder(null);
                      setProject('');
                      setTag('');
                    }
                  }}
                />
              </label>
              <div className="kb-fields">
                <select aria-label="筛选项目" value={project} onChange={(e) => setProject(e.target.value)}>
                  <option value="">全部项目</option>
                  {projects.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
                <select aria-label="筛选标签" value={tag} onChange={(e) => setTag(e.target.value)}>
                  <option value="">全部标签</option>
                  {tags.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="kb-folder-nav">
              <select
                aria-label="筛选目录"
                value={folder === null ? '*' : folder ? '/' + folder : ''}
                onChange={(e) => setFolder(e.target.value === '*' ? null : e.target.value.slice(1))}
              >
                <option value="*">全部目录</option>
                <option value="">未归档</option>
                {folders.map((f) => (
                  <option key={f} value={'/' + f}>
                    {f === manualFolder && chapters.length ? manualLabel : f}
                  </option>
                ))}
              </select>
              {canEdit && (
                <button
                  className="icon-button"
                  title="新建目录"
                  aria-label="新建目录"
                  onClick={() => setFolderInput(folder ? folder + '/' : '')}
                >
                  <FolderPlus size={16} />
                </button>
              )}
            </div>
            {folderInput !== null && canEdit && (
              <WorkspaceDialog title="新建目录" closeLabel="关闭新建目录" close={() => setFolderInput(null)} busy={busy}>
                <form
                  className="kb-folder-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void action(async () => {
                      const all = await request<string[]>('create-folder', { folder: folderInput });
                      setDirectories(all);
                      setFolder(
                        folderInput
                          .split('/')
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .join('/'),
                      );
                      setFolderInput(null);
                    });
                  }}
                >
                  <small>
                    {folder ? '当前目录 · ' + folder : '文档库根目录'}，用斜杠分隔多级目录，例如 基础知识 / 网络。
                  </small>
                  <TextInput
                    autoFocus
                    aria-label="目录路径"
                    placeholder="基础知识 / 网络"
                    required
                    maxLength={240}
                    value={folderInput}
                    onChange={(e) => setFolderInput(e.target.value)}
                  />
                  <button disabled={busy} className="secondary-button">
                    创建目录
                  </button>
                  <button type="button" className="text-button" onClick={() => setFolderInput(null)}>
                    取消
                  </button>
                </form>
                {error && <p role="alert">{error}</p>}
              </WorkspaceDialog>
            )}
            {drafts.length > 0 && (
              <FloatingDetails className="kb-drafts">
                <summary>本机草稿 · {drafts.length}</summary>
                <div className="disclosure-scroll">
                  {drafts.map((d) => (
                    <button className="text-button" key={d.token} onClick={() => navigate('write:' + d.token)}>
                      <strong>{d.form.title || '无标题草稿'} · 继续写作</strong>
                      <small>
                        {d.documentId ? pages.find((p) => p.id === d.documentId)?.title || '原文档不可用' : '新文档'} ·{' '}
                        {new Date(d.time).toLocaleString()}
                      </small>
                    </button>
                  ))}
                </div>
              </FloatingDetails>
            )}
            {related && (
              <div className="kb-scope">
                {origin
                  ? [origin.label, origin.host].filter(Boolean).join(' · ')
                  : originLoading
                    ? '正在读取实例…'
                    : resourceNames[related.page] + '不可用'}{' '}
                · 关联手册{' '}
                <button className="text-button" onClick={() => navigate()}>
                  查看全部
                </button>
              </div>
            )}
            {selected && !visible.slice(0, cardLimit).includes(selected) && (
              <small>另保留正在阅读的文档「{selected.title}」。</small>
            )}
            {!cards.length && (!term || (search?.term === term && search.libraryKey === libraryKey)) && narrow && (
              <small role="status">{pages.length ? '没有匹配的文档。' : '当前文档库还没有文档。'}</small>
            )}
            <div
              className="kb-cards"
              onScroll={(e) => {
                shelfTop.current = e.currentTarget.scrollTop;
              }}
              data-section={section}
              ref={grid}
              aria-label="文档目录"
            >
              {developer && !term
                ? [...byFolder].map(([path, rows]) => (
                    <details className="dev-doc-folder" key={path} open>
                      <summary>
                        <FolderOpen size={15} /> {path === manualFolder && chapters.length ? manualLabel : path || '未归档'}{' '}
                        <small>
                          {rows.length}
                          {rows.every((row) => manual?.ids.includes(row.id)) ? ' · 只读' : ''}
                        </small>
                      </summary>
                      {rows.map(documentCard)}
                    </details>
                  ))
                : cards.map(documentCard)}
              {cards.length < visible.length && (
                <button className="text-button" onClick={() => setCardLimit((n) => n + 100)}>
                  显示更多文档（还有 {visible.length - cards.length} 篇）
                </button>
              )}
            </div>
          </aside>
          <article
            ref={currentSheet}
            className="kb-reader"
            data-side={developer && wide}
            hidden={narrow && !!selected && (browsing || !id)}
          >
            {page ? (
              <KnowledgeReader
                page={page}
                key={page.id}
                anchor={page.id === id ? anchor : undefined}
                jump={jump ?? seededJump}
                side={developer && wide}
                actions={
                  <>
                    <div className="kb-actions">
                      {!narrow && (
                        <button
                          className="text-button"
                          aria-pressed={readingOnly}
                          onClick={() => focusReading(!readingOnly)}
                        >
                          {readingOnly ? '显示文档目录' : '专注阅读'}
                        </button>
                      )}
                      {developer && !narrow && !readingOnly && (
                        <button
                          className="text-button"
                          onClick={() => {
                            const selected = grid.current?.querySelector<HTMLButtonElement>('[aria-current="page"]');
                            const group = selected?.closest('details');
                            if (group) group.open = true;
                            (selected ?? grid.current?.closest('aside')?.querySelector('input'))?.focus();
                          }}
                        >
                          返回文档目录
                        </button>
                      )}
                      {returnLink && returnLink !== page.id && (
                        <button
                          className="text-button"
                          onClick={() => {
                            selectedHere.current = returnLink;
                            setJump(undefined);
                            navigate(returnLink);
                            setReturn('');
                          }}
                        >
                          返回上篇
                        </button>
                      )}
                      <ResourceLink page={section} id={page.id} compact />
                      {canEdit &&
                        (reference ? (
                          <button className="secondary-button" onClick={() => editManual(page, page.id)}>
                            编辑副本
                          </button>
                        ) : (
                          <button
                            className="run-button"
                            onClick={() => {
                              const existing = drafts.find((d) => d.documentId === page.id);
                              if (existing) navigate('write:' + existing.token);
                              else openDraft(createDraft(articleFields(page), page));
                            }}
                          >
                            编辑文档
                          </button>
                        ))}
                      {!reference && (
                        <FloatingDetails className="kb-document-actions" panelTitle={page.title}>
                          <summary>文档操作与版本</summary>
                          <div className="kb-action-panel">
                            <strong>{page.title}</strong>
                            <span className="kb-meta">
                              v{page.revision} · {page.actor} · {new Date(page.updated).toLocaleString()}
                            </span>
                            <button
                              className="secondary-button"
                              onClick={(e) => {
                                const details = e.currentTarget.closest('details');
                                if (details) details.open = false;
                                setVersions(page);
                              }}
                            >
                              版本历史
                            </button>
                            {canEdit && (
                              <button
                                className="text-button kb-delete"
                                disabled={busy}
                                onClick={async (e) => {
                                  const details = e.currentTarget.closest('details');
                                  if (details) details.open = false;
                                  if (
                                    await confirm({
                                      title: '删除文档？',
                                      detail: (
                                        <span className="kb-removal">
                                          <strong>{page.title}</strong>
                                          <span>本文及其版本历史将一并删除。</span>
                                        </span>
                                      ),
                                      confirm: '删除文档',
                                      cancel: '取消',
                                    })
                                  ) {
                                    void action(async () => {
                                      await request('remove', { id: page.id, revision: page.revision });
                                      setReturn('');
                                      await refresh();
                                      navigate();
                                      requestAnimationFrame(() =>
                                        grid.current?.closest('aside')?.querySelector('input')?.focus(),
                                      );
                                    });
                                  } else readerHeading.current?.focus({ preventScroll: true });
                                }}
                              >
                                删除
                              </button>
                            )}
                          </div>
                        </FloatingDetails>
                      )}
                    </div>
                  </>
                }
                header={
                  <>
                    <h2 ref={readerHeading} tabIndex={-1}>
                      {page.title}
                    </h2>
                    <p className="kb-meta">
                      {[
                        reference ? manualLabel : page.folder || '未归档',
                        page.project,
                        'v' + page.revision,
                        page.actor,
                        new Date(page.updated).toLocaleString(),
                        ...page.tags,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {reference && <small className="kb-readonly">只读手册，编辑副本会在开发文档中另存。</small>}
                  </>
                }
                backlinks={
                  !!backlinks.length && (
                    <aside className="kb-backlinks">
                      <h3>引用本文的文档</h3>
                      {backlinks.map((p) => (
                        <button
                          className="text-button"
                          key={p.id}
                          onClick={() => {
                            setReturn(page.id);
                            selectedHere.current = p.id;
                            setJump(undefined);
                            navigate(p.id);
                          }}
                        >
                          {p.title}
                          <small>{[p.folder, p.project, 'v' + p.revision].filter(Boolean).join(' · ')}</small>
                        </button>
                      ))}
                    </aside>
                  )
                }
              />
            ) : selected || (term && (search?.term !== term || search.libraryKey !== libraryKey)) ? (
              <Skeleton kind="list" label={selected ? '正在读取正文' : '正在搜索文档'} />
            ) : (
              <p className="kb-empty">
                {missing
                  ? '链接中的文档已删除或不存在。'
                  : !pages.length
                    ? '当前文档库还没有文档。'
                    : related
                      ? '没有文档引用这个实例。'
                      : '当前条件下没有文档。'}
              </p>
            )}
          </article>
        </div>
      )}
      {active && versions && (
        <Versions
          page={versions}
          close={() => {
            setVersions(undefined);
            requestAnimationFrame(() => readerHeading.current?.focus({ preventScroll: true }));
          }}
          editable={canEdit}
          busy={busy}
          error={error}
          restore={(version) =>
            void action(async () => {
              const p = await request<KnowledgePage>('restore', {
                id: versions.id,
                revision: versions.revision,
                version,
              });
              updated(p);
              setVersions(undefined);
              navigate(p.id);
              requestAnimationFrame(() => readerHeading.current?.focus({ preventScroll: true }));
            })
          }
        />
      )}
    </section>
  );
}
