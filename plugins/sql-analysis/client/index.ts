import * as reports from './reports';
export const tools={
  'mysql-plan':{Report:reports.MysqlTree},
  'pg-plan':{Report:reports.PlanTree},
  'ddl-impact':{reportOptions: (options: Record<string,string>)=>options.outputMode==='rollback'?{extension:'sql'}:{}},
  'mybatis-sql':{destinations:['sql']},
};
