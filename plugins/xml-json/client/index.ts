import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = { [meta.id]: { directory: { section: 'format', position: 55, purpose: '在 XML 节点与 JSON 间转换' }, inlineControls: true, Workbench: createReview(meta, Preview) } };
