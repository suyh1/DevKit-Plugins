import { DiagnosticDesk, Problems } from '../../../tool-ui/Diagnostics';

function problem([doc, stage, line, column, message], id) {
  const [, field, owner] = /Cannot query field "([^"]+)" on type "([^"]+)"/.exec(message) ?? [];
  return {
    doc,
    stage,
    line,
    column,
    message,
    id,
    second: doc === 'SDL',
    field,
    owner,
    length: field?.length,
    search: [doc, stage, field, owner, message].join(' '),
  };
}
function Definition({ item, definitions, jump, copy }) {
  const def = item.owner ? definitions?.[item.owner] : null;
  return (
    <>
      {def && (
        <>
          <div className="dk-bar">
            <h3>{item.owner} 可用字段</h3>
            {def.line > 0 && (
              <button type="button" className="dk-button dk-end" onClick={() => jump(true, def.line)}>
                定位类型定义
              </button>
            )}
          </div>
          <div className="gql-fields">
            {def.fields.map(({ line, signature }) =>
              line ? (
                <button
                  type="button"
                  key={signature}
                  title={'定位 SDL 第 ' + line + ' 行'}
                  className="dk-button"
                  onClick={() => jump(true, line)}
                >
                  <code>{signature}</code>
                </button>
              ) : (
                <code key={signature}>{signature}</code>
              ),
            )}
          </div>
        </>
      )}
      <details>
        <summary>
          引擎原文 · {item.doc} · {item.stage}
        </summary>
        <pre className="dk-engine">{item.message}</pre>
        <button type="button" className="dk-button" onClick={() => copy(item.message)}>
          复制引擎原文
        </button>
      </details>
    </>
  );
}

export function Preview(w) {
  const { busy, result, o, option, copy, exportsFor } = w;
  const items = result?.rows.map(problem) ?? [];
  const commands = (
    <>
      <label className="dk-check">
        操作名
        <input
          className="dk-mono"
          value={o.operation}
          disabled={busy}
          placeholder="留空检查全部"
          onChange={(e) => option('operation', e.target.value)}
        />
      </label>
      <button
        type="button"
        className="dk-button"
        aria-pressed={!o.operation?.trim()}
        disabled={busy}
        onClick={() => {
          if (o.operation) option('operation', '');
        }}
      >
        全部操作
      </button>
      <small>{o.target?.trim() ? '语法与类型检查' : '仅检查语法'}</small>
    </>
  );
  const documents = [
    {
      name: '操作',
      title: 'GraphQL 操作',
      accept: '.graphql,.gql,.txt',
      btn: '导入操作文档',
      placeholder: '粘贴 GraphQL 查询或拖入操作文档',
    },
    {
      name: 'SDL',
      title: '类型定义 SDL',
      accept: '.graphql,.gql,.graphqls,.txt',
      btn: o.target ? '更换 SDL' : '导入 SDL',
      placeholder: '可选。提供本地 SDL 后同时检查类型',
      removable: true,
    },
  ];
  const footer = (
    <div className="dk-bar dk-foot">
      <span>{o.target?.trim() ? '已提供 SDL · 语法与类型检查' : '未提供 SDL · 仅检查语法'}</span>
      <span className="dk-end" />
      {exportsFor()}
    </div>
  );
  return (
    <DiagnosticDesk focusDocument workbench={w} className="gql" {...{ documents, commands, items }}>
      {({ jump }) =>
        items.length ? (
          <Problems
            title={items[0].doc === 'SDL' ? '类型定义诊断' : '操作诊断'}
            items={items}
            jump={jump}
            filterable
            summary={(item) =>
              item.field ? (
                <>
                  <strong>{item.field}</strong>
                  <span>未在 {item.owner} 中定义</span>
                  <small>{item.doc}</small>
                </>
              ) : (
                <>
                  <strong>
                    {item.doc} · {item.stage}
                  </strong>
                  <span>{item.message}</span>
                </>
              )
            }
            details={(item) => <Definition item={item} definitions={result.definitions} {...{ jump, copy }} />}
            footer={footer}
          />
        ) : (
          <section className="dk-card">
            {footer}
          </section>
        )
      }
    </DiagnosticDesk>
  );
}
