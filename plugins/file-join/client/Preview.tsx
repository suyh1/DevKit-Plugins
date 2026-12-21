import { tableHeader } from '../../../tool-ui/TaskSurface';
export function Preview({ report, slot, o, run }) {
  return (
    <>
      {!report.blob && !report.blocked && (
        <button
          className="secondary-button"
          onClick={() => {
            slot.confirm = JSON.stringify(o);
            run();
          }}
        >
          已核对联接规模，执行查询
        </button>
      )}
      {report.preview ? (
        <div style={{ overflow: 'auto', maxHeight: 'min(52dvh,380px)', border: '1px solid var(--line)', borderRadius: 10 }} tabIndex={0} aria-label="结果预览">
          <table style={{ borderSpacing: 0, width: '100%', textAlign: 'left' }}>
            <thead>
              <tr>
                {report.headers.map((label, i) => (
                  <th
                    key={i}
                    scope="col"
                    style={{ ...tableHeader, whiteSpace: 'nowrap' }}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.preview.map((row, i) => (
                <tr key={i}>
                  {row.map((v, j) => (
                    <td
                      key={j}
                      style={{ padding: 8, verticalAlign: 'top', borderBottom: '1px solid var(--line)' }}
                    >
                      <div
                        style={{
                          whiteSpace: 'pre-wrap',
                          maxHeight: 110,
                          overflow: 'auto',
                          minWidth: 85,
                          maxWidth: 340,
                        }}
                      >
                        {v}
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <pre style={{ maxHeight: 400, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {report.rows}
        </pre>
      )}
    </>
  );
}
