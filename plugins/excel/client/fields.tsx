
export function Fields({options:o,option,choices:sheetNames}) {
  if(!sheetNames.length)return null;
  const current=o.sheet||sheetNames[0];
  return <div style={{display:'grid',width:'100%',minWidth:0,gap:6}}>
    <label>工作表<select value={current} onChange={e=>option('sheet',e.target.value)}>
      {sheetNames.map(name=><option key={name}>{name}</option>)}</select></label>
    {sheetNames.length>1&&<div style={{display:'flex',gap:6,overflow:'auto'}} aria-label="工作表标签">
      {sheetNames.map(name=><button type="button" className={name===current?'run-button':'secondary-button'} key={name}
       aria-pressed={name===current} disabled={name===current} onClick={()=>option('sheet',name)}>{name}</button>)}
    </div>}
    <small>更换后请再次检查工作簿以读取所选页。</small>
  </div>
}
import {useId} from 'devkit:react';
export function CompareFields({options,option,select,choices}) {
  const id=useId();
  return <>
    <label>指定工作表（留空比较全部）<input list={id} value={options.sheet??''} onChange={e=>option('sheet',e.target.value)}/></label>
    <datalist id={id}>{choices.map(name=><option key={name} value={name}/>)}</datalist>
    {select('kind','显示并导出',['全部变化','工作表','常量','公式','缓存','缓存未知','合并区域'],'全部变化')}
  </>;
}
