import type { FileControls } from '../../../tool-ui/tool-types';
export function Fields({options:o,option,choices:sheetNames}: FileControls) {
  if(!sheetNames.length)return null;
  const current=o.sheet||sheetNames[0];
  return <div className="excel-sheet-controls">
    <label>工作表<select value={current} onChange={e=>option('sheet',e.target.value)}>
      {sheetNames.map(name=><option key={name}>{name}</option>)}</select></label>
    {sheetNames.length>1&&<div className="excel-sheet-tabs" role="group" aria-label="工作表标签">
      {sheetNames.map(name=><button type="button" title={name} className={name===current?'run-button':'secondary-button'} key={name}
       aria-pressed={name===current} disabled={name===current} onClick={()=>option('sheet',name)}>{name}</button>)}
    </div>}
    <small>已选「{current}」。切换后再次检查工作簿。先核对合并范围和公式缓存，再浏览行数据。</small>
  </div>
}
import {useId} from 'devkit:react';
export function CompareFields({options,option,select,choices}: FileControls) {
  const id=useId();
  return <>
    <label className="excel-compare-sheet">指定工作表（留空比较全部）<input list={id} value={options.sheet??''} onChange={e=>option('sheet',e.target.value)}/></label>
    <datalist id={id}>{choices.map(name=><option key={name} value={name}/>)}</datalist>
    {select('kind','显示并导出',['全部变化','工作表','常量','公式','缓存','缓存未知','合并区域'],'全部变化')}
    <small>点工作表与坐标展开原值、公式和缓存。超长明细单独查看，导出 CSV 保留八列完整记录。</small>
  </>;
}
