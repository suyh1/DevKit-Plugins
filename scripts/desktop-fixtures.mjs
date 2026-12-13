// Prepare only temporary test packages. No private key is written to disk.
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import path from 'node:path';
import {upgradeFixtures} from './upgrade-fixtures.mjs';
import {pack,digest} from '../sdk/package.mjs';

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
const changed=await upgradeFixtures(destination);
for(const [dir,source,catalog] of [['before','dist','official-plugins.json'],['after',changed,'dev-plugins.json']]) {
  const out=path.join(destination,dir);
  await mkdir(out);
  const plugins=[];
  for(const item of (await read(path.join(source,catalog))).plugins) {
    if(!item.contributes?.themes && !['mock-data','project-archive','image-tools','ui-side-navigation','ui-recent-widget'].includes(item.id))continue;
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
    const ui=`export const bindings=['react','./workspace-remote'];
      export function createWorkspace(api){
        const {createElement:h,useState}=api.react;
        return { RepeatPanel:({access,section,portal})=>{
          const [result,setResult]=useState('');
          const [text,setText]=useState('hello');
          const run=async()=>{try{setResult(portal?(await api['./workspace-remote'].remoteRequest(section,'repeat',{text})).output:text.repeat(2))}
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
      actions:[{id:'repeat',permission:'repeat',scope:'own',write:false,entry:'workspaces/'+section,surfaces:['portal','cli'],maxBytes:1024}],
      desktop:[{group:'workspaces',id:section,name:'复写工作区',description:guide.summary,guide,component:'RepeatPanel',readLabel:'查看使用说明'},
        {group:'tools',id,name:'复写样本',description:'把输入复写两次',sample:'hello',commands:['复写样本'],action:'复写输入'}]};
    const archive=await pack(out,manifest,files);
    plugins.push({...manifest,...archive,url:'https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/'+archive.filename});
  }
  await save(dir+'/official-plugins.json',seal({schema:2,plugins}));
}
