import MarkdownIt from 'markdown-it';

const md = new MarkdownIt({ html: false }).disable('image');
export const resourceKinds = ['knowledge', 'dev-docs', 'jar', 'nginx', 'projects', 'lan-hosts', 'http', 'monitor'] as const;
export type ResourceKind = (typeof resourceKinds)[number];
export const resourceNames: Record<ResourceKind, string> = {
  knowledge: '知识库文档',
  'dev-docs': '开发文档',
  jar: '应用服务',
  nginx: 'Nginx 实例',
  projects: '项目入口',
  'lan-hosts': '远程主机与终端',
  http: '接口',
  monitor: '监控项',
};
export function resourceTarget(hash: string) {
  const match = /^#([^/]+)\/(.+)$/.exec(hash);
  const page = resourceKinds.find((kind) => kind === match?.[1]);
  if (!match || !page) return;
  try {
    return { page, id: decodeURIComponent(match[2]) };
  } catch {
    return;
  }
}
// Only explicit web links and resource references are actionable in a shared article.
md.validateLink = (href) => /^https?:\/\//i.test(href) || !!resourceTarget(href);
md.renderer.rules.link_open = (tokens, i, options, _env, renderer) => {
  if (!resourceTarget(tokens[i].attrGet('href') ?? '')) {
    tokens[i].attrSet('target', '_blank');
    tokens[i].attrSet('rel', 'noopener noreferrer');
  }
  return renderer.renderToken(tokens, i, options);
};
export function renderArticle(body: string) {
  const tokens = md.parse(body, {});
  tokens.forEach((_, i) => formatTask(tokens, i));
  return md.renderer.render(tokens, md.options, {});
}
// Only recognize Markdown task list markers. Preserve links, lists, code and
// real tables. A plain text handoff may include the owner and state after pipes.
function formatTask(tokens: ReturnType<typeof md.parse>, index: number) {
  const item = tokens[index],
    inline = tokens[index + 2];
  if (item.type !== 'list_item_open' || tokens[index + 1]?.type !== 'paragraph_open' || inline?.type !== 'inline') return;
  const first = inline.children?.[0];
  if (first?.type !== 'text') return;
  const match = /^\[([ xX])\]\s+/.exec(first.content);
  if (!match) return;
  item.attrSet('data-kb-task', match[1] === ' ' ? 'open' : 'done');
  item.attrSet('aria-label', match[1] === ' ' ? '待核对' : '已核对');
  first.content = first.content.slice(match[0].length);
  if (inline.children?.length !== 1) return;
  const fields = first.content.split(/\s+\|\s+/);
  if (fields.length === 3 && fields.every((v) => v.trim())) {
    first.type = 'handoff';
    first.meta = fields;
  }
}
md.renderer.rules.handoff = (tokens, i) => {
  const columns = tokens[i].meta as string[];
  return columns
    .map((value, index) => '<span class="kb-task-' + index + '">' + md.utils.escapeHtml(value) + '</span>')
    .join('');
};
function parseArticle(body: string) {
  const tokens = md.parse(body, {}),
    headings: { key: string; title: string; level: number }[] = [];
  const counts = new Map<string, number>();
  tokens.forEach((token, i) => {
    formatTask(tokens, i);
    if (token.map) token.attrSet('data-kb-line', String(token.map[0]));
    if (token.type !== 'heading_open') return;
    const title = tokens[i + 1]?.content ?? '';
    let hash = 2166136261;
    for (const ch of title) hash = Math.imul(hash ^ ch.codePointAt(0)!, 16777619);
    const base = (hash >>> 0).toString(36),
      count = (counts.get(base) ?? 0) + 1;
    counts.set(base, count);
    const key = 'h' + base + '-' + count;
    token.attrSet('data-kb-heading', key);
    headings.push({ key, title, level: Number(token.tag.slice(1)) });
  });
  return { tokens, headings };
}
export function articleLayout(body: string) {
  const { tokens, headings } = parseArticle(body);
  return { html: md.renderer.render(tokens, md.options, {}), headings };
}
export function articleReferences(body: string) {
  const { tokens, headings } = parseArticle(body);
  const links: { page: ResourceKind; id: string; anchor: string; line: number }[] = [];
  for (const block of tokens) {
    let line = block.map?.[0] ?? 0;
    for (const child of block.children ?? []) {
      if (child.type === 'softbreak' || child.type === 'hardbreak') line++;
      if (child.type !== 'link_open') continue;
      const target = resourceTarget(child.attrGet('href') ?? '');
      if (!target || !['knowledge', 'dev-docs'].includes(target.page)) continue;
      const [id, anchor = ''] = target.id.split('~', 2);
      links.push({ page: target.page, id, anchor, line });
    }
  }
  return { links, anchors: new Set(headings.map((h) => h.key)) };
}
export function searchIndex(body: string, preferHeading: boolean) {
  const lower = body.toLowerCase();
  const headings = new Map<string, number>();
  if (preferHeading) {
    for (const m of lower.matchAll(/^#{1,6} (.+)$/gm)) {
      const title = m[1].trim();
      if (!headings.has(title)) headings.set(title, m.index!);
    }
  }
  return { lower, headings };
}
export function bodyMatch(body: string, query: string, preferHeading = false, index?: ReturnType<typeof searchIndex>) {
  const term = query.trim().toLowerCase();
  if (!term) return;
  const { lower, headings } = index ?? searchIndex(body, preferHeading);
  const heading = headings.get(term);
  const offset = heading ?? lower.indexOf(term);
  if (offset < 0) return;
  const start = body.lastIndexOf('\n', offset - 1) + 1,
    end = body.indexOf('\n', offset);
  return {
    ...(heading !== undefined && { heading: true }),
    line: body.slice(0, start).split('\n').length - 1,
    snippet: body.slice(Math.max(start, offset - 32), Math.min(end < 0 ? body.length : end, offset + term.length + 52)),
  };
}
export function resourceKeys(body: string) {
  const keys = new Set<string>();
  if (!body.includes('#') && !body.includes('&')) return keys;
  for (const block of md.parse(body, {})) {
    for (const token of block.children ?? []) {
      if (token.type !== 'link_open') continue;
      const target = resourceTarget(token.attrGet('href') ?? '');
      if (!target) continue;
      const id = target.page === 'knowledge' || target.page === 'dev-docs' ? target.id.split('~')[0] : target.id;
      keys.add(target.page + '/' + id);
    }
  }
  return keys;
}
export function refersTo(body: string, page: ResourceKind, id: string) {
  return resourceKeys(body).has(page + '/' + id);
}
export function referenceText(page: ResourceKind, id: string, label: string) {
  const clean = label.replace(/[\r\n]+/g, ' ').replace(/[\\[\]]/g, '\\$&');
  const encoded = encodeURIComponent(id).replace(/[()]/g, (char) => '%' + char.charCodeAt(0).toString(16));
  return '[' + clean + '](#' + page + '/' + encoded + ')';
}

// Use the same heading keys as shared document URLs. Only split top-level
// sections, so a fenced example containing "## ..." stays intact.
export function manualCommands(body: string) {
  const { tokens, headings } = parseArticle(body);
  const starts = tokens.flatMap((token, index) => (token.type === 'heading_open' && token.level === 0 ? [index] : []));
  return starts.map((index, i) => {
    const heading = tokens[index];
    const start = i === 0 ? 0 : index;
    const end = starts[i + 1] ?? tokens.length;
    const key = heading.attrGet('data-kb-heading')!;
    const title = headings.find((h) => h.key === key)!.title;
    return { key, title, line: heading.map![0], html: md.renderer.render(tokens.slice(start, end), md.options, {}) };
  });
}

export function locateCommand(commands: { key: string; line: number }[], anchor?: string, line?: number) {
  if (anchor)
    return Math.max(
      0,
      commands.findIndex((item) => item.key === anchor),
    );
  if (line === undefined) return 0;
  for (let i = commands.length - 1; i > 0; i--) if (commands[i].line <= line) return i;
  return 0;
}
