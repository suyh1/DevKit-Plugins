export { inspectContent } from './detection';
export { isTaskQuery, requestedText } from './task-language';
export { setDesktopActions, taskActions, semanticActions, rankTaskActions, findTaskAction, matchFiles } from './task-discovery';

export const samples = [
  { label: 'JSON', text: '{"items":[{"name":"DevKit","count":3}]}', icon: 'data' },
  { label: '色值', text: '#1984ae', icon: 'color' },
  { label: '待办', workspace: 'project-todos', text: '- [ ] 核对发布说明', icon: 'tasks' },
];
