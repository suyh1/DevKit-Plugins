export function withExamples(Review) {
  return function QueryWorkbench(props) {
    const {task, onEdit} = props;
    return <div style={{display:'grid',gridTemplateRows:'auto minmax(0,1fr)',minWidth:0,minHeight:0}}>
      <details style={{padding:'4px 10px'}}>
        <summary>常用表达式 · 保留当前 JSON</summary>
        <div style={{display:'flex',flexWrap:'wrap',gap:8,paddingTop:6}}>
          {[
            ['按价格筛选', '[?price > `20`]'],
            ['只取编号', '[].id'],
            ['按价格排序', 'sort_by(@, &price)'],
          ].map(([name, expression]) => (
            <button key={name} disabled={task.status==='running'} className="secondary-button"
              style={{whiteSpace:'normal',overflowWrap:'anywhere',maxWidth:'100%'}}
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
