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
        <div style={{ overflow: 'auto', maxHeight: 380 }} tabIndex={0} aria-label="结果预览">
          <table style={{ borderCollapse: 'collapse', width: '100%', textAlign: 'left' }}>
            <thead>
              <tr>
                {report.headers.map((label, i) => (
                  <th
                    key={i}
                    style={{
                      position: 'sticky',
                      top: 0,
                      padding: 8,
                      background: 'var(--panel,Canvas)',
                      whiteSpace: 'nowrap',
                    }}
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
                      style={{ padding: 8, verticalAlign: 'top', borderBottom: '1px solid var(--border)' }}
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
