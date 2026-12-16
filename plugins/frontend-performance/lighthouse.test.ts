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
it('不兼容条件、主版本及单位阻止退化判断',()=>{
 const x=lighthouse(sample(20),{target:sample(400,'11.0.0','b'),lcpDelta:'4'});
 expect(x).toContain('主版本、最终 URL');
 expect(x).not.toContain('退化超限');
 expect(lighthouse(sample(10),{target:sample(30,'12.3.0','a','byte')})).toContain('单位不符');
});
