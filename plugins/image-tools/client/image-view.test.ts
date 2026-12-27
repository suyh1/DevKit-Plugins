import { expect, it } from 'vitest';
import { iconLinks, iconManifest, iconFilename, faviconSizes } from '../sizes';
import { fitSize, bytes, version, pixelStats, validCopy, displayedSize } from './image-view';

it('keeps both comparison layers at the same integer display dimensions', () => {
  const size = { width: 360, height: 360 },
    limit = { width: 920, height: 628 };
  expect(fitSize(size, limit, 0)).toEqual({ width: 628, height: 628 });
  expect(fitSize(size, limit, 100)).toEqual(size);
  expect(fitSize({ width: 1, height: 500 }, { width: 120, height: 56 }, 0)).toEqual({ width: 1, height: 56 });
  expect(fitSize({ width: 1280, height: 720 }, limit, 25)).toEqual({ width: 320, height: 180 });
});

it('relates each selected variant to the master, including larger and lossless output', () => {
  expect(bytes(5506)).toBe('5,506 B');
  expect(version('quality-80.webp', 18119, 5506)).toEqual({
    title: '质量 80',
    ratio: 5506 / 18119,
    saving: '减少 69.6%',
  });
  expect(version('quality-90.jpeg', 400, 485).saving).toBe('增加 21.3%');
  expect(version('lossless.png', 500, 500)).toEqual({ title: 'lossless.png', ratio: 1, saving: '未变化' });
});

it.each([0, 125030, 129600])('accounts for all displayed pixels with %i differences', (count) => {
  const result = pixelStats(360, 360, count);
  expect(result.same + count).toBe(129600);
  expect(result.total).toBe(129600);
  expect(result.text).toContain('不同像素：' + count);
  expect(result.text).toContain('相同像素：' + result.same);
  expect(result.percent).toBeCloseTo(count / 1296);
});

it('keeps the original ZIP paths and distinguishes basic and expanded HTML', () => {
  const name = '季报 "2026" · 运营中心';
  const info = JSON.parse(iconManifest(name));
  expect(JSON.parse(iconManifest('')).name).toBe('应用');
  expect(info.name).toBe(name);
  expect(info.icons).toEqual(
    [192, 512].map((size) => ({ src: 'icon-' + size + '.png', sizes: size + 'x' + size, type: 'image/png' })),
  );
  expect(faviconSizes).toEqual([16, 32, 48, 180, 192, 512]);
  const paths = new Set(['favicon.ico', 'site.webmanifest', ...faviconSizes.map(iconFilename)]);
  expect(iconLinks()).toBe(
    '<link rel="icon" href="favicon.ico">\n<link rel="apple-touch-icon" href="icon-180.png">\n<link rel="manifest" href="site.webmanifest">',
  );
  const links = Array.from(iconLinks(true).matchAll(/href="([^"]+)"/g), (m) => m[1]);
  expect(links).toHaveLength(6);
  for (const file of links) expect(paths.has(file)).toBe(true);
});

it.each([1, 2, 3, 4, 5, 6, 7, 8])('independently checks the copy after applying orientation %i', (orientation) => {
  const original = { width: 480, height: 360, orientation, tags: ['EXIF', 'GPS'] };
  const expected = orientation > 4 ? { width: 360, height: 480 } : { width: 480, height: 360 };
  expect(displayedSize(original)).toEqual(expected);
  const copy = { ...expected, tags: [], orientation: 1 };
  expect(validCopy(original, copy)).toBe(true);
  expect(validCopy(original, { ...copy, tags: ['GPS'] })).toBe(false);
  expect(validCopy(original, { ...copy, orientation: 3 })).toBe(false);
  expect(validCopy(original, { ...copy, height: 222 })).toBe(false);
});
