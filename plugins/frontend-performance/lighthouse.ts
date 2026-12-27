import {csv,type Opt} from '../../sdk/tool';
const fields=[
 ['lcp','largest-contentful-paint','LCP','millisecond','ms'],
 ['cls','cumulative-layout-shift','CLS','unitless','无量纲'],
 ['tbt','total-blocking-time','TBT','millisecond','ms'],
 ['size','total-byte-weight','传输体积','byte','字节'],
] as const;
function settings(value:unknown) {
  if(!value||typeof value!=='object'||Array.isArray(value))return '';
  const entries=Object.entries(value).sort(([a],[b])=>a.localeCompare(b));
  return entries.length?JSON.stringify(entries):'';
}
function environment(input:string) {
  const data=JSON.parse(input);
  if(!data?.audits||typeof data.lighthouseVersion!=='string') throw Error('请提供完整 Lighthouse JSON 报告。');
  const config=data.configSettings??{};
  const raw=data.finalDisplayedUrl||data.finalUrl;
  let url;
  try{url=new URL(raw)}catch{throw Error('报告缺少有效的最终 URL。')}
  if(!['http:','https:'].includes(url.protocol)) throw Error('仅支持网页 URL 报告。');
  const throttle=config.throttling;
  return {audits:Object.fromEntries(fields.map(([,id])=>[id,data.audits[id]])), safeUrl:url.origin+url.pathname,
    version:/^\d+\.\d+\.\d+/.exec(data.lighthouseVersion)?.[0]??'未标明',
    checks:{
      '主版本':/^\d+\./.test(data.lighthouseVersion)?data.lighthouseVersion.split('.')[0]:'',
      '最终 URL':url.href,
      '设备':config.formFactor||config.emulatedFormFactor,
      '屏幕模拟':config.screenEmulation===undefined?'默认':settings(config.screenEmulation),
      '节流策略':config.throttlingMethod,
      '节流参数':settings(throttle)||(config.throttlingMethod==='provided'?'provided':'')
    }
  };
}
function limit(options:Opt,k:string){
  if(!options[k]?.trim())return;
  const n=Number(options[k]);
  if(!Number.isFinite(n)||n<0)throw Error('预算和允许变化请填非负数字，可留空。');
  return n;
}
function value(audit:{scoreDisplayMode?:string;numericUnit?:string;numericValue?:number}|undefined,unit:string) {
  if(!audit)return '缺失';
  if(['notApplicable','error'].includes(audit.scoreDisplayMode??''))return '不适用';
  if(audit.numericUnit!==unit)return '单位不符';
  return typeof audit.numericValue==='number'&&Number.isFinite(audit.numericValue)&&audit.numericValue>=0?audit.numericValue:'缺失';
}
const round=(n:number)=>Number(n.toFixed(6));
const protect=(s:string)=>/^[\s]*[=+@-]/.test(s)?"'"+s:s;
export function compareLighthouse(input:string,options:Opt){
  if(!options.target?.trim())throw Error('请补充待查报告。');
  const a=environment(input),b=environment(options.target);
  const issues=Object.entries(a.checks).filter(([k,x])=>!x||x!==b.checks[k as keyof typeof b.checks]).map(([k])=>k);
  if(issues.includes('最终 URL') && a.safeUrl===b.safeUrl)
    issues.push('同路径的隐藏网址字段不同，已隐去查询参数等内容');
  const rows:unknown[][]=[['指标','单位','基准','待查','差值','变化率','绝对预算','允许增加','判定','环境差异或缺失','审计项','基准网址','待查网址']];
  for(const [key,field,name,unit,label] of fields){
    const x=value(a.audits[field],unit),y=value(b.audits[field],unit);
    const max=limit(options,key), tolerance=limit(options,key+'Delta');
    const verdict:string[]=[];
    if(typeof y==='number'&&max!==undefined&&y>max)verdict.push('超预算');
    let delta:number|undefined,ratio='';
    if(issues.length)verdict.push('环境不可直接比较');
    else if(typeof x==='number'&&typeof y==='number'){
      delta=round(y-x);
      if(x!==0)ratio=round(delta*100/x)+'%';
      if(tolerance!==undefined&&delta>tolerance)verdict.push('退化超限');
    }else verdict.push('无法计算变化');
    rows.push([name,label,x,y,delta,ratio,max,tolerance,verdict.join(' · ')||(max===undefined&&tolerance===undefined?'未设预算':'未超限'),
      issues.join('、'),protect(field),a.safeUrl,b.safeUrl]);
  }
  // Expose only the already redacted path and normalized display labels.
  // Never copy URL credentials, fragments, or raw comparison fields into UI metadata.
  const summary=(v:ReturnType<typeof environment>)=>({
    url:v.safeUrl, version:v.version, device:v.checks['设备']==='mobile'?'移动设备':v.checks['设备']==='desktop'?'桌面设备':'设备未标明'
  });
  return {data:csv(rows),details:{baseline:summary(a),candidate:summary(b),issues}};
}
export type LighthouseView=ReturnType<typeof compareLighthouse>['details'];
export function lighthouse(input:string,options:Opt){
  return compareLighthouse(input,options).data;
}
