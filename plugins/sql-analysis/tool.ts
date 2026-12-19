import { threadKey } from './pairs';
import { csv, register } from '../../sdk/tool';
import { ddlImpact } from './ddl';
import { sqlDialect } from './dialect';

const numType = /^(?:Long|Integer|Short|Byte|Double|Float|BigDecimal|BigInteger)$/i;
function params(text: string) {
  if (!text.trim()) return [];
  return text.trimEnd().split(/(?<=\((?:[a-z][\w$]*\.)*[A-Z][\w$]*\)|\bnull),\s*/).map((raw) => {
    if (raw === 'null') return 'NULL';
    const match = /^([\s\S]*)\(([\w.$]+)\)$/.exec(raw);
    if (!match) throw Error('无法识别参数：' + raw);
    const [, value, type] = match;
    if (numType.test(type) && /^[+-]?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?$/.test(value)) return value;
    if (type === 'Boolean' && /^(true|false)$/i.test(value)) return value.toUpperCase();
    return "'" + value.replace(/'/g, "''") + "'";
  });
}
export function mybatis(input: string) {
  const result: string[] = [],
    pending = new Map<string, string>();
  for (const line of input.split(/\r?\n/)) {
    const m = /^(.*?)(?:==>\s*)?(Preparing|Parameters):\s*(.*)$/.exec(line);
    if (!m) continue;
    const [, prefix, kind, body] = m;
    const thread = threadKey(prefix);
    if (kind === 'Preparing') {
      if (pending.has(thread)) result.push('-- 缺少 Parameters\n' + pending.get(thread));
      pending.set(thread, body);
      continue;
    }
    const sql = pending.get(thread);
    if (sql === undefined) {
      result.push('-- 缺少 Preparing\n-- ' + line);
      continue;
    }
    pending.delete(thread);
    try {
      const values = params(body);
      let i = 0;
      const rendered = sql.replace(
        /'(?:''|\\.|[^'])*'|"(?:""|[^"])*"|\x60(?:\x60\x60|[^\x60])*\x60|\/\*[\s\S]*?\*\/|--[^\n]*|\?/g,
        (token) => (token === '?' ? (values[i++] ?? '?') : token),
      );
      if (i !== values.length) throw Error('占位符 ' + i + ' 个，参数 ' + values.length + ' 个');
      result.push(rendered);
    } catch (e) {
      result.push('-- ' + (e as Error).message + '\n' + sql + '\n-- Parameters: ' + body);
    }
  }
  for (const sql of pending.values()) result.push('-- 缺少 Parameters\n' + sql);
  if (!result.length) throw Error('没有找到 Preparing 或 Parameters 记录');
  return result.join('\n\n');
}
export function pgPlan(input: string) {
  const root = JSON.parse(input);
  const plans = (Array.isArray(root) ? root : [root]).map(x=>x?.Plan);
  if (!plans.length || plans.some(plan=>!plan?.['Node Type'])) throw Error('请输入 EXPLAIN (FORMAT JSON) 的完整计划');
  type Plan = Record<string, unknown> & { Plans?: Plan[] };
  const rows: unknown[][] = [];
  function visit(n: Plan, path: string, depth: number) {
    if(depth>64 || rows.length>=5000)throw Error('执行计划超过 64 层或 5000 个节点，请缩小范围。');
    const actual = n['Actual Rows']==null?NaN:Number(n['Actual Rows']),
      estimate = Number(n['Plan Rows']),
      loops = n['Actual Loops']==null?NaN:Number(n['Actual Loops']);
    const total = n['Actual Total Time']==null?NaN:Number(n['Actual Total Time']) * loops;
    rows.push([
      path,
      '　'.repeat(depth) + n['Node Type'],
      n['Relation Name'] ?? '',
      Number.isFinite(total) ? total.toFixed(3) : '',
      n['Total Cost'],
      n['Plan Rows'],
      n['Actual Rows'],
      estimate > 0 && Number.isFinite(actual) ? (actual / estimate).toFixed(2) : '',
      n['Filter'] ?? n['Index Cond'] ?? '',
      n['Actual Loops'],
    ]);
    n.Plans?.forEach((p, i) => visit(p, path + '.' + (i + 1), depth + 1));
  }
  const roots = new Map<string,number>();
  plans.forEach((plan,index)=>{
    const first=rows.length, path=String(index+1);
    visit(plan,path,0);
    roots.set(path,Number(rows[first][3])||0);
  });
  return csv([
    [
      '节点',
      '执行路径',
      '关系',
      '累计毫秒（含子节点）',
      '成本',
      '估计行',
      '实际行',
      '行数倍率',
      '条件',
      '耗时占根节点',
      '实际循环数',
    ],
    ...rows.map((r) => {
      const peak=roots.get(String(r[0]).split('.')[0])!;
      return [...r.slice(0,9),peak>0 && r[3]!=='' ? (100*Number(r[3])/peak).toFixed(1)+'%' : '',r[9]];
    }),
  ]);
}

import { mysqlPlan } from './mysql-plan';
const handlers = { 'mysql-plan':mysqlPlan, 'mybatis-sql': mybatis, 'pg-plan': pgPlan, 'sql-dialect': sqlDialect, 'ddl-impact': ddlImpact };
register(Object.keys(handlers), ({ id, input, options }) => handlers[id as keyof typeof handlers](input, options));
