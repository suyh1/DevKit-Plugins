// Hash every regular file in the delivered trees and in the runtime actually used by the checks.
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readdir,lstat,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const [root,electron,output,baseline]=process.argv.slice(2);
async function digest(file) {
  const hash=createHash('sha256');
  for await (const bytes of createReadStream(file)) hash.update(bytes);
  return hash.digest('hex');
}
const files={};
async function record(file,key) {
  const stat=await lstat(file);
  if(stat.isDirectory()){
    const children=await readdir(file);
    for(const child of children.sort())await record(path.join(file,child),key+'/'+child);
  }else{
    assert.ok(stat.isFile(),'Unexpected link or device: '+key);
    files[key]=await digest(file);
  }
}
for(const name of ['source/artifacts','source/dist','extracted','packages/trust.json'])
  await record(path.join(root,name),name);
await record(path.dirname(electron),'electron');
await record(process.execPath,'node');
assert.ok(files['electron/'+path.basename(electron)]);
// Keep the on-disk spelling for the exact before/after comparison. Windows
// packagers may derive the executable from the lowercase package name.
const desktop='source/artifacts/desktop-runtime/DevKit-win32-x64/';
assert.equal(Object.keys(files).filter(key=>key===desktop+'devkit.exe'||key===desktop+'DevKit.exe').length,1);
assert.ok(files[desktop+'resources/app.asar']);
for(const name of ['-setup.exe','_node24.zip'])
  assert.equal(Object.keys(files).filter(key=>key.startsWith('source/artifacts/')&&key.endsWith(name)).length,1,name);
await writeFile(output,JSON.stringify(files,null,2)+'\n',{flag:'wx'});
console.log(Object.keys(files).length,'files',await digest(output));
if(baseline) {
  const old=JSON.parse(await readFile(baseline));
  const changes=[...new Set([...Object.keys(old),...Object.keys(files)])].filter(k=>files[k]!==old[k]);
  assert.deepEqual(changes,[]);
  console.log('SHA-256 comparison passed, no additions, removals or modifications');
}
