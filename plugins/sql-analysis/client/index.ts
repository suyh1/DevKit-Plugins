import * as reports from './reports';
export const tools={
  'mysql-plan':{Report:reports.MysqlTree},
  'pg-plan':{Report:reports.PlanTree},
  'sql-dialect':{Report:reports.DialectReview},
  'ddl-impact':{Report:reports.DdlReview,reportOptions: (options: Record<string,string>)=>options.outputMode==='rollback'?{extension:'sql'}:{}},
  'mybatis-sql':{Report:reports.StatementPairs,destinations:['sql']},
};
