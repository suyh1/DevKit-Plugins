export const icoSizes = [16, 32, 48] as const;
export const manifestSizes = [192, 512] as const;
export const touchSize = 180;
export const faviconSizes = [...icoSizes, touchSize, ...manifestSizes] as const;
export type IconSize = (typeof faviconSizes)[number];
export type IconDetails = { icons: Partial<Record<IconSize, Blob>> };

export const iconFilename = (size: IconSize) => 'icon-' + size + '.png';

export function iconManifest(name?: string) {
  return JSON.stringify(
    {
      name: name || '应用',
      icons: manifestSizes.map((n) => ({ src: iconFilename(n), sizes: n + 'x' + n, type: 'image/png' })),
    },
    null,
    2,
  );
}

// links.html retains the original three entries. The optional expanded snippet
// points to the same exported PNGs when a page also wants explicit sizes.
export function iconLinks(expanded = false) {
  return [
    '<link rel="icon" href="favicon.ico">',
    ...(expanded
      ? icoSizes.map((n) => '<link rel="icon" sizes="' + n + 'x' + n + '" href="' + iconFilename(n) + '">')
      : []),
    '<link rel="apple-touch-icon" href="' + iconFilename(touchSize) + '">',
    '<link rel="manifest" href="site.webmanifest">',
  ].join('\n');
}
