import { expect, it } from 'vitest';
import { inspectCoverage } from './coverage';
const api = (id:string,path:string) => ({id,method:'GET',path:'/api'+path,responses:['200','200','400','default','2XX'].map(status=>({status}))});
const route = (path:string,published=true) => ({id:path,method:'GET',path,published,statuses:[200,201]});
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
