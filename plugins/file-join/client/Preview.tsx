export function Preview({ report, slot, o, run }) {
  return (
    <>
      {!report.blob && (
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
      <pre style={{ maxHeight: 400, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
        {report.rows}
      </pre>
    </>
  );
}
