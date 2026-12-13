// Keep the output descriptors open until Electron actually exits. In particular,
// Windows GUI applications can outlive a PowerShell redirection pipeline.
import {openSync,closeSync,writeFileSync,statSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const [binary,base,target,...args]=process.argv.slice(2);
const wrapper=fileURLToPath(new URL('./isolated-electron.cjs',import.meta.url));
const diagnostics=base+'.fatal';
const files=['.log','.err','.fatal'].map(suffix=>openSync(base+suffix,'wx'));
try {
  const run=spawnSync(binary,[wrapper,path.resolve(target),path.resolve(diagnostics),...args],{
    stdio:['ignore',files[0],files[1]],windowsHide:true,timeout:900000,
  });
  if(run.error)throw run.error;
  const status=run.status ?? 1;
  process.exitCode=status || (statSync(diagnostics).size || statSync(base+'.err').size ? 1 : 0);
  writeFileSync(base+'.status',String(process.exitCode));
} finally {
  files.forEach(fd=>closeSync(fd));
}
