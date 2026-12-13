// Prepare only temporary test packages. No private key is written to disk.
import {generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import path from 'node:path';
import {upgradeFixtures} from './upgrade-fixtures.mjs';
import {pack} from '../sdk/package.mjs';

const [destination,baseline]=process.argv.slice(2);
if(!path.isAbsolute(destination))throw Error('Use an empty absolute test directory');
await mkdir(destination);
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const read=async file=>JSON.parse(await readFile(file));
const save=async (file,data)=>writeFile(path.join(destination,file),JSON.stringify(data));
function seal({schema,plugins}) {
  const data={schema,plugins};
  return {...data,signature:sign(null,Buffer.from(JSON.stringify(data)),privateKey).toString('base64')};
}
await save('trust.json',{key:publicKey.export({type:'spki',format:'pem'}),catalog:seal(await read(baseline))});
const changed=await upgradeFixtures(destination);
for(const [dir,source,catalog] of [['before','dist','official-plugins.json'],['after',changed,'dev-plugins.json']]) {
  const out=path.join(destination,dir);
  await mkdir(out);
  const plugins=[];
  for(const item of (await read(path.join(source,catalog))).plugins) {
    if(!['mock-data','project-archive','theme-glass','ui-side-navigation','ui-recent-widget'].includes(item.id))continue;
    await copyFile(path.join(source,item.filename),path.join(out,item.filename));
    plugins.push({...item,url:'https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/'+item.filename});
  }
  if(dir==='after') {
    const id='probe-'+randomUUID().replaceAll('-','');
    const manifest={id,logicalId:id,publisher:'suyh1',format:2,kind:'tool',tools:[id],apiVersion:3,capability:'tool-worker-v1',
      name:'复写样本',nameEn:'Repeat text',description:'把输入复写两次',descriptionEn:'Repeat twice',icon:'code',
      category:'trial.repeat',categoryName:'复写',categoryEn:'Repeat',taxonomyVersion:'2.0',domains:['text'],
      primaryEntry:'tools/'+id,contributes:{tools:[id]},outcome:'复写文本',platforms:['all'],version:'1.0.0',
      desktop:[{group:'tools',id,name:'复写样本',description:'把输入复写两次',sample:'hello',commands:['复写样本'],action:'复写输入'}]};
    const archive=await pack(out,manifest,{'tool.js':'self.onmessage=({data})=>self.postMessage({id:data.id,output:data.input.repeat(2)})'});
    plugins.push({...manifest,...archive,url:'https://github.com/suyh1/DevKit-Plugins/releases/download/official-plugins/'+archive.filename});
  }
  await save(dir+'/official-plugins.json',seal({schema:2,plugins}));
}
