import * as reports from './reports';
export const tools={
  'thread-dump':{Report:reports.ThreadGroups},
  'gc-pauses':{Report:reports.PauseChart},
};
