// Test-only bindings from DevKit 44efbbc, with no live plugin store.
import { buildService } from '../../scripts/build-service.mjs';
import { fileURLToPath } from 'node:url';
import * as atomic from './atomic-file.mjs';
import * as shell from './shell-output.mjs';
const jobRunner=fileURLToPath(new URL('./backend-job.mjs',import.meta.url));
const officialPlugins=null;

// A session can outlive the HTTP or IPC request that started it. Wait for the
// store's cross-process lock before opening resources, then pin until close.
export async function acquireWorkspaceLease(id, plugins = officialPlugins) {
  if (!plugins) return () => {};
  const ready = Promise.withResolvers();
  const closed = Promise.withResolvers();
  const lease = plugins.withPlugin(id, () => {
    ready.resolve();
    return closed.promise;
  });
  lease.catch(ready.reject);
  await ready.promise;
  return () => {
    closed.resolve();
    return lease;
  };
}

export async function serviceFixture(id) {
  const { source }=await buildService(id);
  const { register }=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  return register({...atomic,...shell,jobRunner,officialPlugins,acquireWorkspaceLease});
}
