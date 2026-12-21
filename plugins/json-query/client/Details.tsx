export function withExamples(Review) {
  return function QueryWorkbench(props) {
    const {task, onEdit} = props;
    return <div style={{display:'grid',gridTemplateRows:'auto minmax(0,1fr)',minWidth:0,minHeight:0}}>
      <details style={{padding:'8px 12px',maxHeight:'25dvh',overflow:'auto',background:'var(--soft)',borderRadius:10}}>
        <summary style={{cursor:'pointer',fontWeight:600}}>常用表达式 · 保留当前 JSON</summary>
        <div style={{display:'flex',flexWrap:'wrap',gap:8,paddingTop:6}}>
          {[
            ['按价格筛选', '[?price > `20`]'],
            ['只取编号', '[].id'],
            ['按价格排序', 'sort_by(@, &price)'],
          ].map(([name, expression]) => (
            <button key={name} aria-current={task.options.expression===expression?'true':undefined} disabled={task.status==='running'} className="secondary-button"
              style={{background:task.options.expression===expression?'var(--tint)':undefined,whiteSpace:'normal',overflowWrap:'anywhere',maxWidth:'100%'}}
              onClick={() => onEdit({options:{...task.options,expression},status:'idle',output:'',error:''})}>
              {name} · {expression}
            </button>
          ))}
        </div>
      </details>
      <Review {...props}/>
    </div>;
  };
}
