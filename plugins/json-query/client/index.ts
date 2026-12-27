import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = { [meta.id]: { directory: { section: 'format', position: 25, purpose: '用 JMESPath 按条件查询 JSON' }, inlineControls: true, Workbench: createReview(meta, Preview) } };
