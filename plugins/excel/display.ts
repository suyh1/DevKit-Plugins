/** Presentation metadata only. Cell values in the CSV are never reformatted. */
export interface SheetInfo {
  name: string;
  state: string;
  rows: number;
  columns: number;
  formulas: number;
  merges: number;
  firstIsHeader: boolean;
}
export interface WorkbookInfo {
  sheets: SheetInfo[];
  selected: string;
  ranges: string[];
  decimalPlaces: [number, number][];
}
export const kinds = ['全部变化', '工作表', '常量', '公式', '缓存', '缓存未知', '合并区域'] as const;
export type ComparisonInfo = {
  counts: Record<string, number>;
  hidden: string[];
  rows: number;
  decimals: number[];
};

// Only pad a simple fixed-point mask. Never coerce dates, strings, percentages,
// scientific or locale-specific formats to numbers.
export function decimalDigits(format?: string) {
  return (
    /^0(?:,##0)?\.(0{1,14})$|^#,##0\.(0{1,14})$/
      .exec(format ?? '')
      ?.slice(1)
      .find(Boolean)?.length ?? 0
  );
}
const number = /^(-?)(\d+)(?:\.(\d+))?$/;
export function fixed(value: string, digits = 0) {
  const match = number.exec(value);
  if (!match || digits <= 0) return value;
  const places = match[3] ?? '';
  return match[1] + match[2] + '.' + places.padEnd(digits, '0');
}

export function delta(before: string, after: string, places = 0) {
  const a = number.exec(before),
    b = number.exec(after);
  if (!a || !b || a[0].length + b[0].length > 100) return;
  const scale = Math.max(places, a[3]?.length ?? 0, b[3]?.length ?? 0);
  const units = (m: RegExpExecArray) => BigInt(m[1] + m[2] + (m[3] ?? '').padEnd(scale, '0'));
  const value = units(b) - units(a);
  const text = (value < 0n ? -value : value).toString().padStart(scale + 1, '0');
  const result =
    (value > 0n ? '+' : value < 0n ? '-' : '') + (scale ? text.slice(0, -scale) + '.' + text.slice(-scale) : text);
  return { result, sign: value > 0n ? 'up' : value < 0n ? 'down' : 'same' };
}
