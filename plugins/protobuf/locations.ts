import type { Opt } from '../../sdk/tool';

export function changePayload(previous: Opt, key: string, next: string, result?: string) {
  if (key !== 'mode' || previous.mode === next) return;
  const from = previous.mode || 'diff';
  const inverse = (from === 'encode' && next === 'decode') || (from === 'decode' && next === 'encode');
  return {
    ['draft-' + from]: previous.target,
    ['draft-' + next]: '',
    target: previous['draft-' + next] || (inverse && result) || '',
    targetFileName: '',
    targetEncoding: '',
  };
}

type Span = { line: number; from: number; to: number };
type Message = {
  full: string;
  declaration: Span;
  fields: Map<number, Span>;
  reserved: { first: number; last: number; span: Span }[];
};

// Location index only. Compatibility and field descriptions come exclusively
// from the worker's report. Index normalized offsets as used by CodeMirror.
export function declarations(input: string) {
  const text = input.replace(/\r\n?/g, '\n');
  const messages = new Map<string, Message>();
  const context: (Message | undefined)[] = [];
  let prefix = '',
    line = 1,
    start = 0;
  const statement: string[] = [];
  const tokens = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\n|\w+|[^\s]/g;
  for (const token of text.matchAll(tokens)) {
    const part = token[0];
    if (part === '\n' || part[0] === '/') {
      if (part === '\n') line++;
      else if (part[1] === '*') line += (part.match(/\n/g) ?? []).length;
      continue;
    }
    const pos = token.index;
    if (!statement.length) start = pos;
    const parent = context.at(-1);
    if (part === '}') {
      context.pop();
      statement.length = 0;
      continue;
    }
    if (part !== '{' && part !== ';') {
      statement.push(part);
      continue;
    }
    const [kind, name] = statement;
    const span = { line, from: start, to: pos + 1 };
    if (part === '{') {
      if (kind === 'message' && name) {
        const full = (parent?.full ?? prefix) + '.' + name;
        const message = { full, declaration: span, fields: new Map(), reserved: [] };
        messages.set(full, message);
        context.push(message);
      } else context.push(kind === 'oneof' ? parent : undefined);
    } else if (kind === 'package') prefix = '.' + statement.slice(1).join('');
    else if (parent && kind === 'reserved') {
      for (const range of statement.slice(1).join('').split(',')) {
        const m = /^(\d+)(?:to(\d+|max))?$/.exec(range);
        if (m) parent.reserved.push({ first: +m[1], last: m[2] === 'max' ? Infinity : +(m[2] || m[1]), span });
      }
    } else if (parent && kind !== 'option') {
      const at = statement.indexOf('=');
      if (at > 1 && /^\d+$/.test(statement[at + 1])) parent.fields.set(+statement[at + 1], span);
    }
    statement.length = 0;
  }
  return (full: string, id: string) => {
    const message = messages.get(full);
    if (!message) return;
    if (!id) return message.declaration;
    return message.fields.get(+id) ?? message.reserved.find((r) => r.first <= +id && +id <= r.last)?.span;
  };
}

export function changeList(rows: string[][]) {
  const groups = new Map<string, Change[]>();
  type Change = {
    index: number;
    full: string;
    num: string;
    before: string;
    after: string;
    reason: string;
    conclusion: string;
    reserved: boolean;
  };
  rows.forEach(([full, num, before, after, reason], index) => {
    const reserved = reason.includes('已保留编号');
    const conclusion = reserved
      ? '已保留编号'
      : reason.includes('未保留')
        ? '编号未保留'
        : reason.includes('类型变化')
          ? '类型变化'
          : reason.split(/[（、]/)[0];
    const list = groups.get(full) ?? [];
    list.push({
      full,
      num,
      before,
      after: reserved ? 'reserved ' + num : after,
      reason,
      conclusion,
      reserved,
      index,
    });
    groups.set(full, list);
  });
  return groups;
}
