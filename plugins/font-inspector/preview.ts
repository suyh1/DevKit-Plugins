export type Range = [number, number];
export type FontDetails = { ranges?: Range[] };
export const scale = {
  8: [14, 18, 24, 28, 36, 42, 52, 62],
  6: [14, 18, 28, 36, 52, 62],
  4: [14, 28, 42, 62],
};
export const example = 'DevKit 开发工具 012345 Aa';

// Underline only omissions that a complete Unicode cmap can establish.
// A covered range alone does not prove the glyph is usable or rendered.
export function sampleRuns(input: string, ranges?: Range[]) {
  const chars = Array.from(input.slice(0, 512)).slice(0, 256);
  function missing(char: string) {
    if (!ranges?.length || /[\s\p{Mark}\p{Default_Ignorable_Code_Point}]/u.test(char)) return false;
    const cp = char.codePointAt(0)!;
    let lo = 0,
      hi = ranges.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (ranges[mid][0] <= cp) lo = mid + 1;
      else hi = mid;
    }
    return !lo || cp > ranges[lo - 1][1];
  }
  const runs: { text: string; fallback: boolean }[] = [];
  for (const char of chars) {
    const fallback = missing(char);
    const previous = runs.at(-1);
    if (previous?.fallback === fallback) previous.text += char;
    else runs.push({ text: char, fallback });
  }
  return { runs, count: chars.length, limited: chars.join('').length < input.length };
}
