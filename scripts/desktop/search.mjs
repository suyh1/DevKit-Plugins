import { buildClient } from '../build-client.mjs';
export const searchBundle = () => buildClient('task-search');
export {cases,optionalQueries,ids,checkWorker} from '../../plugins/task-search/evaluation.mjs';
