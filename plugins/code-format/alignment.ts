export type Part = { n: number; text: string };
export type Change = { before?: Part; after?: Part; reason: string };

function lines(source: string) {
  if (!source) return [];
  // Prettier appends a terminator. Do not display it as an extra changed line.
  return source.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n');
}
function explain(a?: Part, b?: Part) {
  if (!a) return '另起一行';
  if (!b) return '合并或移除原行';
  const x = a.text,
    y = b.text,
    changes = [];
  if (/['"]/.test(x) && /['"]/.test(y) && x.match(/['"]/g)?.[0] !== y.match(/['"]/g)?.[0]) changes.push('引号');
  if (x.match(/^\s*/)?.[0] !== y.match(/^\s*/)?.[0]) changes.push('缩进');
  if (x.trimEnd().endsWith(';') !== y.trimEnd().endsWith(';')) changes.push('行末分号');
  if (x.replace(/\S/g, '') !== y.replace(/\S/g, '')) changes.push('空白');
  return changes.length ? '调整' + changes.join('与') : '调整排版';
}
function anchor(line: string) {
  // Ignore formatting punctuation only for locating nearby corresponding
  // lines. Always compare and display the exact strings below.
  return line.replace(/[\s,;'"]/g, '');
}
export function alignment(input: string, output: string) {
  const before = lines(input),
    after = lines(output);
  const keys1 = before.map(anchor),
    keys2 = after.map(anchor);
  let i = 0,
    j = 0;
  const changes: Change[] = [];
  const takeLeft = (): Part => ({ text: before[i], n: ++i });
  const takeRight = (): Part => ({ text: after[j], n: ++j });
  function mark(a?: Part, b?: Part) {
    if (a?.text !== b?.text) changes.push({ before: a, after: b, reason: explain(a, b) });
  }
  while (i < before.length || j < after.length) {
    if (i === before.length) {
      mark(undefined, takeRight());
      continue;
    }
    if (j === after.length) {
      mark(takeLeft());
      continue;
    }
    if (keys1[i] !== keys2[j]) {
      // Bounded look-ahead lets an inserted line realign the next statement
      // without a quadratic matrix for a 200,000-character input.
      let left = 0,
        right = 0;
      for (let d = 1; d <= 16; d++) {
        if (keys1[i] && keys1[i] === keys2[j + d]) {
          right = d;
          break;
        }
        if (keys2[j] && keys1[i + d] === keys2[j]) {
          left = d;
          break;
        }
      }
      if (left || right) {
        while (left-- > 0) mark(takeLeft());
        while (right-- > 0) mark(undefined, takeRight());
        continue;
      }
    }
    mark(takeLeft(), takeRight());
  }
  return { before: before.length, after: after.length, changes };
}
