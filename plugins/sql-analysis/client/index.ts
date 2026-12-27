import { Mysql } from './Mysql';
import { Risks } from './Risks';
import { Dialect } from './Dialect';
import { Postgres } from './Postgres';
import { Queries } from './Queries';
import * as reports from './reports';
export const tools = {
  'mysql-plan': { directory: { section: 'sql', position: 20, purpose: '阅读 MySQL 执行计划' }, Document: Mysql, Report: reports.MysqlTree },
  'pg-plan': { directory: { section: 'sql', position: 30, purpose: '阅读 PostgreSQL 执行计划' }, Document: Postgres, Report: reports.PlanTree },
  'sql-dialect': { directory: { section: 'sql', position: 40, purpose: '选择来源与目标，如 MySQL 转达梦' }, Document: Dialect, Report: reports.DialectReview },
  'ddl-impact': {
    directory: { section: 'sql', position: 50, purpose: '检查 DDL 影响与回滚草案' },
    Document: Risks,
    Report: reports.DdlReview,
    reportOptions: (options: Record<string, string>) =>
      options.outputMode === 'rollback' ? { extension: 'sql', action: '生成回滚草案' } : { action: '评估风险' },
  },
  'mybatis-sql': { directory: { section: 'sql', position: 60, purpose: '还原 MyBatis 查询参数' }, Document: Queries, Report: reports.StatementPairs, destinations: ['sql'] },
};
