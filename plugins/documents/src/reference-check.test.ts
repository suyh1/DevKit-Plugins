import { it,expect } from 'vitest';
import { articleLayout } from './knowledge-markdown';
import { checkReferences } from './reference-check';
const page=(id:string,body:string,revision=1)=>({id,title:id,body,revision,project:'',tags:[],folder:'父/子',updated:'',actor:''});
it('按稳定页面与同名标题定位，忽略代码和外链，缺页不暴露目标信息',async()=>{
 const target=page('b','# 标题\n# 标题');
 const anchor=articleLayout(target.body).headings[1].key;
 const source=page('a',['# 说明','[目标](#knowledge/b~'+anchor+')','[隐藏](#knowledge/private)','`[不要跟踪](#knowledge/c)`','[外部](https://example.com)','~~~','[忽略](#knowledge/private)','~~~'].join('\n'));
 const signal=new AbortController().signal;
 const first=await checkReferences([source,target],'knowledge',new Map(),signal);
 expect(first.issues).toEqual([{kind:'不可核实',line:2,source:'a'},{kind:'无入链',line:0,source:'a'}]);
 const second=await checkReferences([source,page('b','# 标题',2)],'knowledge',first.index,signal);
 expect(second.index.get('a')?.links).toBe(first.index.get('a')?.links);
 expect(second.index.get('a')?.checked).not.toBe(first.index.get('a')?.checked);
 const renamed={...target,title:'新名称',folder:'根/子/孙',revision:3};
 const repaired=await checkReferences([source,renamed],'knowledge',second.index,signal);
 expect(repaired.issues.some(x=>x.kind==='标题已失效')).toBe(false);
 const unrelated=await checkReferences([source,renamed,page('x','# 无关')],'knowledge',repaired.index,signal);
 expect(unrelated.index.get('a')).toBe(repaired.index.get('a'));
 expect(second.issues[0]).toMatchObject({kind:'标题已失效',line:1,target:'b'});
 const third=await checkReferences([source],'knowledge',second.index,signal);
 expect(third.index.has('b')).toBe(false);
 await expect(checkReferences([target],'knowledge',third.index,AbortSignal.abort())).rejects.toThrow();
});
it('长目录末页仍可跳回源文',async()=>{
 const pages=Array.from({length:1000},(_,i)=>page(String(i),'# 标题\n\n[文档](#knowledge/'+(i+1)+')'));
 const {issues}=await checkReferences(pages,'knowledge',new Map(),new AbortController().signal);
 expect(issues[0]).toMatchObject({kind:'不可核实',source:'999',line:2});
});
