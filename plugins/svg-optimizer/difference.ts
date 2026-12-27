import { svgBox, svgTags, type Box, type SvgTag } from '../../tool-ui/vector';

type Point = { line: number; offset: number };
export type Change = {
  name: string;
  from: Point;
  to: Point;
  before?: string;
  after?: string;
};
export type Comparison = {
  original: number;
  optimized: number;
  box?: Box;
  viewport?: string;
  changes: Change[];
  count: number;
  complete: boolean;
};

function location(tag: SvgTag, name: string) {
  return tag.locations.get(name) ?? { line: tag.line, offset: tag.offset };
}

// This preset can reorder attributes but preserves element order. Stop on
// structural differences rather than matching unrelated elements by position.
export function compareSvg(input: string, output: string): Comparison {
  const previous = svgTags(input),
    next = svgTags(output);
  const first = previous.next().value as SvgTag | undefined;
  const changes: Change[] = [];
  let count = 0,
    complete = true;
  let left = first,
    right = next.next().value as SvgTag | undefined;
  while (left && right) {
    if (left.name !== right.name || left.attrs.get('id') !== right.attrs.get('id')) {
      complete = false;
      break;
    }
    for (const name of new Set([...left.attrs.keys(), ...right.attrs.keys()])) {
      const before = left.attrs.get(name),
        after = right.attrs.get(name);
      if (before === after) continue;
      count++;
      // Keep comparison memory bounded. Both raw documents remain accessible.
      if (changes.length < 5000)
        changes.push({ name, before, after, from: location(left, name), to: location(right, name) });
    }
    left = previous.next().value;
    right = next.next().value;
  }
  const encoder = new TextEncoder();
  return {
    original: encoder.encode(input).length,
    optimized: encoder.encode(output).length,
    box: svgBox(first),
    viewport: first?.attrs.get('viewBox'),
    changes,
    count,
    complete: complete && !left && !right,
  };
}

const labels = new Map([
  ['fill', '填色'],
  ['stroke-width', '线宽'],
  ['stroke', '描边'],
  ['d', '路径'],
  ['opacity', '不透明度'],
]);
export function labelFor({ name, before }: Change) {
  if (name === 'transform') return /^rotate\(/.test(before ?? '') ? '旋转' : '变换';
  return labels.get(name) ?? name;
}

export function changeText(change: Change, after = false) {
  const value = after ? change.after : change.before;
  if (value === undefined) {
    if (!after) return '无此属性';
    if (
      change.name === 'transform' &&
      /^rotate\(\s*[-+]?0+(?:\.0*)?(?:[\s,]+[-.\d]+[\s,]+[-.\d]+)?\s*\)$/.test(change.before ?? '')
    )
      return '移除恒等变换';
    return '移除此属性';
  }
  return change.name === 'fill' || change.name === 'stroke' ? change.name + '="' + value + '"' : value || '""';
}

export function savings({ original, optimized }: Comparison) {
  const n = original - optimized;
  const amount = Math.abs(n).toLocaleString('en-US');
  if (!n) return '大小不变';
  const ratio = original ? ' · ' + ((Math.abs(n) * 100) / original).toFixed(1) + '%' : '';
  return (n > 0 ? '减少 ' : '增加 ') + amount + ' B' + ratio;
}
