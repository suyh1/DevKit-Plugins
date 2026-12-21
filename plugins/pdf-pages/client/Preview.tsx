import { useState, useRef, useEffect } from 'devkit:react';

function Thumbnail({ source, pageNumber }) {
  const canvas = useRef(null);
  const [warning, warn] = useState('');
  useEffect(() => {
    if (!source) return;
    let live = true, rendering;
    async function draw() {
      const page = await source.getPage(pageNumber);
      if (!live) return;
      const size = page.getViewport({scale:1});
      const view = page.getViewport({scale:260/Math.max(size.width,size.height)});
      const c = canvas.current;
      c.width = Math.ceil(view.width);
      c.height = Math.ceil(view.height);
      rendering = page.render({canvas:c, viewport:view});
      await rendering.promise;
      page.cleanup();
    }
    warn('');
    void draw().catch(() => { if (live) warn('缩略图生成失败，请核对源文件。'); });
    return () => { live=false; rendering?.cancel(); };
  }, [source, pageNumber]);
  return warning ? <span role="alert">{warning}</span> :
    <canvas aria-label={`目标第 ${pageNumber} 页缩略图`} style={{maxWidth:'100%',maxHeight:170,width:'auto',height:'auto'}} ref={canvas}/>;
}

const controls = {display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'};
const pageSize=6;

export function Preview({report, change, slot, o}) {
  const rows = JSON.parse(report.rows);
  const undo = slot.undo?.expected === o.pages ? slot.undo : undefined;
  const start = Math.min(undo?.selected ?? 0, rows.length - 1);
  const [selected,pick] = useState(start);
  const [page,go] = useState(Math.floor(start / pageSize));
  const [group,choose] = useState('');
  const [source,setSource] = useState(null);
  const [warning,warn] = useState('');
  useEffect(() => {
    let live=true, loading, worker, renderer;
    async function open() {
      const pdf = await import(report.assetUrl('preview.mjs'));
      const data = await report.blob.arrayBuffer();
      if(!live) return;
      worker = new Worker(report.assetUrl('pdf.worker.mjs'),{type:'module'});
      renderer = new pdf.PDFWorker({port:worker});
      loading = pdf.getDocument({
        worker:renderer,data,isEvalSupported:false,useWasm:false,disableFontFace:true,
        disableAutoFetch:true,disableStream:true,isOffscreenCanvasSupported:false,
        maxImageSize:4000000,stopAtErrors:true,
      });
      const result = await loading.promise;
      if(live) setSource(result);
    }
    setSource(null);
    warn('');
    void open().catch(() => { if(live) warn('无法生成缩略图，请检查 PDF 及本地预览资源。'); });
    return () => {
      live=false;
      void loading?.destroy().catch(()=>{});
      renderer?.destroy();
      worker?.terminate();
    };
  }, [report]);

  function apply(items, next=selected) {
    const pages=items.map(x=>x.file+':'+x.page+(x.angle?'@'+x.angle:'')).join(',');
    slot.undo={previous:o.pages,expected:pages,selected:next};
    slot.release=()=>{slot.undo=undefined;};
    change({pages});
  }
  function move(delta){
    const target=selected+delta;
    [rows[target],rows[selected]]=[rows[selected],rows[target]];
    apply(rows,target);
  }
  const all=rows.map((entry,index)=>({...entry,index}));
  const visible=group?all.filter(row=>row.file===group):all;
  const pages=Math.ceil(visible.length/pageSize);
  const current=rows[selected];
  function navigate(to) {
    go(to);
    pick(visible[to*pageSize].index);
  }

  return <>
    <div style={controls}>
      {['','A','B'].map(file=>{
        const items=file?all.filter(row=>row.file===file):all;
        if(!items.length)return null;
        return <button key={file} type="button" className="secondary-button" aria-pressed={group===file} onClick={()=>{
          choose(file);go(0);pick(items[0].index);
        }}>{file?'来源 '+file:'目标顺序'} · {items.length} 页</button>;
      })}
      {pages>1 && <>
        <button className="secondary-button" disabled={page===0} onClick={()=>navigate(page-1)}>上一组</button>
        <small>{page+1} / {pages}</small>
        <button className="secondary-button" disabled={page+1===pages} onClick={()=>navigate(page+1)}>下一组</button>
      </>}
    </div>
    <div style={controls}>
      <strong>目标第 {selected+1} 页 · {current.file} 第 {current.page} 页</strong>
      <button className="secondary-button" disabled={selected===0} onClick={()=>move(-1)}>前移一页</button>
      <button className="secondary-button" disabled={selected===rows.length-1} onClick={()=>move(1)}>后移一页</button>
      <button className="secondary-button" onClick={()=>apply(rows.map((x,i)=>i===selected?{...x,angle:(x.angle+90)%360}:x))}>顺时针旋转 90°</button>
      {undo && <button className="secondary-button" onClick={()=>{slot.undo=undefined;change({pages:undo.previous});}}>撤销上次调整</button>}
    </div>
    <small>调整后请重新生成预览。移动按目标顺序执行，包含其他来源的页面。</small>
    {warning && <p role="alert">{warning}</p>}
    <div key={group+'-'+page} style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,154px),1fr))',
      gridAutoRows:'max-content',gap:8,minWidth:0,minHeight:'min(45vh,220px)',maxHeight:'52vh',overflow:'auto'}}>
      {visible.slice(page*pageSize,page*pageSize+pageSize).map(item=>
        <button key={item.index} type="button" aria-pressed={selected===item.index}
          style={{display:'grid',gridTemplateColumns:'minmax(0,1fr)',justifyItems:'center',gap:6,padding:8,minHeight:210,minWidth:0,whiteSpace:'normal',
            background:selected===item.index?'var(--tint)':'var(--soft)',color:'var(--text)',border:'1px solid var(--line)',borderRadius:10,cursor:'pointer',
            boxShadow:selected===item.index?'inset 0 0 0 2px var(--accent)':undefined,outlineOffset:-4}} onClick={()=>pick(item.index)}>
          <span style={{fontWeight:selected===item.index?650:500,fontVariantNumeric:'tabular-nums'}}>第 {item.index+1} 页 · {item.file} 第 {item.page} 页 · +{item.angle}°</span>
          {source && <Thumbnail source={source} pageNumber={item.index+1}/>}
        </button>)}
    </div>
  </>;
}
