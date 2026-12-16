import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
import { Details } from './Details';
export const tools = { [meta.id]: { Workbench: createReview(meta, Details) } };
