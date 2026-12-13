// Electron entry point for unattended, disposable desktop tests only.
// Preserve all errors in a file even when the calling console is closed.
const fs=require('node:fs');
const path=require('node:path');
const {app}=require('electron');
const [script,log]=process.argv.splice(2,2);
if (!path.isAbsolute(script) || !path.isAbsolute(log)) throw Error('Expected absolute test and diagnostic paths');
const fail=reason=>{
  try { fs.appendFileSync(log,String(reason?.stack ?? reason)+'\n'); }
  finally { app.exit(1); }
};
process.on('uncaughtException',fail);
process.on('unhandledRejection',fail);
process.argv[1]=script;
require(script);
