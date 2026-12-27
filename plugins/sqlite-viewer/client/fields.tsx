import type { FileControls } from '../../../tool-ui/tool-types';
export function Fields({options:o,option,text,choices:sheetNames}: FileControls) {
  const offset = Math.max(0, parseInt(o.offset,10) || 0);
  const size = Math.min(5000, Math.max(1,parseInt(o.limit,10) || 500));
  const jump = (n: number) => option('offset',String(Math.max(0,n)));
  return <div className="sqlite-browse">
    {sheetNames.length > 0 && <label>查看数据表
      <select value={o.sheet || sheetNames[0]} onChange={event=>{option('sheet',event.target.value);jump(0)}}>
        {sheetNames.map(name=><option key={name}>{name}</option>)}
      </select>
    </label>}
    <label>行内容筛选（可选）
      <input type="search" value={o.query??''} placeholder="关键词" onChange={e=>{option('query',e.target.value);jump(0)}}/>
    </label>
    {text('offset','起始行偏移','0')}
    {text('limit','每批行数（最多 5000）','500')}
    <div>
      <button className="secondary-button" type="button" disabled={!offset} onClick={()=>jump(offset-size)}>上一批</button>
      <span>从第 {offset+1} 行开始</span>
      <button className="secondary-button" type="button" disabled={offset+size>=50000} onClick={()=>jump(offset+size)}>下一批</button>
    </div>
    <small>换表或更新关键词后从首行开始。调整范围后再次读取，最多扫描前 5 万行。CSV 仅保存当前批，NULL 为空，BLOB 仅保留前 24 字节预览。</small>
  </div>;
}
