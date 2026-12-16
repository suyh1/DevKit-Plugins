import { fileWorker, localFiles } from '../../../tool-ui/LocalFiles';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = {
  [meta.id]: localFiles(
    meta,
    'image/png,image/jpeg,image/webp',
    (args) => fileWorker(meta, { ...args, assetUrl: () => args.assetUrl('worker.js') }),
    Preview,
    { paste: true, reset: () => ({ region: '' }) },
  ),
};
