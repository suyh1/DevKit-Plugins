import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = { [meta.id]: { directory: { section: 'files', position: 70, purpose: '查看离线追踪与时序' }, inlineControls: true, Workbench: createReview(meta, Preview) } };
