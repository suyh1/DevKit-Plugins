import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
import { Preview } from './Preview';
export const tools = { [meta.id]: { directory: { section: 'check', position: 60, purpose: '核对 IPv6 地址、前缀与范围' }, inlineControls: true, Workbench: createReview(meta, Preview) } };
