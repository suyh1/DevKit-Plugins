import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = { [meta.id]: { directory: { section: 'tables', position: 45, purpose: '逐组核对 CSV 或 TSV 的近似值' }, inlineControls: true, Workbench: createReview(meta, Preview) } };
