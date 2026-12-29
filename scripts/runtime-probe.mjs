import {sealCatalog} from '../sdk/plugin-catalog-v3.mjs';
import fixtureItems from './fixture-items.cjs';
// Exercise each native target on its own runner. No installed SSH service or outside hosts.
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { buffer } from 'node:stream/consumers';
import { sshNodeVersion, sshNodeRuntimes } from '../plugins/ssh-node/runtimes.mjs';

const host=process.env.DEVKIT_HOST_REPO;
if (!host || !path.isAbsolute(host)) throw Error('Set DEVKIT_HOST_REPO to a trusted host checkout');
const load=file=>import(pathToFileURL(path.join(host,'server',file+'.mjs')));
const { configureOfficialPlugins }=await load('official-plugins');
const { selectSshRuntime }=await load('ssh-workspace-deploy');
const { sshExec }=await load('ssh-exec');
const { Server,Client,utils }=createRequire(path.join(host,'package.json'))('ssh2');
const key=process.platform+'-'+process.arch;
assert.ok(Object.hasOwn(sshNodeRuntimes,key),'No SSH runtime target for '+key);
const frozen=process.env.DEVKIT_MATRIX_PACKAGES;
const dist=frozen?path.resolve(frozen,'runtimes'):path.resolve(import.meta.dirname,'../dist');
const proof=JSON.parse(await readFile(path.join(dist,frozen?'plugin-catalog-v3.json':'catalog-candidate.json')));
const plugins=frozen?fixtureItems(proof):proof.plugins;
const packages=plugins.filter(p=>p.logicalId==='ssh-node');
assert.equal(packages.length,3);
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const {publicKey,privateKey}=frozen?{}:generateKeyPairSync('ed25519');
const temp=await mkdtemp(path.join(tmpdir(),'devkit-native-runtime-'));
try {
  const store=configureOfficialPlugins(path.join(temp,'plugins'),{publicKey,fetchPackage:()=>assert.fail('unexpected network request')});
  await writeFile(path.join(temp,'plugin-catalog-v3.json'),JSON.stringify(frozen?proof:sealCatalog(packages,privateKey)));
  for (const item of packages){
    assert.equal(path.basename(item.filename),item.filename);
    const bytes=await readFile(path.join(dist,item.filename));
    assert.equal(digest(bytes),item.sha256);
    const file=path.join(temp,item.filename);
    await writeFile(file,bytes);
    await store.importFile(file);
    assert.equal(store.current(item.id)?.sha256,item.sha256);
  }
  const target={key,platform:process.platform};
  const blank={exists:async()=>false,version:async()=>[]};
  const selected=await selectSshRuntime(target,blank);
  assert.equal(selected.portable,true);
  const expected=sshNodeRuntimes[key].sha256;
  const bytes=await selected.node.withPlugin(()=>buffer(selected.node.stream()));
  assert.equal(digest(bytes),expected);
  const executable=path.join(temp,process.platform==='win32'?'node.exe':'node');
  await writeFile(executable,bytes,{mode:0o700});
  const result=await loopback(executable);
  assert.deepEqual(result,{platform:process.platform,arch:process.arch,version:'v'+sshNodeVersion});
  const reused=await selectSshRuntime(target,{
    exists:async (file,hash)=>file===selected.runner&&hash===expected,
    version:async ()=>[result.version]
  });
  assert.equal(reused.runner,selected.runner);
  assert.ok(!reused.node);
  const row=packages.find(p=>p.platforms.includes(key));
  await store.change(row.id,'disable');
  await assert.rejects(selectSshRuntime(target,blank),/需要 Node.js/);
  await store.change(row.id,'enable');
  assert.equal((await selectSshRuntime(target,blank)).node.sha256,expected);
  console.log(JSON.stringify({target:key,package:row.sha256,binary:expected,loopback:result,reuse:true,disabled:true,reenabled:true}));
} finally {await rm(temp,{recursive:true,force:true,maxRetries:5})}

async function loopback(executable){
  const token=randomBytes(32).toString('hex');
  const server=new Server({hostKeys:[utils.generateKeyPairSync('ed25519').private]},peer=>{
    peer.on('error',()=>{});
    peer.on('authentication',ctx=>ctx.method==='password' && ctx.password===token ? ctx.accept() : ctx.reject());
    peer.on('ready',()=>peer.on('session',accept=>{
      accept().on('exec',(open,reject,info)=>{
        if(info.command!=='runtime-info')return reject();
        const stream=open();
        // Only the pinned binary and this constant expression can execute.
        execFile(executable,['-p','JSON.stringify({platform:process.platform,arch:process.arch,version:process.version})'],
          {timeout:15000,windowsHide:true,cwd:path.dirname(executable)},(error,out)=>{
            if(error)stream.stderr.write(error.message);
            else stream.write(out);
            stream.exit(error?1:0);
            stream.end();
          });
      });
    }));
  });
  const client=new Client();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  try {
    client.connect({host:'127.0.0.1',port:server.address().port,username:'fixture',password:token,readyTimeout:10000});
    await once(client,'ready');
    return JSON.parse(await sshExec(client,'runtime-info'));
  } finally {client.end();server.close()}
}

