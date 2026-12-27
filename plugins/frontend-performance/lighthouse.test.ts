import {expect,it} from 'vitest';
import {lighthouse} from './lighthouse';
function sample(ms:number,version='12.3.0',page='a',unit='millisecond'){
 return JSON.stringify({lighthouseVersion:version,finalDisplayedUrl:'https://example.com/'+page+'?key=secret',
 configSettings:{formFactor:'mobile',throttlingMethod:'simulate',throttling:{rttMs:150}},
 audits:{'largest-contentful-paint':{numericValue:ms,numericUnit:unit},'cumulative-layout-shift':{scoreDisplayMode:'notApplicable'}}});
}
it('预算与增量分开，零基准不除零，URL 移除敏感查询',()=>{
 const out=lighthouse(sample(0),{target:sample(2000),lcp:'1900',lcpDelta:'120'});
 expect(out).toContain('2000,2000,,1900,120,超预算 · 退化超限');
 expect(out).toContain('不适用');
 expect(out).toContain('缺失');
 expect(out).not.toContain('secret');
});
it('设备和节流信息不同不比较，屏幕字段乱序仍可比较，异常负值视为未测',()=>{
 const a=JSON.parse(sample(2000)),b=JSON.parse(sample(3000));
 a.configSettings.screenEmulation={width:390,height:800};
 b.configSettings.screenEmulation={height:800,width:390};
 const run=()=>lighthouse(JSON.stringify(a),{target:JSON.stringify(b),lcpDelta:'100'});
 expect(run()).toContain('2000,3000,1000,50%');
 b.configSettings.formFactor='desktop';
 expect(run()).toContain('设备');
 expect(run()).not.toContain('退化超限');
 b.configSettings.formFactor='mobile';
 a.configSettings.throttling={};b.configSettings.throttling={};
 expect(run()).toContain('节流参数');
 expect(lighthouse(sample(-1),{target:sample(0)})).toContain('LCP,ms,缺失');
});
it('不兼容条件、主版本及单位阻止退化判断',()=>{
 const x=lighthouse(sample(20),{target:sample(400,'11.0.0','b'),lcpDelta:'4'});
 expect(x).toContain('主版本、最终 URL');
 expect(x).not.toContain('退化超限');
 expect(lighthouse(sample(10),{target:sample(30,'12.3.0','a','byte')})).toContain('单位不符');
});
it('explains differences in hidden URL parts without disclosing values',()=>{
 const report=lighthouse(sample(100),{target:sample(101).replace('secret','secret2')});
 expect(report).toContain('隐藏网址字段不同');
 expect(report).not.toContain('secret');
});

it('does not pass URL credentials or query values to the client',async()=>{
 const {compareLighthouse}=await import('./lighthouse');
 const report=compareLighthouse(sample(2300),{target:sample(3250),lcp:'2500'});
 expect(report.data).toEqual(lighthouse(sample(2300),{target:sample(3250),lcp:'2500'}));
 expect(report.details.baseline).toEqual({url:'https://example.com/a',version:'12.3.0',device:'移动设备'});
 expect(report.details.issues).toEqual([]);
 expect(JSON.stringify(report)).not.toContain('secret');
});
