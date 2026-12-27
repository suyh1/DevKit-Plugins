import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = { [meta.id]: { directory: { section: 'code', position: 51, purpose: '按 Schema 校验 GraphQL 操作' }, inlineControls: true, Workbench: createReview(meta, Preview) } };
