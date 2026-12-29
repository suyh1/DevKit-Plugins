// All acceptance catalogs share the disposable desktop key. No signing in the frozen phase.
import {randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {pack} from '../sdk/package.mjs';
import {packageUrl} from './descriptors.mjs';
import fixtureItems from './fixture-items.cjs';
import JSZip from 'jszip';
import path from 'node:path';
import assert from 'node:assert/strict';

export async function serviceFixtures(root,seal,online){
  const save=async(dir,manifest,files)=>{
    const folder=path.join(root,dir);
    await mkdir(folder,{recursive:true});
    const archive=await pack(folder,manifest,files);
    const {entry,entryEn,input,inputEn,output,outputEn,...summary}=manifest;
    const item={...summary,...archive,url:packageUrl(undefined,archive.filename)};
    await writeFile(path.join(folder,'plugin-catalog-v3.json'),JSON.stringify(seal([item])));
    if(dir.startsWith('taxonomy/'))
      await writeFile(path.join(folder,'snapshot.json'),JSON.stringify(online([item],manifest.version==='1.0.0'?1:2)));
    return item;
  };
  const id = 'proof-'+randomUUID().replaceAll('-','');
  const fresh = {id,logicalId:id,publisher:'suyh1',format:2,kind:'tool',tools:[id],apiVersion:3,capability:'tool-worker-v1',
    assets:{files:['tool.js'],web:[]},
    name:'文本复写',nameEn:'Repeat text',description:'按次数复写输入',descriptionEn:'Repeat input',icon:'code',
    category:'trial.repeat',categoryName:'复写',categoryEn:'Repeat',taxonomyVersion:'2.0',domains:['text'],
    primaryEntry:'tools/'+id,contributes:{tools:[id]},outcome:'复写文本',platforms:['all'],
    desktop:[{group:'tools',id,commands:['复写'],action:'复写输入',fields:[{key:'times',label:'次数',default:'2',min:1,max:4}]}]};
  await save('proof',{...fresh,version:'1.0.0'},{'tool.js':'export default (text,times)=>text.repeat(times)'});
  async function classify(version,category,name,tag,aliases) {
    const manifest={...fresh,version,category,name,categoryName:name,categoryEn:category,tags:[tag],
      translations:{categoryAliases:{[category]:aliases}},
      permissions:[{id:'repeat',label:'复写',risk:'write'}],actions:[{id:'repeat',permission:'repeat',scope:'own',
        entry:fresh.primaryEntry,write:true,surfaces:['portal'],maxBytes:100}]};
    await save('taxonomy/'+version,manifest,{'tool.js':'export default (text,times)=>text.repeat(times)'});
  }
  await classify('1.0.0','trial.repeat','复写','example',['trial.old']);
  await classify('1.0.1','trial.renamed','文本复制','renamed',['trial.old','trial.repeat','trial.merged']);
  const plugins=fixtureItems(JSON.parse(await readFile(path.join(root,'before','plugin-catalog-v3.json'))));
  for (const item of plugins.filter(p=>['theme','ui'].includes(p.kind))) {
    const zip=await JSZip.loadAsync(await readFile(path.join(root,'before',item.filename)),{checkCRC32:true});
    const manifest=JSON.parse(await zip.file('plugin.json').async('string'));
    const files={};
    for(const [name,entry] of Object.entries(zip.files)) if(!entry.dir&&name!=='plugin.json')files[name]=await entry.async('nodebuffer');
    const next={...manifest,version:'9.0.0',description:'临时升级测试'};
    const theme=item.kind==='theme';
    const file=theme?manifest.contributes.themes[0].light:manifest.contributes.ui[0].layout;
    const updated=JSON.parse(files[file]);
    const bad=theme?{...updated,bg:'url(https://invalid.example)'}:{...updated,component:'unregistered'};
    await save('invalid/'+item.id,next,{...files,[file]:JSON.stringify(bad)});
    if(theme)updated['panel-radius']='17px';
    else if(updated.component==='toolLinks')updated.limit=2;
    await save('visual/'+item.id,next,{...files,[file]:JSON.stringify(updated)});
  }
  await evolution(save,seal,root);
}

async function evolution(save,seal,dir){
  const id='trial-'+randomUUID().replaceAll('-','');
  const original='trial.repeat',secondary='trial.echo',merged='trial.unified';
  const manifest={id,logicalId:id,publisher:'suyh1',format:2,kind:'tool',tools:[id],apiVersion:3,capability:'tool-worker-v1',
    assets:{files:['tool.js'],web:[]},
    name:'复写验证',nameEn:'Repeat',description:'复写输入',descriptionEn:'Repeat input',icon:'code',domains:['text'],
    primaryEntry:'tools/'+id,contributes:{tools:[id]},outcome:'复写文本',platforms:['all'],
    permissions:[{id:'repeat',label:'复写',risk:'write'}],actions:[{id:'repeat',permission:'repeat',scope:'own',
      entry:'tools/'+id,write:true,surfaces:['portal'],maxBytes:100}]};
  const create=async (version,category,zh,en,extra={})=>{
    const pkg={...manifest,version,category,categoryName:zh,categoryEn:en,taxonomyVersion:category===merged?'3.0':'2.1',
      translations:{categories:{[category]:[zh,en]},...(category===merged?{categoryAliases:{[merged]:[original,secondary]}}:{})},...extra};
    const item=await save('evolution/'+version,pkg,{'tool.js':'export default t=>t.repeat(2)'});
    return item;
  };
  const initial=await create('1.0.0',original,'复写','Repeat');
  await create('1.1.0',original,'重复文本','Repeat text');
  await create('2.0.0',merged,'重复与回声','Repeat and echo');
  await create('3.0.0',merged,'重复与回声','Repeat and echo',{capability:'tool-worker-v99',apiVersion:99});
  const duplicate=seal([initial,initial]);
  await writeFile(path.join(dir,'evolution','duplicate.json'),JSON.stringify(duplicate));
}

export async function signedFixture(root,dir,select){
  assert.ok(root,'Set DEVKIT_MATRIX_PACKAGES to the pre-signed test library');
  const folder=path.join(root,dir);
  const catalog=await readFile(path.join(folder,'plugin-catalog-v3.json'),'utf8');
  const plugins=fixtureItems(JSON.parse(catalog));
  const item=select?plugins.find(select):plugins[0];
  assert.ok(item,'Missing package in '+dir);
  return {item,file:path.join(folder,item.filename),catalog};
}
