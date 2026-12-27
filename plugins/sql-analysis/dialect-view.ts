import { protectedTokens } from './dialect';

// Disclose the worker-generated notice header separately. Keep the input
// and export verbatim, including user-authored comments in the SQL body.
function codeLines(text: string, mysql: boolean) {
  return text.replace(protectedTokens(mysql), (value) => value.replace(/[^\n]/g, ' ')).split(/\r?\n/);
}

function review(note: string): [string, RegExp, RegExp] {
  if (note.startsWith('已移除表级')) return ['核对表注释', /\bCOMMENT\b/i, /(?!)/];
  if (/AUTO_INCREMENT|IDENTITY|自增|SERIAL/i.test(note))
    return [
      '核对自增列',
      /\b(?:AUTO_INCREMENT|SERIAL|IDENTITY|BIGSERIAL)\b/i,
      /\b(?:IDENTITY|AUTOINCREMENT|AUTO_INCREMENT|SERIAL)\b/i,
    ];
  if (/大小写|标识符/.test(note))
    return ['核对标识符', /[\x60"]|\bCREATE\b|\bFROM\b/i, /[\x60"]|\bCREATE\b|\bFROM\b/i];
  if (/GROUP_CONCAT/i.test(note))
    return ['核对聚合函数', /\bGROUP_CONCAT\b/i, /\b(?:LISTAGG|STRING_AGG|GROUP_CONCAT)\b/i];
  if (/LIMIT/i.test(note)) return ['核对分页', /\bLIMIT\b/i, /\b(?:OFFSET|FETCH)\b/i];
  if (/UNSIGNED/i.test(note)) return ['核对取值范围', /\bUNSIGNED\b/i, /(?!)/];
  if (/COMMENT/i.test(note)) return ['核对表注释', /\bCOMMENT\b/i, /(?!)/];
  return ['人工核对', /\S/, /\S/];
}
export function dialectPreview(input: string, output: string) {
  const split = output.startsWith('-- 方言转换：') ? output.indexOf('\n\n') : -1;
  const body = split < 0 ? output : output.slice(split + 2);
  const mysql = output.startsWith('-- 方言转换：MYSQL →');
  const old = codeLines(input, mysql),
    next = codeLines(body, mysql);
  const shift =
    Math.max(
      0,
      input.split(/\r?\n/).findIndex((line) => line.trim()),
    ) -
    Math.max(
      0,
      body.split(/\r?\n/).findIndex((line) => line.trim()),
    );
  const notes =
    split < 0
      ? []
      : output
          .slice(0, split)
          .split('\n')
          .filter((line) => line.startsWith('-- [检查] '))
          .map((line) => line.slice(8));
  const checks = [...new Set(notes)].map((note, index) => {
    const [title, a, b] = review(note);
    const before =
      Math.max(
        0,
        old.findIndex((line) => a.test(line)),
      ) + 1;
    const result = next.findIndex((line) => b.test(line));
    const after = result >= 0 ? result + 1 : Math.min(next.length, Math.max(1, before - shift));
    // Old exports may contain a success notice even with unresolved columns.
    const identity = note.startsWith('AUTO_INCREMENT 已转为') || note.startsWith('目标 SQL 仍含 AUTO_INCREMENT');
    const remaining = identity ? next.findIndex((line) => /\bAUTO_INCREMENT\b/i.test(line)) : -1;
    return {
      index,
      title,
      note: remaining >= 0 ? '目标 SQL 仍含 AUTO_INCREMENT，请人工核对自增定义和实例版本。' : note,
      before: remaining >= 0 ? Math.min(old.length, remaining + 1 + shift) : before,
      after: remaining >= 0 ? remaining + 1 : after,
    };
  });
  return { body, checks, shift };
}
