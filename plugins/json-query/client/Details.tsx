export function Details({ option }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {[
        ['按价格筛选', '[?price > `20`]'],
        ['只取编号', '[].id'],
        ['按价格排序', 'sort_by(@, &price)'],
      ].map(([name, v]) => (
        <button key={name} className="secondary-button" onClick={() => option('expression', v)}>
          {name} · {v}
        </button>
      ))}
    </div>
  );
}
