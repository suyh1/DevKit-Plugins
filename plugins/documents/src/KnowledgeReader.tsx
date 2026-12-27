import { CodeCopies } from './CodeCopies';
import { type ReactNode } from 'react';
import FloatingDetails from 'devkit:v1/FloatingDetails';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDocumentLibrary, type KnowledgePage } from './knowledge-api';
import { useCodeBlockColors } from './knowledge-code-blocks';
import { articleLayout, resourceTarget } from './knowledge-markdown';
import { openWorkspaceLink, ResourceLink, workspaceHash } from 'devkit:v1/navigation';
import { useWorkspaceGuard } from 'devkit:v1/related';

export function KnowledgeReader({
  page,
  anchor,
  jump,
  side,
  header,
  actions,
  backlinks,
}: {
  page: KnowledgePage;
  side: boolean;
  header: ReactNode;
  actions: ReactNode;
  backlinks: ReactNode;
  anchor?: string;
  jump?: { id: string; line: number };
}) {
  const { section } = useDocumentLibrary();
  const [limit, setLimit] = useState(60);
  useEffect(() => setLimit(60), [page.id]);
  const content = useMemo(() => articleLayout(page.body), [page.body]);
  const ContentsDetails = !side && content.headings.length > 6 ? FloatingDetails : 'details';
  const root = useRef<HTMLDivElement>(null),
    guard = useWorkspaceGuard();
  useCodeBlockColors(root, content.html);
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    let target: HTMLElement | undefined;
    if (anchor)
      target = [...node.querySelectorAll<HTMLElement>('[data-kb-heading]')].find((n) => n.dataset.kbHeading === anchor);
    else if (jump?.id === page.id)
      target = [...node.querySelectorAll<HTMLElement>('[data-kb-line]')]
        .filter((n) => Number(n.dataset.kbLine) <= jump.line)
        .at(-1);
    target?.scrollIntoView({ block: 'center' });
    if (target) {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.classList.add('kb-location');
      return () => target.classList.remove('kb-location');
    }
  }, [content, anchor, jump, page.id]);
  const contents = content.headings.length > 0 && (
    <ContentsDetails className="kb-toc" key={String(side)} open={side || undefined}>
      <summary>本文目录 · {content.headings.length}</summary>
      <nav aria-label="本文目录" className={ContentsDetails === 'details' ? 'disclosure-scroll' : undefined}>
        {content.headings.slice(0, limit).map((h) => (
          <div key={h.key} style={{ paddingInlineStart: Math.max(0, h.level - 2) * 10 }}>
            <button
              className="text-button"
              aria-current={anchor === h.key || (!anchor && h === content.headings[0]) ? 'location' : undefined}
              onClick={(event) => {
                const directory = event.currentTarget.closest('details');
                if (directory && !side) directory.open = false;
                openWorkspaceLink(section, page.id + '~' + h.key);
                const heading = root.current?.querySelector<HTMLElement>('[data-kb-heading="' + h.key + '"]');
                if (heading) {
                  heading.tabIndex = -1;
                  heading.focus({ preventScroll: true });
                  heading.scrollIntoView({ block: 'center' });
                }
              }}
            >
              {h.title}
            </button>
            <ResourceLink page={section} id={page.id + '~' + h.key} compact />
          </div>
        ))}
        {content.headings.length > limit && (
          <button className="text-button" onClick={() => setLimit((n) => n + 60)}>
            再显示 60 个标题
          </button>
        )}
      </nav>
    </ContentsDetails>
  );
  return (
    <>
      <section className="kb-article">
        <header className="kb-article-actions">
          {actions}
          {!side && contents}
        </header>
        <div className="kb-paper">
          {header}
          <div
            className="kb-prose"
            ref={root}
            onClick={(event) => {
              const link = resourceTarget((event.target as Element).closest('a')?.getAttribute('href') ?? '');
              if (!link) return;
              event.preventDefault();
              if (guard(link.page)) {
                history.replaceState(history.state, '', workspaceHash(section, page.id + (anchor ? '~' + anchor : '')));
                openWorkspaceLink(link.page, link.id);
              }
            }}
            dangerouslySetInnerHTML={{ __html: content.html }}
          />
          <CodeCopies root={root} html={content.html} />
          {!side && backlinks}
        </div>
      </section>
      {side && !!(contents || backlinks) && (
        <aside className="kb-outline">
          {contents}
          {backlinks}
        </aside>
      )}
    </>
  );
}
