// Pixelmatch's red pixels are changes. Grey and AA yellow pixels stay outside the contour.
// Reuse the already exported heatmap. Keep a single scanline across strip boundaries.
export function traceDifference(
  dest: Pick<OffscreenCanvasRenderingContext2D, 'getImageData' | 'putImageData'>,
  width: number,
  height: number,
  strip = Math.max(1, Math.floor(512_000 / width)),
) {
  const above = new Uint8Array(width);
  for (let top = 0; top < height; top += strip) {
    const count = Math.min(strip, height - top);
    const read = Math.min(count + 1, height - top);
    const data = dest.getImageData(0, top, width, read);
    const mask = new Uint8Array(width * read);
    for (let i = 0; i < mask.length; i++) {
      const k = i * 4;
      if (data.data[k] === 255 && data.data[k + 1] === 0 && data.data[k + 2] === 0) mask[i] = 1;
    }
    for (let row = 0; row < count; row++) {
      for (let x = 0; x < width; x++) {
        const i = row * width + x;
        const changed = mask[i];
        const edge =
          changed && (!above[x] || !mask[i + width] || x === 0 || x === width - 1 || !mask[i - 1] || !mask[i + 1]);
        above[x] = changed;
        data.data[4 * i + 3] = edge ? 255 : 0;
      }
    }
    dest.putImageData(data, 0, top, 0, 0, width, count);
  }
}
export type DiffDetails = { width: number; height: number; different: number; edge?: Blob };
