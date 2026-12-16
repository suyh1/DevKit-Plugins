export function LighthouseFields({options,option}) {
 return <div style={{display:'grid',gap:8,width:'100%',minWidth:0}}>
 {Object.entries({lcp:'LCP（毫秒）',cls:'CLS（无量纲）',tbt:'TBT（毫秒）',size:'传输体积（字节）'}).map(([id,name])=>
 <details key={id}><summary>{name} · {options[id]||options[id+'Delta']?'已设置':'未设预算'}</summary>
 {['','Delta'].map(suffix=><label key={suffix}>{suffix?'允许增加':'绝对预算'}
 <input type="number" step="any" min="0" value={options[id+suffix]??''} onChange={e=>option(id+suffix,e.target.value)}/></label>)}</details>)}
 </div>;
}
