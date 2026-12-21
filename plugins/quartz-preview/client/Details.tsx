export function Details({result}) {
  return <>
    <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
      {result.fields.map(([field, value]) => <span key={field} style={{padding:6,background:'var(--soft)',borderRadius:5}}>
        {field} <code>{value}</code>
      </span>)}
    </div>
    <section aria-label="触发日期与匹配规则" style={{maxHeight:'50dvh',overflow:'auto',scrollPaddingBlock:8,border:'1px solid var(--line)',borderRadius:10,fontVariantNumeric:'tabular-nums'}}>
      {result.rows.map(([date,offset,stamp,reason])=><details key={stamp} style={{padding:8,borderBottom:'1px solid var(--line)'}}>
        <summary style={{cursor:'pointer',color:'var(--accent)'}}>{date} · UTC{offset}</summary>
        <p>{reason}</p>
        <small>时间戳（毫秒） <code>{stamp}</code></small>
      </details>)}
    </section>
  </>;
}
