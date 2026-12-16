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
