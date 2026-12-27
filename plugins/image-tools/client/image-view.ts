export type Dimensions = { width: number; height: number };
export function bytes(n: number) {
  return n.toLocaleString('zh-CN') + ' B';
}
export function version(name: string, original: number, current: number) {
  const match = /^quality-(\d+)\.[^.]+$/i.exec(name);
  const change = original ? (100 * (current - original)) / original : 0;
  return {
    title: match ? '质量 ' + match[1] : name,
    ratio: original ? current / original : 0,
    saving: !original
      ? ''
      : change === 0
        ? '未变化'
        : (change > 0 ? '增加 ' : '减少 ') + Math.abs(change).toFixed(1) + '%',
  };
}
export function dimensions({ width, height }: Dimensions) {
  return width + ' × ' + height;
}
export function fitSize(size: Dimensions, limit: Dimensions, zoom: number) {
  const factor = zoom > 0 ? zoom / 100 : Math.min(limit.width / size.width, limit.height / size.height);
  return {
    width: Math.max(1, Math.round(size.width * factor)),
    height: Math.max(1, Math.round(size.height * factor)),
  };
}
export function pixelStats(width: number, height: number, different: number) {
  const total = width * height;
  const same = total - different;
  const percent = (100 * different) / total;
  const text = [
    '图像尺寸：' + dimensions({ width, height }),
    '不同像素：' + different,
    '相同像素：' + same,
    '差异占比：' + percent.toFixed(4) + '%',
  ].join('\n');
  return { same, total, percent, text };
}

type Inspection = Dimensions & { orientation: number; tags: string[] };
export function displayedSize({ orientation, width, height }: Inspection) {
  return orientation > 4 ? { width: height, height: width } : { width, height };
}
export function validCopy(original: Inspection, copy: Inspection) {
  const expected = displayedSize(original);
  return (
    copy.orientation === 1 && !copy.tags.length && copy.width === expected.width && copy.height === expected.height
  );
}
