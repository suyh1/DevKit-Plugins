// Tool clients have no shared runtime stylesheet. Use the host theme on this
// instance only. Keeping the action row out of the scroller also means a
// two-line toolbar never covers a field focused from the results table.
export function TaskSurface({ actions, children, onPaste = undefined }) {
  return (
    <section
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0,1fr)',
        gridTemplateRows: 'auto minmax(0,1fr)',
        minWidth: 0,
        minHeight: 0,
        overflowWrap: 'anywhere',
      }}
      onPaste={onPaste}
    >
      <div
        role="group"
        aria-label="处理操作与状态"
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
          maxHeight: '30dvh',
          overflow: 'auto',
          padding: 10,
          border: '1px solid var(--line)',
          borderRadius: 12,
          background: 'var(--surface)',
        }}
      >
        {actions}
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0,1fr)',
          gridAutoRows: 'max-content',
          alignContent: 'start',
          minWidth: 0,
          minHeight: 0,
          overflow: 'auto',
          scrollPaddingBlock: 12,
          padding: 12,
          gap: 12,
        }}
      >
        {children}
      </div>
    </section>
  );
}

export function TaskStatus({ status, children }) {
  const error = status === 'error';
  return (
    <span
      className={'status-' + status}
      role="status"
      style={{
        minWidth: 0,
        flex: '1 1 16rem',
        lineHeight: 1.5,
        fontSize: '0.875rem',
        paddingInlineStart: 10,
        borderInlineStart:
          '3px solid ' +
          (error
            ? 'var(--error)'
            : status === 'success'
              ? 'var(--success)'
              : status === 'running'
                ? 'var(--accent)'
                : 'var(--line)'),
        color: error ? 'var(--error)' : 'var(--text)',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {children}
    </span>
  );
}

export const sourcePanel = {
  display: 'grid',
  alignContent: 'start',
  gridTemplateColumns: 'minmax(0,1fr)',
  gap: 8,
  padding: 12,
  minWidth: 0,
  border: '1px solid var(--line)',
  borderRadius: 12,
  background: 'var(--surface)',
};

export const tableHeader = {
  position: 'sticky',
  top: 0,
  background: 'var(--soft)',
  color: 'var(--text)',
  padding: '8px 10px',
  borderBottom: '1px solid var(--line)',
  zIndex: 1,
};
