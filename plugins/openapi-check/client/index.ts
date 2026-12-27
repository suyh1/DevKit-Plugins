import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = { [meta.id]: { directory: { section: 'code', position: 45, purpose: '核对单份 OpenAPI 3 规范' }, inlineControls: true, Workbench: createReview(meta, Preview) } };
