// Prepare only temporary test packages. No private key is written to disk.
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import path from 'node:path';
import {upgradeFixtures} from './upgrade-fixtures.mjs';
import {createThemeFixtures} from './theme-fixtures.mjs';
import {createLayoutFixtures} from './layout-fixtures.mjs';
import JSZip from 'jszip';
import {pack,digest} from '../sdk/package.mjs';
import {themePreview} from '../sdk/plugin-contract-v2.mjs';
import {serviceFixtures} from './service-fixtures.mjs';
import {base} from './descriptors.mjs';

const [destination]=process.argv.slice(2);
if(!path.isAbsolute(destination))throw Error('Use an empty absolute test directory');
await mkdir(destination);
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const read=async file=>JSON.parse(await readFile(file));
const save=async (file,data)=>writeFile(path.join(destination,file),JSON.stringify(data));
function seal({schema,plugins}) {
  const data={schema,plugins};
  return {...data,signature:sign(null,Buffer.from(JSON.stringify(data)),privateKey).toString('base64')};
}
await save('trust.json',{key:publicKey.export({type:'spki',format:'pem'})});
await createLayoutFixtures(destination,seal);
await createThemeFixtures(destination,seal);
const changed=await upgradeFixtures(destination);
for(const [dir,source,catalog] of [['before','dist','official-plugins.json'],['after',changed,'dev-plugins.json']]) {
  const out=path.join(destination,dir);
  await mkdir(out);
  const plugins=[];
  for(const item of (await read(path.join(source,catalog))).plugins) {
    if(!item.contributes?.themes && !item.contributes?.ui && !['mock-data','project-archive','image-tools'].includes(item.id))continue;
    await copyFile(path.join(source,item.filename),path.join(out,item.filename));
    plugins.push({...item,url:'https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/'+item.filename});
  }
  if(dir==='after') {
    const id='probe-'+randomUUID().replaceAll('-','');
    const section=id+'-panel';
    const service=`export function register(){
      return {
        open:async()=>({ request(action,body){
          if(action!=='repeat'||typeof body?.text!=='string'||body.text.length>128)throw Object.assign(Error('无效的复写输入'),{status:400});
          return {output:body.text.repeat(2)};
        }}),
        command:(manager,args)=>manager.request('repeat',{text:args[0]})
      };
    }`;
    const ui=`export const bindings=['react','devkit:v1/remote'];
      export function createWorkspace(api){
        const {createElement:h,useState}=api.react;
        return { RepeatPanel:({access,section,portal})=>{
          const [result,setResult]=useState('');
          const [text,setText]=useState('hello');
          const run=async()=>{try{setResult(portal?(await api['devkit:v1/remote'].remoteRequest(section,'repeat',{text})).output:text.repeat(2))}
            catch(error){setResult(error.message)}};
          return h('section',{className:'workspace-banner','data-test-repeat':'',style:{display:'grid',gap:'16px',minWidth:0}},
            h('h1',null,'复写工作区'),h('p',null,'输入文字，点击复写可将原文连续输出两次。'),
            h('label',null,'原文 ',h('input',{value:text,maxLength:128,onChange:e=>setText(e.target.value)})),
            !portal || access?.repeat?h('button',{className:'run-button',onClick:run},'复写文字'):h('span',null,'尚未获得复写权限'),
            h('output',{style:{overflowWrap:'anywhere'}},result));
        }};
      }`;
    const files={'tool.js':'self.onmessage=({data})=>self.postMessage({id:data.id,output:data.input.repeat(2)})','server/service.mjs':service,'ui.js':ui};
    const guide={id:section,tagline:'重复输入',summary:'将原文连续输出两次。',scenarios:['复写样本'],prerequisites:[],
      steps:[{title:'复写',detail:'输入文字后点击复写文字。'}],permissions:[{key:'repeat',label:'复写文字',detail:'只处理本次输入。'}],related:[],tips:[],troubleshooting:[]};
    const manifest={id,logicalId:id,publisher:'suyh1',format:2,kind:'tool',tools:[id],apiVersion:3,capability:'tool-worker-v1',
      name:'复写样本',nameEn:'Repeat text',description:'把输入复写两次',descriptionEn:'Repeat twice',icon:'code',
      category:'trial.repeat',categoryName:'复写',categoryEn:'Repeat',taxonomyVersion:'2.0',domains:['text'],
      primaryEntry:'tools/'+id,contributes:{tools:[id],workspaces:[section]},outcome:'复写文本',platforms:['all'],version:'1.0.0',
      service:{version:1,digest:digest(Buffer.from(service))},panels:true,assets:{files:Object.keys(files).sort(),web:['ui.js']},
      permissions:[{id:'repeat',label:'复写文字',detail:'只处理本次输入。',risk:'read'}],
      actions:[{id:'repeat',permission:'repeat',scope:'own',write:false,entry:'workspaces/'+section,surfaces:['portal','cli'],maxBytes:1024},
        {id:'command',permission:'repeat',scope:'own',write:false,entry:'workspaces/'+section,surfaces:['cli'],maxBytes:1024}],
      desktop:[{group:'workspaces',id:section,name:'复写工作区',description:guide.summary,guide,component:'RepeatPanel',readLabel:'查看使用说明'},
        {group:'tools',id,name:'复写样本',description:'把输入复写两次',sample:'hello',commands:['复写样本'],action:'复写输入'}]};
    manifest.translations={categories:{'trial.repeat':['复写','Repeat']},domains:{text:['文本','Text']},
      'entry-groups':{tools:['工具','Tools'],workspaces:['工作区','Workspaces']}};
    const archive=await pack(out,manifest,files);
    // Two real packages, same tool, same workspace, same operation, distinct results.
    const twins=path.join(destination,'namesakes');
    await mkdir(twins);
    const samples=[];
    for(const name of ['alpha','beta']){
      const identity='mirror-'+name;
      const code={...files,
        'tool.js':`self.onmessage=({data})=>self.postMessage({output:data.id==='mirror'?'${name} '+data.input:'wrong entry'})`,
        'ui.js':ui.replace('复写工作区',name+' 工作区'),
        'server/service.mjs':service.replace('body.text.repeat(2)',JSON.stringify(name+' ')+'+body.text')};
      const variant={...manifest,id:identity,logicalId:identity,tools:['mirror'],name:name+' 样本',nameEn:name,
        primaryEntry:'tools/mirror',contributes:{tools:['mirror'],workspaces:['mirror']},
        actions:manifest.actions.map(action=>({...action,entry:'workspaces/mirror'})),
        service:{version:1,digest:digest(Buffer.from(code['server/service.mjs']))},
        desktop:[{...manifest.desktop[0],id:'mirror',name:name+' 工作区',guide:{...guide,id:'mirror',summary:name+' 说明'}},
          {...manifest.desktop[1],id:'mirror',name:name+' 样本',commands:[name+' 样本','镜像']}]};
      const file=await pack(twins,variant,code);
      samples.push({...variant,...file,url:base+file.filename});
    }
    await save('namesakes/official-plugins.json',seal({schema:2,plugins:samples}));
    const splitDir=path.join(destination,'split');
    await mkdir(splitDir);
    const split={...manifest,version:'1.1.0',category:'trial.write',categoryName:'写入',categoryEn:'Write',
      entryOverrides:{['workspaces/'+section]:{category:'trial.review',domains:['text'],outcome:'检查复写结果'}},
      translations:{...manifest.translations,categories:{'trial.write':['写入','Write'],'trial.review':['检查','Review']},
        categoryAliases:{'trial.write':['trial.repeat'],'trial.review':['trial.repeat']}}};
    const change=await pack(splitDir,split,files);
    await save('split/official-plugins.json',seal({schema:2,plugins:[{...split,...change,
      url:'https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/'+change.filename}]}));
    plugins.push({...manifest,...archive,url:'https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/'+archive.filename});
  }
  await save(dir+'/official-plugins.json',seal({schema:2,plugins}));
}

