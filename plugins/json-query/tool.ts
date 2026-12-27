import { compile, registerFunction, search, tokenize, TYPE_ANY } from '@jmespath-community/jmespath';
import { origins } from './origins';
import { register } from '../../sdk/tool';

// Compare the source decimal value with the shortest JSON round trip. This
// detects loss in exponent notation and subnormals without rejecting 0.1,
// insignificant trailing zeros or a change between plain and exponent form.
function decimalKey(value: string) {
  const [mantissa, exponent] = value.replace(/^-/, '').split(/e/i);
  const digits = mantissa.replace('.', '');
  const first = digits.search(/[1-9]/);
  if (first < 0) return '0';
  let end = digits.length;
  while (digits[end - 1] === '0') end--;
  const fraction = mantissa.includes('.') ? mantissa.length - mantissa.indexOf('.') - 1 : 0;
  return digits.slice(first, end) + 'e' + (Number(exponent ?? 0) - fraction + digits.length - end);
}

class PrecisionError extends Error {}
function checkedNumber(value: string) {
  const number = Number(value);
  if (
    !Number.isFinite(number) ||
    (Number.isInteger(number) && !Number.isSafeInteger(number)) ||
    decimalKey(value) !== decimalKey(String(number))
  )
    throw new PrecisionError('数字精度超出安全范围，请将编号改成字符串或使用保留原文的路径工具。');
  return number;
}

// Only validate strings actually converted by an expression. Quoted IDs in
// unrelated fields remain unchanged. The interpreter lives in this tool's worker.
registerFunction(
  'to_number',
  ([value]) => {
    if (typeof value === 'number') return value;
    if (typeof value !== 'string' || !/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(value))
      return null;
    return checkedNumber(value);
  },
  [{ types: [TYPE_ANY] }],
  { override: true },
);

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
    checkedNumber(v);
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
  checkNumbers(input);
  let data: unknown;
  try {
    data = JSON.parse(input);
  } catch {
    throw Error('JSON 语法错误，请检查引号和分隔符。');
  }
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
  } catch (error) {
    if (error instanceof PrecisionError) throw error;
    throw Error('表达式执行失败，请检查函数名、参数类型和排序字段。');
  }
  // JMESPath functions can produce unsafe numbers even from quoted IDs or
  // individually safe inputs. Validate every projected value before export.
  const out = JSON.stringify(
    result,
    (_key, value) => {
      if (
        typeof value === 'number' &&
        (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value)))
      )
        throw Error('查询结果的数字精度超出安全范围，请保留编号字符串或缩小计算范围。');
      return value;
    },
    2,
  );
  if (out === undefined || out.length > 1500000) throw Error('结果无法完整导出，请缩小范围。');
  return {
    summary: Array.isArray(result)
      ? '匹配 ' + result.length + ' 条'
      : result === null
        ? '返回 null · 可能缺少对应字段'
        : '已返回单个值',
    preview: (Array.isArray(result) && result.length>20 ? JSON.stringify(result.slice(0,20),null,2) : out).slice(0,5000),
    message: '预览最多 20 条、5000 字符，完整结果可另存为 JSON。',
    origins: origins(input,data,result,ast),
    export: out,
  };
}
register(['json-query'], ({ input, options }) => JSON.stringify(query(input, options.expression)));
