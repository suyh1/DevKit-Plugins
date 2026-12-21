import { tableHeader } from '../../../tool-ui/TaskSurface';
import { useMemo, useState } from 'devkit:react';
import { parseCsv } from 'devkit:practical';

function samples(text:string, format:string) {
  if (format==='csv') {
    const [headers,...rows]=parseCsv(text,',',true,Number.MAX_SAFE_INTEGER);
    return rows.map(row=>Object.fromEntries(headers.map((name,i)=>[name,row[i]??''])));
  }
  const data=JSON.parse(text);
  return Array.isArray(data)?data:[data];
}

export default function Preview({text,options,onCopy}) {
  const records=useMemo(()=>{try{return samples(text,options.format)}catch{return []}},[text,options.format]);
  const [index,select]=useState(0);
  const [json,show]=useState(false);
  const [query,filter]=useState(''),[page,move]=useState(0);
  const [limit,more]=useState(40);
  const indexed=useMemo(()=>records.map((row,i)=>({i,key:JSON.stringify(row).toLowerCase()})),[records]);
  const needle=query.toLowerCase();
  const visible=useMemo(()=>indexed.filter(x=>!needle||x.key.includes(needle)).map(x=>x.i),[needle,indexed]);
  const start=Math.min(page,Math.max(0,Math.floor((visible.length-1)/25)*25));
  const pageRows=visible.slice(start,start+25);
  const cursor=Math.min(index,records.length-1);
  if (!records.length) return <p>未找到预览记录，可切换到源码查看完整输出。</p>;
  const current=records[cursor];
  const columns=Object.keys(current&&typeof current==='object'?current:{}).slice(0,12);
  const fields=Object.entries(current!==null&&typeof current==='object'?current:{值:current});
  const serialized=JSON.stringify(current,null,2);
  return <section style={{display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:10,padding:10}}>
    <div style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:8}}>
      <label style={{display:'grid',gap:4,minWidth:0,fontVariantNumeric:'tabular-nums'}}>示例 · {cursor+1} / {records.length}
        <input type="range" min={0} max={records.length-1} value={cursor} onChange={e=>{select(Number(e.target.value));more(40)}}/>
      </label>
      <button className="secondary-button" type="button" aria-pressed={json} onClick={()=>show(!json)}>{json?'查看字段':'查看 JSON'}</button>
      <button className="text-button" type="button" onClick={()=>onCopy(serialized)}>复制此条 JSON</button>
    </div>
    {!!columns.length&&<details>
      <summary style={{fontWeight:600,cursor:'pointer'}}>表格预览 · {records.length} 条</summary>
      <input type="search" value={query} aria-label="筛选预览记录" placeholder="搜索记录" onChange={e=>{filter(e.target.value);move(0)}}/>
      <span role="status"> {visible.length} 条匹配 · 最多预览当前记录前 12 列</span>
      <div style={{overflow:'auto',maxHeight:'36dvh',scrollPaddingBlockStart:42,border:'1px solid var(--line)',borderRadius:10}} key={start}>
        <table style={{borderSpacing:0,textAlign:'left',width:'100%'}}><thead><tr><th style={tableHeader} scope="col">记录</th>{columns.map(k=><th key={k} style={tableHeader} scope="col">{k}</th>)}</tr></thead>
          <tbody>{pageRows.map(i=><tr key={i} style={{background:i===cursor?'var(--tint)':undefined}}>
            <td><button className="text-button" aria-pressed={i===cursor} onClick={()=>{select(i);show(false)}}>第 {i+1} 条</button></td>
            {columns.map(k=><td key={k}>{String(JSON.stringify(records[i]?.[k])??'').slice(0,240)}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      {visible.length>25&&<><button className="text-button" disabled={!start} onClick={()=>move(start-25)}>上一页</button>
        {start+1}–{start+pageRows.length}
        <button className="text-button" disabled={start+25>=visible.length} onClick={()=>move(start+25)}>下一页</button></>}
    </details>}
    {json?<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{serialized}</pre>:<>
      {fields.slice(0,limit).map(([name,value])=>{
        const complex=typeof value==='object'&&value!==null;
        return <details key={name} style={{overflowWrap:'anywhere',borderBottom:'1px solid var(--line)',paddingBlock:6}}>
          <summary>{name} · {complex?(Array.isArray(value)?'数组':'对象'):String(value).slice(0,80)}</summary>
          <pre style={{overflow:'auto',maxHeight:'32dvh'}}>{JSON.stringify(value,null,2)}</pre>
        </details>;
      })}
      {limit<fields.length&&<button type="button" className="text-button" onClick={()=>more(limit+40)}>再显示 40 个字段</button>}
    </>}
    <small>此处仅预览一条。结果区的复制和导出使用完整的 {options.format.toUpperCase()} 内容。</small>
  </section>;
}
