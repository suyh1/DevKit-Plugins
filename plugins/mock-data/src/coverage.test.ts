import { expect, it } from 'vitest';
import { inspectCoverage } from './coverage';
const api = (id:string,path:string) => ({id,method:'GET',path:'/api'+path,responses:['200','200','400','default','2XX'].map(status=>({status}))});
const route = (path:string,published=true) => ({id:path,method:'GET',path,published,statuses:[200,201]});
it('同一路径的 GET 和 POST 独立计算，200 已覆盖仍需补齐 404',()=>{
 const get={...api('get','/items'),responses:[{status:'200'},{status:'404'}]};
 const post={...get,id:'post',method:'POST',responses:[{status:'200'}]};
 const x=inspectCoverage([get,post],[{...route('/items'),statuses:[200]}],'/api');
 expect(x).toMatchObject({total:2,covered:1,matched:1,expected:3});
 const invalid=inspectCoverage([{...get,path:'/items?token=sensitive'}],[{...route('/items'),path:'/items#sensitive'}]);
 expect(invalid.total).toBe(0);
 expect(JSON.stringify(invalid)).not.toContain('sensitive');
 expect(x.findings.filter(f=>f.endpoint==='get')).toEqual([{endpoint:'get',name:'GET /api/items',kind:'缺响应',detail:'404'}]);
 expect(x.findings.filter(f=>f.endpoint==='post').map(f=>f.kind)).toEqual(['缺操作','缺响应']);
});
it('区分明确响应、歧义、草稿、大小写和尾斜线，路径前缀由用户指定',()=>{
 const x=inspectCoverage([api('a','/draft'),api('b','/user/{id}'),api('c','/user/:key'),api('d','/book/{id}')],
 [route('/draft',false),route('/user/:x'),route('/book/:x'),route('/book/:x/'),route('/Book/:x')],'/api');
 expect(x).toMatchObject({covered:1,total:2,matched:1,expected:4});
 expect(x.findings.filter(i=>i.kind==='歧义')).toHaveLength(2);
 expect(x.findings.filter(i=>i.kind==='多余场景')).toHaveLength(2);
 expect(x.findings.map(i=>i.kind)).toContain('草稿');
 expect(x.findings.map(i=>i.kind)).toContain('多余响应');
 expect(inspectCoverage([],[])).toMatchObject({total:0,expected:0});
});
