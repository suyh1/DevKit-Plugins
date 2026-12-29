// Use bounded sets of files for attestations even on a full-library release.
// The unsigned build inventory and unchanged historical objects are excluded.
import { readdir, mkdir, link } from 'node:fs/promises';
import { stage } from './sign-catalog.mjs';

const entries = await readdir(stage,{withFileTypes:true});
if (!entries.length || entries.some(f=>!f.isFile())) throw Error('Invalid release staging directory');
const names = entries.map(f=>f.name).sort();
const groups = Array.from({length:Math.ceil(names.length/400)},(_,index)=>index);
if (process.argv[2]==='--plan') console.log('groups='+JSON.stringify(groups));
else {
  const index = Number(process.argv[2]);
  if (!groups.includes(index)) throw Error('Missing attestation group');
  await mkdir('dist/subjects');
  for (const name of names.slice(index*400,(index+1)*400))
    await link(stage+'/'+name,'dist/subjects/'+name);
}
