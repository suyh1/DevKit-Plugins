import type {KnowledgePage,DocumentSection} from './knowledge-api';
import {articleReferences} from './knowledge-markdown';

type IndexRow=ReturnType<typeof articleReferences>&{revision:number;checked?:{section:DocumentSection;issues:Issue[];targets:Set<string>}};
export type Issue={source:string;line:number;kind:'不可核实'|'标题已失效'|'无入链'|'解析失败';target?:string;anchor?:string};
export type SessionIndex=Map<string,IndexRow>;
export async function checkReferences(pages:KnowledgePage[],section:DocumentSection, cache:SessionIndex,signal:AbortSignal){
  const next: SessionIndex=new Map(), incoming=new Set<string>();
  const issues:Issue[]=[];
  let deadline=performance.now()+12;
  for (const page of pages) {
    if(performance.now()>deadline){
      await new Promise<void>(resolve=>setTimeout(resolve,0));
      deadline=performance.now()+12;
    }
    signal.throwIfAborted();
    const saved=cache.get(page.id);
    try {
      next.set(page.id,saved?.revision===page.revision?saved:{revision:page.revision,...articleReferences(page.body)});
    }catch{issues.push({source:page.id,line:0,kind:'解析失败'});}
  }
  for(const [source,page] of next){
    if(performance.now()>deadline){
      await new Promise<void>(resolve=>setTimeout(resolve,0));
      deadline=performance.now()+12;
    }
    signal.throwIfAborted();
    const previous=page.checked;
    const stale=!previous||previous.section!==section||
      [...previous.targets].some(id=>next.get(id)?.revision!==cache.get(id)?.revision);
    const checked=stale?{section,targets:new Set<string>(),issues:[] as Issue[]}:previous;
    if(stale){
      for(const ref of page.links){
        if(ref.page===section)checked.targets.add(ref.id);
        const target=ref.page===section?next.get(ref.id):undefined;
        if(!target){
          checked.issues.push({source,line:ref.line,kind:'不可核实'});continue;
        }
        if(ref.anchor&&!target.anchors.has(ref.anchor))
          checked.issues.push({source,line:ref.line,kind:'标题已失效',target:ref.id,anchor:ref.anchor});
      }
      next.set(source,{...page,checked});
    }
    for(const id of checked.targets)if(id!==source&&next.has(id))incoming.add(id);
    for(const issue of checked.issues)issues.push(issue);
  }
  for (const source of next.keys()) if(!incoming.has(source)) issues.push({source,line:0,kind:'无入链'});
  return {index:next,issues};
}
