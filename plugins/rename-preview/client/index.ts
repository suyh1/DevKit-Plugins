import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = { [meta.id]: { directory: { section: 'files', position: 50, purpose: '预览文件名替换与冲突' }, inlineControls: true, Workbench: createReview(meta, Preview) } };
