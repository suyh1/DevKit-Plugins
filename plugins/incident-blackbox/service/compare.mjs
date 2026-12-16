// Inputs must already be filtered against the current caller's grants.
const groups = { services: '应用服务', monitors:'监控', containers:'容器' };
function sample(snap,key,item) {
  if (!item) return null;
  const observedAt=key==='monitors'?item.observedAt||null:snap.capturedAt;
  const ms=Date.parse(snap.capturedAt)-Date.parse(observedAt);
  return {name:item.name,status:key==='containers'?item.state||'unknown':item.status||'unknown',
    pid:item.pid||null,latencyMs:item.latencyMs??null,observedAt,
    ageSeconds:Number.isFinite(ms)&&ms>=0?Math.floor(ms/1000):null};
}
export function compareVisible(before, after, allowed) {
  const rows=[], summary=[];
  for(const [key,title] of Object.entries(groups)){
    if(!allowed.has(key)) continue;
    const index=snap=>new Map(snap.sections[key].filter(s=>s.id).map(s=>[snap.host.hostname+'\0'+s.id,sample(snap,key,s)]));
    const a=index(before),b=index(after);
    const complete=before.sourceStatus?.[key]==='ok'&&after.sourceStatus?.[key]==='ok';
    let changed=0,unknown=0;
    for (const id of new Set([...a.keys(),...b.keys()])) {
      const l=a.get(id),r=b.get(id);
      const changes=[];
      if(l&&r){
        if(l.name!==r.name)changes.push('名称');
        if(l.status!==r.status)changes.push('状态');
        if(l.pid!==r.pid)changes.push('PID');
        if(l.latencyMs!==r.latencyMs)changes.push('耗时');
      }else if(complete)changes.push(l?'只在基准中出现':'只在对照中出现');
      const coverage=l&&r?'两次可见':complete?'单侧可见':'未知';
      if(changes.length)changed++;
      if(coverage==='未知')unknown++;
      rows.push({source:title,before:l??null,after:r??null,coverage,
        reason:changes.join('、')||(l&&r?'无变化':'样本不足')});
    }
    summary.push({source:title,changed,unknown,complete,before:before.sourceStatus?.[key]||'unknown',after:after.sourceStatus?.[key]||'unknown'});
  }
  return {from:before.capturedAt,to:after.capturedAt,summary,rows};
}
