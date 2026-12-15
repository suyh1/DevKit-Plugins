// Run one disposable, freshly signed desktop per independent workflow.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const host=process.env.DEVKIT_HOST_REPO;
if(!host || !path.isAbsolute(host))throw Error('Set DEVKIT_HOST_REPO to the host checkout');
for(const name of ['git-workspace-smoke','development-docs-smoke','git-remote-batch-smoke']){
  execFileSync(process.execPath,['scripts/dev-regression.mjs','suite',name],{
    cwd:host,stdio:'inherit',windowsHide:true,
    env:{...process.env,DEVKIT_PLUGINS_REPO:path.resolve(import.meta.dirname,'..')},
  });
}
