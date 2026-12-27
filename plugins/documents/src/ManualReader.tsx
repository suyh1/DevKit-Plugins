import { useEffect, useLayoutEffect, useRef, useState, useMemo } from 'react';
import { ArrowLeft, BookOpen, ChevronRight, Edit3, List, Search } from 'lucide-react';
import FloatingDetails from 'devkit:v1/FloatingDetails';
import { TextInput } from 'devkit:v1/TextControl';
import { ResourceLink } from 'devkit:v1/navigation';
import { useDocumentLibrary, type KnowledgePage } from './knowledge-api';
import { type bodyMatch, locateCommand, manualCommands } from './knowledge-markdown';
import { useCodeBlockColors } from './knowledge-code-blocks';
import { CodeCopies } from './CodeCopies';
import './manual.css';

type Chapter = Pick<KnowledgePage, 'id' | 'title'>;
type Hit = NonNullable<ReturnType<typeof bodyMatch>>;
type Props = {
  chapters: Chapter[];
  page?: KnowledgePage;
  selected: string;
  anchor?: string;
  line?: number;
  error: string;
  active: boolean;
  back: (link:string) => void;
  refresh: () => void;
  edit?: (source: KnowledgePage, link: string) => void;
  navigate: (id: string, line?: number) => void;
  manage?: () => void;
  references: Chapter[];
};

