import { compile, search, tokenize } from '@jmespath-community/jmespath';
import { register } from '../../sdk/tool';

function checkNumbers(s: string) {
  let depth = 0,
    tokens = 0;
  for (const m of s.matchAll(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|[\[\]{}]/g)) {
    if (++tokens > 150000) throw Error('JSON 内容过多，请缩小范围。');
    const v = m[0];
    if (v[0] === '"') continue;
    if (v === '[' || v === '{') {
      if (++depth > 64) throw Error('JSON 不能超过 64 层。');
      continue;
    }
    if (v === ']' || v === '}') {
      depth--;
      continue;
    }
    const n = Number(v);
    const significant = v
      .split(/e/i)[0]
      .replace(/[-.]/g, '')
      .replace(/^0+|0+$/g, '');
    if (
      !Number.isFinite(n) ||
      (Number.isInteger(n) && !Number.isSafeInteger(n)) ||
      (!Number.isInteger(n) && significant.length > 15) ||
      (n === 0 && significant.length > 0) ||
      (Number.isInteger(n) && v.includes('.') && significant.length > 16)
    )
      throw Error('数字精度超出安全范围，请将编号改成字符串或使用保留原文的路径工具。');
  }
}
function syntaxColumn(expr: string, err: unknown) {
  const message = String(err);
  if (message.includes('EOF')) return expr.length + 1;
  const type = /invalid token \((\w+)\)|got: (\w+)/.exec(message);
  try {
    const bad = tokenize(expr).find((t) => t.type === (type?.[1] ?? type?.[2]));
    return bad ? bad.start + 1 : expr.length;
  } catch {
    const ch = /unknown character: (.)/.exec(message)?.[1];
    return ch ? expr.indexOf(ch) + 1 : expr.length;
  }
}
export function query(input: string, expr: string) {
  if (!expr?.trim() || expr.length > 500 || expr.split(/[[(|{]/).length > 65)
    throw Error('请输入 1 至 500 字符的表达式，最多 64 个分组或管道。');
  if (input.length > 1000000) throw Error('请缩小到 100 万字符内。');
  // Discard the native parser error so snippets of user data never leave the worker.
  let data: unknown;
  try {
    data = JSON.parse(input);
  } catch {
    throw Error('JSON 语法错误，请检查引号和分隔符。');
  }
  checkNumbers(input);
  for (const lit of expr.matchAll(/\x60([^\x60]+)\x60/g)) checkNumbers(lit[1]);
  let ast;
  try {
    ast = compile(expr);
  } catch (e) {
    throw Error('表达式语法错误，请检查第 ' + syntaxColumn(expr, e) + ' 列附近。');
  }
  let result: unknown;
  try {
    result = search(data, ast);
  } catch {
    throw Error('表达式执行失败，请检查函数名、参数类型和排序字段。');
  }
  // JMESPath functions can produce unsafe numbers even from quoted IDs or
  // individually safe inputs. Validate every projected value before export.
  const out = JSON.stringify(result, (_key, value) => {
    if (typeof value === 'number' &&
      (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value))))
      throw Error('查询结果的数字精度超出安全范围，请保留编号字符串或缩小计算范围。');
    return value;
  }, 2);
  if (out === undefined || out.length > 1500000) throw Error('结果无法完整导出，请缩小范围。');
  return {
    summary: Array.isArray(result)
      ? '匹配 ' + result.length + ' 条'
      : result === null
        ? '返回 null · 可能缺少对应字段'
        : '已返回单个值',
    preview: JSON.stringify(Array.isArray(result) ? result.slice(0, 20) : result, null, 2).slice(0, 5000),
    message: '预览最多 20 条、5000 字符，完整结果可另存为 JSON。',
    export: out,
  };
}
register(['json-query'], ({ input, options }) => JSON.stringify(query(input, options.expression)));
