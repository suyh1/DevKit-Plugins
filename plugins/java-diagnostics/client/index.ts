import { Maven } from './Maven';
import { Archive } from './Archive';
import { Pauses } from './Pauses';
import { ThreadView } from './ThreadView';
import * as reports from './reports';
export const tools = {
  'jar-inspect': { directory: { section: 'build', position: 70, purpose: '查看 JAR、WAR 或 ZIP 内容' }, file: { Workbench: Archive, accept: '.jar,.war,.zip' } },
  'thread-dump': { directory: { section: 'diagnostics', position: 80, purpose: '查看 Java 线程堆栈与锁' }, Report: reports.ThreadGroups, Document: ThreadView },
  'maven-path': { directory: { section: 'build', position: 60, purpose: '追溯 Maven 依赖路径' }, Report: reports.MavenPaths, Document: Maven },
  'gc-pauses': { directory: { section: 'diagnostics', position: 90, purpose: '汇总 Java GC 暂停时间' }, Report: reports.PauseChart, Document: Pauses },
};
