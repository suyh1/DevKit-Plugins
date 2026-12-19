import {
  buildASTSchema,
  parse,
  validate,
  validateSchema,
  Kind,
  Source, Lexer, TokenKind,
  visit,
  GraphQLError,
  type DocumentNode,
} from 'graphql';
import { register } from '../../sdk/tool';
export function check(doc: string, sdl = '', operation = '') {
  const rows: (string | number)[][] = [];
  function error(e: unknown, name: string, code: string) {
    if (!(e instanceof Error)) throw e;
    const loc =
      e instanceof GraphQLError
        ? e.locations?.[0]
        : { line: Number(/(\d+):\d+/.exec(e.message)?.[1] || 0), column: 0 };
    rows.push([name, code, loc?.line ?? 0, loc?.column ?? 0, e.message.slice(0, 400)]);
  }
  function read(text: string, label: string) {
    if (text.length > 300000) throw Error('每份文档最多 30 万字符。');
    const source=new Source(text,label);
    // Bound nesting before the recursive parser. Lexer skips comments and quoted braces.
    const lexer=new Lexer(source);
    let nesting=0,tokens=0;
    for(let token=lexer.advance();token.kind!==TokenKind.EOF;token=lexer.advance()){
      if(++tokens>16000)throw Error('文档最多 16000 个令牌。');
      if(token.kind==='{'||token.kind==='('||token.kind==='['){
        if(++nesting>96)throw Error('嵌套或片段过多。');
      } else if(token.kind==='}'||token.kind===')'||token.kind===']')nesting--;
    }
    const content = parse(source, { maxTokens: 16000 });
    let depth = 0,
      count = 0;
    visit(content, {
      enter(node) {
        if (++depth > 96 || (node.kind === Kind.FRAGMENT_DEFINITION && ++count > 200))
          throw Error('嵌套或片段过多。');
      },
      leave() {
        depth--;
      },
    });
    return content;
  }
  function selected(document: DocumentNode) {
    if (!operation.trim()) return document;
    const ops = document.definitions.filter(
      (d) => d.kind === Kind.OPERATION_DEFINITION && d.name?.value === operation.trim(),
    );
    if (ops.length !== 1) throw Error('找不到唯一的已选操作。');
    const wanted = new Set<string>();
    const fragments = document.definitions.filter((d) => d.kind === Kind.FRAGMENT_DEFINITION);
    const byName = new Map<string,typeof fragments>();
    for(const f of fragments){
      const group=byName.get(f.name.value)??[];
      group.push(f);
      byName.set(f.name.value,group);
    }
    const pending = ops.slice();
    while (pending.length) {
      visit(pending.pop()!, {
        FragmentSpread(node) {
          const name = node.name.value;
          if (!wanted.has(name)) {
            wanted.add(name);
            pending.push(...(byName.get(name)??[]));
          }
        },
      });
    }
    return { ...document, definitions: [...ops, ...fragments.filter((f) => wanted.has(f.name.value))] };
  }
  let query: DocumentNode | undefined;
  try {
    query = selected(read(doc, '操作'));
  } catch (e) {
    error(e, '操作', '文档解析');
  }
  if (sdl.trim()) {
    try {
      const schema = buildASTSchema(read(sdl, 'SDL'));
      const invalid = validateSchema(schema);
      for (const e of invalid.slice(0, 100)) error(e, 'SDL', '类型构建');
      if (query && !invalid.length)
        for (const e of validate(schema, query, undefined, { maxErrors: 99 })) error(e, '操作', '操作验证');
    } catch (e) {
      error(e, 'SDL', '类型构建');
    }
  }
  return {
    summary: rows.length
      ? '发现 ' + rows.length + ' 项诊断'
      : sdl.trim()
        ? '操作与本地类型定义匹配'
        : '仅语法检查通过，未验证类型',
    columns: ['文档', '阶段', '行', '列', '原因'],
    rows,
    lineColumn: 2,
    secondaryName: 'SDL',
  };
}
register(['graphql-check'], ({ input, options }) =>
  JSON.stringify(check(input, options.target, options.operation)),
);
