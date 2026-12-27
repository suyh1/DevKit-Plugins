import { useMemo, useState } from 'devkit:react';
import { useList } from '../../../tool-ui/TaskSurface';

const names = { cdata: 'CDATA', comment: '注释', instruction: '处理指令', text: '文本' };
const clipped = (value) => (value.length > 120 ? value.slice(0, 120) + '…' : value);
const whitespace = (n) => n.kind === 'text' && !n.value.trim();

function describe(node) {
  if (node.kind !== 'element') return names[node.kind] + ' ' + (node.target ?? '');
  const id = node.attributes.id ?? node.attributes['xml:id'] ?? node.attributes.name;
  return node.name + (id ? ' ' + id : '');
}

function Label({ node, expanded }) {
  if (node.kind !== 'element') {
    return (
      <>
        <span className="dk-tag">{describe(node)}</span>
        <code>{clipped(whitespace(node) ? JSON.stringify(node.value) : node.value)}</code>
      </>
    );
  }
  const attrs = Object.entries(node.attributes);
  const preview = !expanded && node.children.find((c) => c.kind === 'element' || !whitespace(c));
  return (
    <>
      <strong>{node.name}</strong>
      {attrs.slice(0, 5).map(([key, value]) => (
        <code className="xj-attr" key={key}>
          {clipped(key)}="{clipped(value)}"
        </code>
      ))}
      {attrs.length > 5 && <small>另有 {attrs.length - 5} 个属性</small>}
      {preview && <small className="dk-end xj-hint">{clipped(preview.value ?? preview.name)}</small>}
    </>
  );
}

function rowsOf(tree, open, includeWhitespace) {
  const rows = [];
  function walk(nodes, level = 0, path = '') {
    nodes.forEach((node, i) => {
      if (!includeWhitespace && whitespace(node)) return;
      const id = path + '/' + i;
      const children = node.children?.some((c) => includeWhitespace || !whitespace(c));
      const expanded = !!children && (open[id] ?? !level);
      rows.push({ node, id, expanded, children, level, line: tree.lines.get(node) });
      if (expanded) walk(node.children, level + 1, id);
    });
  }
  walk(tree.nodes);
  return rows;
}

export function Tree({ tree, jump }) {
  const [open, expand] = useState({}),
    [selected, select] = useState(null),
    [space, show] = useState(false);
  const rows = useMemo(() => rowsOf(tree, open, space), [tree, open, space]);
  const { visible, pager, pane } = useList(rows, 100);
  function toggle(event, id, expanded) {
    const row = event.currentTarget.parentElement;
    expand({ ...open, [id]: !expanded });
    if (!expanded)
      requestAnimationFrame(() => {
        if (!row.isConnected) return;
        let child = row.nextElementSibling;
        for (let i = 1; i < 4 && child?.nextElementSibling; i++) {
          const next = child.nextElementSibling;
          if (+next.style.getPropertyValue('--indent') <= +row.style.getPropertyValue('--indent')) break;
          child = next;
        }
        child?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
  }
  return (
    <>
      <div ref={pane} className="xj-tree dk-pane" role="region" aria-label="结构树">
        {visible.map(({ node, id, children, expanded, level, line }) => (
          <div
            key={id}
            className="xj-row"
            style={{ '--indent': level }}
            data-selected={selected === id || undefined}
          >
            {children ? (
              <button
                type="button"
                className="dk-button xj-disclose"
                aria-label={(expanded ? '收起 ' : '展开 ') + describe(node)}
                aria-expanded={expanded}
                onClick={(e) => toggle(e, id, expanded)}
              >
                {expanded ? '▾' : '▸'}
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              className="dk-button xj-item"
              aria-pressed={selected === id}
              title={line ? '定位原文第 ' + line + ' 行' : undefined}
              onClick={() => {
                select(id);
                if (line) jump(line);
              }}
            >
              <Label node={node} expanded={expanded} />
            </button>
          </div>
        ))}
      </div>
      <div className="dk-bar dk-line">
        <small>{rows.length} 个可见节点</small>
        <label className="dk-check">
          <input type="checkbox" checked={space} onChange={(e) => show(e.target.checked)} />
          显示空白节点
        </label>
        <span className="dk-end" />
        {pager}
      </div>
    </>
  );
}
