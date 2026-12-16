import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
export const tools = { [meta.id]: { Workbench: createReview(meta) } };
