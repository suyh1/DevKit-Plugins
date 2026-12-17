export const formats = ['image/png', 'image/jpeg', 'image/webp'];

export function validateFile(file: File) {
  if (!formats.includes(file.type) || !file.size || file.size > 10_000_000)
    throw Error('请选择 10 MB 以内的 PNG、JPEG 或 WebP 图片。');
}

export function validateSize({ width, height }: { width: number; height: number }) {
  if (width * height > 16_000_000) throw Error('原图超过 1600 万像素，请先缩小图片。');
}

export function drawSample(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 530, 104);
  ctx.fillStyle = '#111';
  ctx.font = 'bold 45px Arial';
  ctx.fillText('ORDER 1234', 24, 68);
}

type Box = { x: number; y: number; w: number; h: number };
// Word coordinates refer to the resized crop, not the full screenshot.
export function originalBox(word: Box, region: Box, original: Box) {
  const sx = original.w / region.w,
    sy = original.h / region.h;
  return { x: original.x + word.x * sx, y: original.y + word.y * sy, w: word.w * sx, h: word.h * sy };
}

export function crop(width: number, height: number, raw = '', shrink = false) {
  const a = raw.trim()
    ? raw.split(/[,，]/).map((x) => (/^\s*\d+\s*$/.test(x) ? Number(x) : NaN))
    : [0, 0, width, height];
  const [x, y, w, h] = a;
  if (
    a.length !== 4 ||
    !a.every(Number.isSafeInteger) ||
    x < 0 ||
    y < 0 ||
    w < 1 ||
    h < 1 ||
    x + w > width ||
    y + h > height ||
    w * h > (shrink ? 16000000 : 5000000)
  )
    throw Error('请检查区域边界。单次最多识别 500 万像素，较大选区可选择自动缩小。');
  return { x, y, w, h };
}

export function screenshotName(now = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    '截图-' +
    now.getFullYear() +
    pad(now.getMonth() + 1) +
    pad(now.getDate()) +
    '-' +
    pad(now.getHours()) +
    pad(now.getMinutes()) +
    pad(now.getSeconds()) +
    '.png'
  );
}

// Export the selected pixels from the original, before OCR scaling or inversion.
export async function screenshotPng(file: File, region: string) {
  const bitmap = await createImageBitmap(file);
  try {
    const { x, y, w, h } = crop(bitmap.width, bitmap.height, region, true);
    const canvas = new OffscreenCanvas(w, h);
    const context = canvas.getContext('2d');
    if (!context) throw Error('无法生成截图，请缩小选区后重试。');
    context.drawImage(bitmap, x, y, w, h, 0, 0, w, h);
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    bitmap.close();
  }
}
