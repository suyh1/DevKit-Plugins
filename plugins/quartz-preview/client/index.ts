import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = { [meta.id]: { directory: { section: 'check', position: 70, purpose: '预演 Quartz 六或七字段日程' }, inlineControls: true, Workbench: createReview(meta, Preview) } };
