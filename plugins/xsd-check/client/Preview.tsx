import { DiagnosticDesk, Problems } from '../../../tool-ui/Diagnostics';

function diagnose([doc, line, column, path, text], id, context) {
  const raw = context?.diagnostics?.[id] ?? text;
  const match =
    /^Element '(?:\{[^}]*\})?([^']+)': '([\s\S]*)' is not a valid value of the atomic type '([^']+)'\.$/.exec(
      raw,
    );
  const field = match?.[1];
  const expected = match?.[3];
  const declarations = field ? (context?.definitions?.filter((d) => d.name === field) ?? []) : [];
  const definition = declarations.length === 1 ? declarations[0] : null;
  return {
    id,
    doc,
    second: doc === 'XSD',
    line,
    column,
    path,
    raw,
    shortened: context?.shortened?.includes(id),
    field,
    value: match?.[2],
    expected,
    definition,
  };
}

function Engine({ item, jump, copy, narrow }) {
  const { raw, field, expected, value, path, definition } = item;
  const localName = expected?.split(':').at(-1);
  const example = /^(?:nonNegativeInteger|positiveInteger|integer|int|long|short|unsignedInt|unsignedLong)$/.test(
    localName,
  )
    ? '12'
    : localName === 'decimal'
      ? '12.5'
      : localName === 'boolean'
        ? 'true'
        : localName === 'date'
          ? '2026-01-08'
          : '';
  const engine = (
    <>
      <pre className="dk-engine">{raw}</pre>
      <div className="dk-bar">
        <button type="button" className="dk-button" onClick={() => copy(raw)}>
          {item.shortened ? '复制诊断摘录' : '复制原始诊断'}
        </button>
        {path && <code className="dk-muted">{path}</code>}
      </div>
    </>
  );
  return (
    <>
      {field && (
        <>
          <div className="dk-bar xsd-line">
            <strong>{field}</strong>
            当前值 <code>{value || '（空）'}</code> 需要 <code>{expected}</code>
            {definition?.line > 0 && (
              <button type="button" className="dk-button dk-end" onClick={() => jump(true, definition.line)}>
                定位 XSD 第 {definition.line} 行
              </button>
            )}
          </div>
          {example && (
            <small>
              按实际值改为 {expected} 格式，例如 <code>{example}</code>。
            </small>
          )}
        </>
      )}
      {narrow ? (
        <details>
          <summary>{item.shortened ? '诊断摘录' : '原始诊断'}</summary>
          {engine}
        </details>
      ) : (
        engine
      )}
    </>
  );
}
function Scope({ context }) {
  if (!context?.element) return null;
  const match = context.namespace === context.target;
  return (
    <details className="xsd-scope dk-foot">
      <summary>
        根元素 {context.element} {context.declared ? '已声明' : '未声明'} · 命名空间{match ? '匹配' : '不匹配'}
      </summary>
      <dl>
        <dt>XML 命名空间</dt>
        <dd>{context.namespace || '无'}</dd>
        <dt>XSD 目标命名空间</dt>
        <dd>{context.target || '无'}</dd>
        <dt>模式范围</dt>
        <dd>自包含 XSD 1.0</dd>
      </dl>
    </details>
  );
}
function Verdict({ report }) {
  const compiled = report.rows[0]?.[0] !== 'XSD';
  const unsupported = report.context?.unsupported;
  return (
    <span className="dk-bar status-success" role="status">
      <span className={'dk-tag ' + (compiled ? 'dk-good' : 'dk-bad')}>
        {compiled ? 'XSD 编译通过' : unsupported ? 'XSD 未验证' : 'XSD 编译失败'}
      </span>
      <span className={'dk-tag ' + (!compiled ? '' : report.rows.length ? 'dk-bad' : 'dk-good')}>
        {compiled ? report.summary : 'XML 未运行'}
      </span>
    </span>
  );
}

export function Preview(w) {
  const { result, copy, save } = w;
  const output = () => result.export ?? JSON.stringify(result, null, 2);
  const items = result?.rows.map((row, i) => diagnose(row, i, result.context)) ?? [];
  const total = result?.total ?? result?.context?.total ?? items.length;
  const count = items.length + ' / ' + total + ' 项';
  const documents = [
    {
      name: 'XML',
      title: 'XML 文档',
      accept: '.xml,text/xml,application/xml',
      placeholder: '粘贴 XML，或拖入本地文档',
    },
    {
      name: 'XSD',
      title: '本地 XSD 1.0',
      accept: '.xsd,.xml,text/xml,application/xml',
      placeholder: '粘贴或拖入自包含 XSD 1.0',
    },
  ];
  const footer = result && (
    <>
      <Scope context={result.context} />
      <div className="dk-bar dk-foot">
        <small>
          报告保留 {count}，每条诊断最多 {result.limits?.messageLength ?? 240} 个字符位置。
          {total > items.length && '其余 ' + (total - items.length) + ' 项未收录。'}
          {!!result.shortened && result.shortened + ' 条诊断已摘录，可选中单条查看详情。'}
        </small>
        <span className="dk-end" />
        <button type="button" className="secondary-button" onClick={() => save(output, 'xsd-check.json')}>
          另存 JSON · {count}
        </button>
      </div>
    </>
  );
  const commands = ({ status, headingActions, sample, execute }) => (
    <>
      {result ? <Verdict report={result} /> : status}
      {!result && <small>先编译本地 XSD，再校验 XML</small>}
      <div className="dk-end dk-bar">
        {sample}
        {result && (
          <button className="dk-button" type="button" onClick={() => copy(output)}>
            复制报告 · {count}
          </button>
        )}
        {headingActions}
        {execute}
      </div>
    </>
  );
  return (
    <DiagnosticDesk workbench={w} className="xsd" focusDocument {...{ commands, items, documents }}>
      {({ jump, narrow }) =>
        items.length ? (
          <Problems
            title={items[0].doc + ' 诊断'}
            items={items}
            jump={jump}
            summary={({ field, value, expected, doc, raw }) =>
              field ? (
                <>
                  <b>{field}</b>
                  <strong>{value || '（空）'}</strong>
                  <small>需要 {expected}</small>
                </>
              ) : (
                <>
                  <strong>{doc}</strong>
                  <span>
                    {raw.includes('does not resolve to a(n) type definition') ? '未找到声明中指定的类型' : raw}
                  </span>
                </>
              )
            }
            details={(item) => <Engine {...{ item, jump, copy, narrow }} />}
            footer={footer}
          />
        ) : (
          <section className="dk-card">{footer}</section>
        )
      }
    </DiagnosticDesk>
  );
}
