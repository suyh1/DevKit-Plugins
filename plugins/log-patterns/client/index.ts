import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = { [meta.id]: { directory: { section: 'files', position: 60, purpose: '对照两份日志中的错误模式' }, inlineControls: true, Workbench: createReview(meta, Preview) } };
