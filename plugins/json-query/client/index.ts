import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
import { withExamples } from './Details';
export const tools = { [meta.id]: { Workbench: withExamples(createReview(meta)) } };
