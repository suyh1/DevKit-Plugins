import {readFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const [host,plugins,backup,dest]=process.argv.slice(2);
const load=name=>import(pathToFileURL(join(host,'server',name+'.mjs')));
const {createOfficialPluginStore}=await load('official-plugins');
const {catalogInventory,supportedPluginFor,validateCatalog}=await load('plugin-catalog');
const proof=join(plugins,'tests/fixtures/v1-signed.json');
const data=JSON.parse(readFileSync(proof));
assert.equal(catalogInventory(data).plugins.length,43);
const rejection=/旧版.*更新/;
assert.throws(()=>validateCatalog(data),rejection);
for(const platform of ['win32-x64','linux-x64','linux-arm64','darwin-arm64'])
  assert.equal(data.plugins.filter(p=>supportedPluginFor(p,platform)).length,0);
const name='code-format-1.2.0.devkit-plugin';
mkdirSync(dest);
const digest=createHash('sha256').update(readFileSync(join(backup,name))).digest('hex');
assert.equal(data.plugins.find(p=>p.filename===name).sha256,digest);
console.log('Valid original signed rows: 43. Eligible on four platforms: 0.',name,digest);
const catalogFile=join(dest,'official-plugins.json'), archive=join(dest,name);
copyFileSync(proof,catalogFile);
copyFileSync(join(backup,name),archive);
for (const mode of ['empty','with-base']){
  const store=createOfficialPluginStore({directory:join(dest,mode),fetchPackage:()=>assert.fail('network'),...(mode==='with-base'&&{catalogFile})});
  for(const action of ['previewImport','importFile']){
    await assert.rejects(store[action](archive),rejection);
    assert.equal(store.has('code-format'),false);
    assert.deepEqual(store.snapshot().registry.tools,{});
    console.log(mode,action,'rejected. No installed package or registered tool.');
  }
}
