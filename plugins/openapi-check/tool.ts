import { LineCounter, isAlias, isMap, isSeq, parseDocument, type Node } from 'yaml';
import { register } from '../../sdk/tool';
type Obj = Record<string, unknown>;
type Issue = {
  ruleId: string;
  severity: string;
  pointer: string;
  line: number;
  reason: string;
  fixHint: string;
};
const object = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const escape = (s: string) => s.replaceAll('~', '~0').replaceAll('/', '~1');
const methods = new Set(['get', 'put', 'post', 'delete', 'patch', 'options', 'head', 'trace']);
const message = '只核对本页列出的规则。外部引用不下载，YAML 别名和自定义标签不展开。';
export function inspect(source: string, team = true) {
  if (source.length > 1_000_000) throw Error('规范超过 100 万字符，请拆分后重试。');
  const lines = new LineCounter();
  const doc = parseDocument(source, {
    lineCounter: lines,
    prettyErrors: false,
    strict: true,
    uniqueKeys: true,
    stringKeys: true,
  });
  const issue = doc.errors[0] ?? doc.warnings[0];
  if (issue)
    throw Error('第 ' + lines.linePos(issue.pos[0]).line + ' 行无法解析，请检查语法、重复键和标签。');
  const positions = new Map<string, number>();
  function walk(n: Node | null, path: string, depth: number) {
    if (depth > 64 || path.length > 2048 || positions.size >= 45000)
      throw Error('超过 64 层、路径长度或 45000 节点限制。');
    if (isAlias(n)) throw Error('不支持 YAML 别名，请先展开。');
    if (isMap(n))
      for (const pair of n.items) {
        const key = pair.key as Node & { value: string };
        if (!key || typeof key.value !== 'string') throw Error('字段名必须是字符串。');
        const p = path + '/' + escape(key.value);
        positions.set(p, lines.linePos(key.range?.[0] ?? 0).line);
        walk(pair.value as Node | null, p, depth + 1);
      }
    if (isSeq(n))
      n.items.forEach((v, i) => {
        positions.set(path + '/' + i, lines.linePos((v as Node)?.range?.[0] ?? 0).line);
        walk(v as Node | null, path + '/' + i, depth + 1);
      });
  }
  walk(doc.contents, '', 0);
  const root = doc.toJS({ maxAliasCount: 0 }) as Obj;
  if (!object(root) || typeof root.openapi !== 'string' || !/^3\.[01]\.\d+$/.test(root.openapi))
    throw Error('需要 OpenAPI 3.0.x 或 3.1.x 文档。');
  const v31 = root.openapi.startsWith('3.1.');
  const diagnostics: Issue[] = [];
  const ids = new Set<string>();
  let checks = 0, omitted=0, diagnosticSize=0;
  function emit(ruleId: string, pointer: string, reason: string, fixHint: string, severity = '规范错误') {
    const size=pointer.length+reason.length+fixHint.length+ruleId.length;
    if(omitted || diagnostics.length>=2000 || diagnosticSize+size>600000){omitted++;return;}
    diagnosticSize+=size;
    diagnostics.push({ ruleId, severity, pointer, line: positions.get(pointer) ?? 1, reason, fixHint });
  }
  const refs=new Map<string,unknown>();
  function deref(v:unknown):unknown{
    if(typeof v!=='string'||!v.startsWith('#'))return;
    if(!refs.has(v))refs.set(v,readPointer(v));
    return refs.get(v);
  }
  function readPointer(v: unknown): unknown {
    if (typeof v !== 'string' || !v.startsWith('#')) return;
    let s: string;
    try {
      s = decodeURIComponent(v.slice(1));
    } catch {
      return;
    }
    if (!s) return root;
    if (!s.startsWith('/') || /~(?![01])/.test(s)) return;
    let result: unknown = root;
    for (const key of s
      .slice(1)
      .split('/')
      .map((a) => a.replaceAll('~1', '/').replaceAll('~0', '~'))) {
      if (
        !result ||
        typeof result !== 'object' ||
        !Object.hasOwn(result, key) ||
        (Array.isArray(result) && !/^(?:0|[1-9]\d*)$/.test(key))
      )
        return;
      result = (result as Obj)[key];
    }
    return result;
  }
  function resolve(val: unknown, at: string) {
    const seen = new Set();
    while (object(val) && '$ref' in val) {
      if (seen.has(val) || seen.size > 32) {
        emit('REF004', at, '无法展开循环引用或引用链过长', '检查具体参数或响应定义', '未核实');
        return;
      }
      seen.add(val);
      val = deref(val.$ref);
    }
    return object(val) ? val : undefined;
  }
  // Keys in a named map are user-defined. A schema property called "example",
  // "default" or even "$ref" still contains a schema, not a literal payload.
  const namedMaps = new Set([
    'properties', 'patternProperties', '$defs', 'definitions', 'dependentSchemas',
    'schemas', 'responses', 'parameters', 'examples', 'requestBodies', 'headers',
    'securitySchemes', 'links', 'callbacks', 'pathItems', 'webhooks', 'paths', 'content', 'encoding',
  ]);
  const literals = new Set(['example', 'value', 'default', 'enum', 'const']);
  function checkRefs(v: unknown, p: string, named = false) {
    if (!v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      const path = p + '/' + escape(k);
      if (named) {
        checkRefs(x, path);
      } else if (k === '$ref') {
        if (typeof x !== 'string' || !x) emit('REF001', path, '引用值无效', '填写本地 JSON 指针');
        else if (!x.startsWith('#') || (v31 && /^#[^/]/.test(x)))
          emit('REF002', path, '外部引用或锚点未展开', '请单独核实依赖', '未核实');
        else if (deref(x) === undefined) emit('REF003', path, '找不到本地引用目标', '修正路径和转义');
      } else if (!literals.has(k) && !(k === 'examples' && Array.isArray(x))) {
        checkRefs(x, path, namedMaps.has(k) && object(x));
      }
    }
  }
  checkRefs(root, '');
  if (!object(root.paths) && (!v31 || (!root.components && !root.webhooks)))
    emit('PATH001', '', '缺少路径定义', v31 ? '提供 paths、components 或 webhooks' : '添加 paths 对象');
  for (const [template, pathItem] of Object.entries(object(root.paths) ? root.paths : {})) {
    if (!template.startsWith('/')) continue;
    const base = '/paths/' + escape(template);
    const item = resolve(pathItem, base);
    if (!item) continue;
    for (const [method, op] of Object.entries(item)) {
      if (!methods.has(method) || !object(op)) continue;
      const path = base + '/' + method;
      if (typeof op.operationId === 'string' && op.operationId) {
        if (ids.has(op.operationId))
          emit('OP001', path + '/operationId', '操作 ID 重复', '为此操作指定唯一标识');
        ids.add(op.operationId);
      } else if (team) emit('OP002', path, '缺少操作 ID', '为生成客户端添加唯一标识', '团队建议');
      const tokens = new Set(Array.from(template.matchAll(/\{([^{}]+)\}/g), (m) => m[1]));
      let unknown = false;
      const params = new Map<string, [Obj, string]>();
      for (const [list, where] of [
        [item.parameters, base],
        [op.parameters, path],
      ] as const) {
        if (!Array.isArray(list)) continue;
        for (const [i, entry] of list.entries()) {
          if (++checks > 60000) throw Error('参数检查超过限额。');
          const loc = where + '/parameters/' + i;
          const param = resolve(entry, loc);
          if (!param) {
            unknown = true;
            continue;
          }
          if (param.in === 'path') params.set(String(param.name), [param, loc]);
        }
      }
      for (const [name, [param, loc]] of params) {
        if (!tokens.delete(name)) emit('PATH003', loc, '参数不在路径模板中', '核对名称与大小写');
        if (param.required !== true) emit('PATH004', loc, '路径参数必须必填', '将 required 设为 true');
      }
      for (const name of tokens)
        emit(
          'PATH002',
          path,
          '路径参数 ' + name + ' 未匹配',
          '核对继承参数和操作参数',
          unknown ? '未核实' : '规范错误',
        );
      if (!object(op.responses) || !Object.keys(op.responses).length)
        emit('RESP001', path, '未定义响应', '添加响应及说明');
      else
        for (const [code, val] of Object.entries(op.responses)) {
          if (code.startsWith('x-')) continue;
          const loc = path + '/responses/' + escape(code);
          const response = resolve(val, loc);
          if (response && (typeof response.description !== 'string' || !response.description.trim()))
            emit('RESP002', loc, '响应缺少说明', '填写非空 description');
        }
    }
  }
  const counts = ['规范错误', '团队建议', '未核实']
    .map((k) => k + ' ' + diagnostics.filter((d) => d.severity === k).length)
    .join(' · ');
  return {
    summary: root.openapi + ' · ' + counts,
    message: omitted ? message+' 已保留前 '+diagnostics.length+' 条，另有 '+omitted+' 条未展示或导出，请分段核对。' : message,
    columns: ['严重度', '规则', '行号', '路径', '原因', '修改建议'],
    lineColumn: 2,
    rows: diagnostics.map((d) => [d.severity, d.ruleId, d.line, d.pointer, d.reason, d.fixHint]),
    export: JSON.stringify({ openapi: root.openapi, ruleVersion: '1.0', team, ...(omitted?{omitted}:{}), diagnostics }, null, 2),
  };
}
register(['openapi-check'], ({ input, options }) => JSON.stringify(inspect(input, options.rules !== 'spec')));
