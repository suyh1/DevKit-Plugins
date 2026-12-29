// Preload only the external transports. Importing a production script here
// would change the CLI's module evaluation order and hide circular awaits.
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { releaseRepository } from './release-repository.mjs';

const {plugins,assets}=JSON.parse(readFileSync('origin.json'));
const repo=releaseRepository(readFileSync);
for (const p of plugins) repo.addHistorical(new URL(p.url).pathname.split('/').at(-2),p);
for (const [tag,name,value] of assets) repo.add(tag,name,Buffer.from(JSON.stringify(value)));
childProcess.execFileSync=(command,args)=>{
  assert.equal(command,'gh');
  return repo.gh(...args);
};
syncBuiltinESMExports();
globalThis.fetch=async url=>new Response(await repo.get(url,Number.MAX_SAFE_INTEGER));
process.on('exit',()=>writeFileSync('requests.json',JSON.stringify({writes:repo.writes,reads:repo.reads})));