export function ManualReader({
  chapters,
  page,
  selected,
  anchor,
  line,
  error,
  active,
  back,
  edit,
  refresh,
  navigate,
  manage,
  references,
}: Props) {
  const { request, section } = useDocumentLibrary();
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const [matches, setMatches] = useState<{ term: string; hits: Map<string, Hit>; error?: string }>();
  const [browsing, setBrowsing] = useState(false);
  const [focus, setFocus] = useState(false);
  const memory = useRef(new Map<string, string>());
  const chapterList = useRef<HTMLElement>(null);
  const toc = useRef<HTMLElement>(null);
  const article = useRef<HTMLDivElement>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!term || !active) return;
    let live = true;
    const timer = setTimeout(() => {
      void request<{ hits: [string, Hit][] }>('library', { search: term })
        .then((result) => {
          if (live) setMatches({ term, hits: new Map(result.hits) });
        })
        .catch((e: Error) => {
          if (live) setMatches({ term, hits: new Map(), error: e.message });
        });
    }, 140);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [term, request, active, retry]);
  const commands = useMemo(() => (page ? manualCommands(page.body) : []), [page]);
  const index = locateCommand(commands, anchor, line);
  const current = commands[index],
    next = commands[index + 1];
  const link = selected + (current ? '~' + current.key : '');
  const html = current?.html ?? '';
  const rendered = useMemo(() => ({ __html: html }), [html]);
  const busy = !!term && term !== matches?.term;
  const hits = !busy && term ? matches?.hits : undefined;
  const result = chapters
    .map((chapter, i) => ({ chapter, number: i + 1, hit: hits?.get(chapter.id) }))
    .filter(({ chapter, hit }) => !term || hit || chapter.title.toLowerCase().includes(term))
    .sort((a, b) => Number(!!b.hit?.heading) - Number(!!a.hit?.heading));
  const [move, setMove] = useState(0);
  useCodeBlockColors(article, html);
  useLayoutEffect(() => {
    if (!active || !current || !article.current || browsing) return;
    memory.current.set(selected, current.key);
    const heading = article.current.querySelector<HTMLElement>('[data-kb-heading]');
    const target =
      line !== undefined && !anchor
        ? ([...article.current.querySelectorAll<HTMLElement>('[data-kb-line]')]
            .filter((node) => Number(node.dataset.kbLine) <= line)
            .at(-1) ?? heading)
        : heading;
    if (!target) return;
    target.tabIndex = -1;
    target.classList.add('kb-location');
    if (move || line !== undefined || anchor || document.activeElement === document.body) {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    }
    for (const container of [chapterList.current, toc.current]) {
      const item = container?.querySelector<HTMLElement>('[aria-current]');
      if (!container || !item) continue;
      const rect = item.getBoundingClientRect(),
        bounds = container.getBoundingClientRect();
      if (rect.top < bounds.top || rect.bottom > bounds.bottom) container.scrollTop += rect.top - bounds.top - 20;
    }
    return () => target.classList.remove('kb-location');
  }, [active, current, selected, anchor, line, move, browsing]);
  function choose(id: string, hit?: Hit) {
    const key = memory.current.get(id);
    setBrowsing(false);
    setMove((n) => n + 1);
    navigate(id + (!hit && key ? '~' + key : ''), hit?.line);
  }
  function showChapters() {
    setFocus(false);
    setBrowsing(true);
    requestAnimationFrame(() => {
      const root = chapterList.current;
      (root?.querySelector<HTMLElement>('[aria-current]') ?? root?.querySelector('button'))?.focus();
    });
  }
  function openCommand(key: string) {
    setBrowsing(false);
    setMove((n) => n + 1);
    navigate(selected + '~' + key);
  }
  const editCopy = page && edit && (
    <button type="button" className="run-button" onClick={() => edit(page, link)}>
      <Edit3 size={15} />
      编辑副本
    </button>
  );
  return (
    <section
      className="kb-center kb-handbook"
      aria-label="Linux 命令手册"
      data-reading={focus}
      data-browsing={browsing}
    >
      <header className="manual-tools">
        <div>
          <button className="text-button" onClick={()=>back(link)}>
            <ArrowLeft size={15} />
            开发文档
          </button>
          <button
            className="secondary-button manual-show-chapters"
            aria-expanded={browsing}
            onClick={() => (browsing ? setBrowsing(false) : showChapters())}
          >
            <List size={15} />
            {browsing ? '返回正文' : '目录'}
          </button>
          <span className="manual-count">共 {chapters.length} 篇</span>
        </div>
        <div className="kb-actions">
          <button
            className="text-button manual-focus"
            aria-pressed={focus}
            onClick={() => {
              setBrowsing(false);
              setFocus(!focus);
            }}
          >
            {focus ? '显示目录' : '专注阅读'}
          </button>
          {current && <ResourceLink page={section} id={link} compact />}
          {editCopy}
          {page && (
            <FloatingDetails className="manual-actions">
              <summary>手册操作与版本</summary>
              <div className="manual-options">
                <strong>{page.title} · 只读</strong>
                <span>
                  v{page.revision} · {page.actor} · {new Date(page.updated).toLocaleDateString()}
                </span>
                <ResourceLink page={section} id={page.id} />
                <p>复制前请核对命令参数。原章节由手册插件提供，不参与自建文档的引用检查。</p>
                {editCopy && (
                  <div>
                    {editCopy}
                    <span>保存到开发文档 / 未归档，可在文档属性中调整。</span>
                  </div>
                )}
                {manage && (
                  <button type="button" className="text-button" onClick={manage}>
                    管理手册插件
                  </button>
                )}
              </div>
            </FloatingDetails>
          )}
        </div>
      </header>
      {error && (
        <p role="alert" className="pc-notice">
          {error}
          <button className="text-button" onClick={refresh}>
            重试
          </button>
        </p>
      )}
      <div className="manual-layout">
        <aside className="manual-index">
          <label className="kb-search">
            <Search size={15} />
            <TextInput
              type="search"
              embedded
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索命令或章节"
              aria-label="搜索命令或章节"
            />
          </label>
          <h2>
            Linux 命令手册 <small>只读 · {chapters.length} 篇</small>
          </h2>
          <nav
            aria-label="手册章节"
            ref={chapterList}
            onKeyDown={(event) => {
              if (!['Home', 'End', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
              const entries = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.manual-chapter'));
              if (!entries.length) return;
              event.preventDefault();
              const pos = entries.indexOf(event.target as HTMLButtonElement);
              entries[
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? entries.length - 1
                    : (pos + (event.key === 'ArrowUp' ? -1 : 1) + entries.length) % entries.length
              ]?.focus();
            }}
          >
            {result.map(({ chapter, hit, number }) => (
              <button
                type="button"
                className="manual-chapter"
                key={chapter.id}
                aria-current={selected === chapter.id ? 'page' : undefined}
                onClick={() => choose(chapter.id, hit)}
              >
                <span>{String(number).padStart(2, '0')}</span>
                <span>
                  {chapter.title}
                  {hit && <small>{hit.snippet}</small>}
                </span>
              </button>
            ))}
            {busy ? (
              <p role="status">正在检索…</p>
            ) : term && matches?.error ? (
              <p role="alert">
                {matches.error}
                <button className="text-button" onClick={() => setRetry((n) => n + 1)}>
                  重试
                </button>
              </p>
            ) : (
              !result.length && (
                <p role="status">
                  没有匹配的章节。
                  <button className="text-button" onClick={() => setQuery('')}>
                    清空搜索
                  </button>
                </p>
              )
            )}
          </nav>
        </aside>
        <article className="manual-reader">
          {!page ? (
            <p role="status">{error ? '暂时无法打开章节。' : '正在读取章节…'}</p>
          ) : (
            <>
              <header>
                <h2>
                  <BookOpen size={16} />
                  {page.title}
                </h2>
                <label className="manual-picker">
                  <select
                    aria-label="切换当前命令"
                    value={current?.key ?? ''}
                    onChange={(event) => openCommand(event.target.value)}
                  >
                    {commands.map((command, i) => (
                      <option key={command.key} value={command.key}>
                        {command.title} · {i + 1} / {commands.length}
                      </option>
                    ))}
                  </select>
                </label>
              </header>
              {anchor && current?.key !== anchor && (
                <p className="pc-notice" role="status">
                  原命令已更新，以下从本章第一条开始。
                </p>
              )}
              {current ? (
                <>
                  <div className="kb-prose manual-body" ref={article} dangerouslySetInnerHTML={rendered} />
                  <CodeCopies root={article} html={html} />
                </>
              ) : (
                <p role="status">本章暂无命令。</p>
              )}
              <footer>
                <small>只读手册{edit ? '　编辑请创建文档副本' : '　复制前请核对命令参数'}</small>
                {next ? (
                  <button className="text-button" onClick={() => openCommand(next.key)}>
                    <ChevronRight size={14} />
                    下一条　{next.title}
                  </button>
                ) : (
                  <button className="text-button" onClick={showChapters}>
                    返回章节目录
                  </button>
                )}
              </footer>
              {!!references.length && (
                <aside className="kb-backlinks">
                  <h3>引用本章的文档</h3>
                  {references.map((ref) => (
                    <button type="button" className="text-button" key={ref.id} onClick={() => navigate(ref.id)}>
                      {ref.title}
                    </button>
                  ))}
                </aside>
              )}
            </>
          )}
        </article>
        {!!commands.length && (
          <aside className="manual-contents">
            <h2>
              本文目录 <small>{commands.length} 个命令</small>
            </h2>
            <nav ref={toc} aria-label="本文命令">
              {commands.map((command) => (
                <button
                  type="button"
                  key={command.key}
                  aria-current={current === command ? 'location' : undefined}
                  onClick={() => openCommand(command.key)}
                >
                  {command.title}
                </button>
              ))}
            </nav>
            {manage && (
              <button type="button" className="text-button" onClick={manage}>
                <BookOpen size={15} />
                管理手册插件
              </button>
            )}
          </aside>
        )}
      </div>
    </section>
  );
}