// Test-only patch versions. No source version or release registry is modified.
if (process.argv.includes('--matrix')) {
  await serviceFixtures(destination,seal);
  const candidate=await read('dist/official-plugins.json');
  await save('candidate.json',seal(candidate));
  const runtimes=candidate.plugins.filter(p=>p.logicalId==='ssh-node');
  await mkdir(path.join(destination,'runtimes'));
  for(const item of runtimes) await copyFile(path.join('dist',item.filename),path.join(destination,'runtimes',item.filename));
  await save('runtimes/official-plugins.json',seal({schema:2,plugins:runtimes}));
  const target = process.platform + '-' + process.arch;
  const baseline = [], candidates = [];
  const themeDir=path.join(destination,'theme-update');
  const themes=[];
  await mkdir(themeDir);
  const originalDir = path.join(destination,'original');
  const patchDir = path.join(destination,'patch');
  await mkdir(originalDir);
  await mkdir(patchDir);
  for (const item of candidate.plugins) {
    if (item.kind==='ui' ||
        (!item.platforms.includes('all') && !item.platforms.includes(target))) continue;
    const bytes = await readFile(path.join('dist',item.filename));
    if (digest(bytes) !== item.sha256) throw Error('Invalid baseline ' + item.id);
    if(item.kind!=='theme'){
      await writeFile(path.join(originalDir,item.filename),bytes);
      baseline.push(item);
    }
    const zip = await JSZip.loadAsync(bytes,{checkCRC32:true});
    const manifest = JSON.parse(await zip.file('plugin.json').async('string'));
    const files = {};
    for (const [name,entry] of Object.entries(zip.files))
      if (!entry.dir && name !== 'plugin.json') files[name] = await entry.async('nodebuffer');
    const version = '9.1.0';
    if(item.kind==='theme'){
      const file=manifest.contributes.themes[0].light;
      const light={...JSON.parse(files[file]),'panel-radius':'17px'};
      // Keep the same active ID and mode while the monitor and live SSH session repaint.
      if(item.id==='theme-nord'){
        Object.assign(light,{accent:'#763053',chart:'#763053','terminal-bg':'#ffedf3','terminal-text':'#301023'});
        manifest.themePreviews[0].light=themePreview(light);
      }
      files[file]=JSON.stringify(light);
      const archive=await pack(themeDir,{...manifest,version},files);
      themes.push({...item,themePreviews:manifest.themePreviews,version,...archive,url:item.url.replace(item.filename,archive.filename)});
      continue;
    }
    const archive = await pack(patchDir,{...manifest,version},files);
    candidates.push({...item,version,...archive,url:item.url.replace(item.filename,archive.filename)});
  }
  await save('original/official-plugins.json',seal({schema:2,plugins:baseline}));
  await save('patch/official-plugins.json',seal({schema:2,plugins:candidates}));
  await save('theme-update/official-plugins.json',seal({schema:2,plugins:themes}));
}
