import {useState} from 'devkit:react';
export function Preview(Review) {
  return function Workbench(props) {
    const [previous,remember]=useState(null);
    return (
      <div style={{ display: 'grid', gridTemplateRows: 'auto minmax(0,1fr)', gridTemplateColumns: 'minmax(0,1fr)', minHeight: 0, minWidth: 0 }}>
        <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',padding:10,background:'var(--soft)',borderRadius:10,maxHeight:'25dvh',overflow:'auto'}}>
        <label style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',minWidth:0}}>
          选取同一目录的文件（仅提取名称）
          <input
            type="file"
            style={{maxWidth:'100%',minWidth:0}}
            multiple
            disabled={props.task.status === 'running'}
            onChange={(e) => {
              const names = Array.from(e.target.files, (f) => f.name);
              e.target.value = '';
              if (!names.length) return;
              if (names.length > 2000 || names.some((x) => /[\r\n]/.test(x)))
                return props.onNotice('文件过多或名称含换行，请重新选择。', 'error');
              remember({id:props.task.id,input:props.task.input||'',replacement:names.join('\n')});
              props.onEdit({ input: names.join('\n'), fileName: '', output: '', status: 'idle' });
            }}
          />
        </label>
        {previous?.id===props.task.id&&previous?.replacement===props.task.input&&previous?.input&&
          <button type="button" className="text-button" disabled={props.task.status==='running'} onClick={()=>{
            props.onEdit({input:previous.input,fileName:'',output:'',status:'idle'});
            remember(null);
          }}>恢复选取前的清单</button>}
        </div>
        <Review {...props} />
      </div>
    );
  };
}
