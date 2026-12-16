import { fileWorker, localFiles } from '../../../tool-ui/LocalFiles';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = {
  [meta.id]: localFiles(
    meta,
    '.pdf',
    async (args) => {
      const result = await fileWorker(meta, args);
      return { ...result, assetUrl: args.assetUrl };
    },
    Preview,
    { second: 'PDF B（可选）', reset: () => ({ pages: '' }) },
  ),
};
