import * as reports from './reports';
export const tools={
  'jar-inspect':{file:{accept:'.jar,.war,.zip'}},
  'thread-dump':{Report:reports.ThreadGroups},
  'maven-path':{Report:reports.MavenPaths},
  'gc-pauses':{Report:reports.PauseChart},
};
