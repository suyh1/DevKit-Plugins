export type Size = { name: string; before: number; after: number; delta: number };
type Rectangle = { x: number; y: number; w: number; h: number; item: Size };

// Subdivide the longer side proportionally to the sum on either side.
// A removed asset has no area. It remains available in the record list.
export function treemap(items: Size[], width: number, height: number) {
  const list = items.filter((item) => item.after > 0).sort((a, b) => b.after - a.after);
  const boxes: Rectangle[] = [];
  const sums = [0];
  for (const item of list) sums.push(sums.at(-1)! + item.after);
  const size = (lo: number, hi: number) => sums[hi] - sums[lo];
  function divide(lo: number, hi: number, x: number, y: number, w: number, h: number) {
    if (hi === lo) return;
    if (hi - lo === 1) {
      boxes.push({ x, y, w, h, item: list[lo] });
      return;
    }
    const total = size(lo, hi);
    let middle = lo + 1;
    while (middle + 1 < hi && Math.abs(total / 2 - size(lo, middle + 1)) < Math.abs(total / 2 - size(lo, middle)))
      middle++;
    const ratio = size(lo, middle) / total;
    const alongX = w >= h;
    divide(lo, middle, x, y, alongX ? w * ratio : w, alongX ? h : h * ratio);
    divide(
      middle,
      hi,
      alongX ? x + w * ratio : x,
      alongX ? y : y + h * ratio,
      alongX ? w * (1 - ratio) : w,
      alongX ? h : h * (1 - ratio),
    );
  }
  divide(0, list.length, 0, 0, width, height);
  return boxes;
}
