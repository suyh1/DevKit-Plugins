export type Box = { x: number; y: number; w: number; h: number };

// DB produces shrunken text regions. Screenshots have horizontal text, so expand
// their connected components into rectangular crops without a native CV library.
export function textBoxes(map: Float32Array, width: number, height: number, scale: number, source: Box) {
  const boxes: Box[] = [];
  const queue = new Int32Array(map.length);
  const seen = new Uint8Array(map.length);
  for (let start = 0; start < map.length; start++) {
    if (seen[start] || map[start] < 0.3) continue;
    let left = width,
      top = height,
      right = 0,
      bottom = 0,
      score = 0,
      count = 1;
    queue[0] = start;
    seen[start] = 1;
    for (let i = 0; i < count; i++) {
      const pos = queue[i],
        x = pos % width,
        y = Math.floor(pos / width);
      score += map[pos];
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      for (let row = Math.max(0, y - 1); row <= Math.min(height - 1, y + 1); row++) {
        for (let col = Math.max(0, x - 1); col <= Math.min(width - 1, x + 1); col++) {
          const next = row * width + col;
          if (!seen[next] && map[next] >= 0.3) {
            queue[count++] = next;
            seen[next] = 1;
          }
        }
      }
    }
    const w = right - left + 1,
      h = bottom - top + 1;
    if (score / count < 0.55 || w < 3 || h < 3 || count < 12) continue;
    const pad = (1.5 * w * h) / (2 * (w + h));
    const x = Math.max(0, Math.floor((left - pad) / scale));
    const y = Math.max(0, Math.floor((top - pad) / scale));
    const r = Math.min(source.w, Math.ceil((right + 1 + pad) / scale));
    const b = Math.min(source.h, Math.ceil((bottom + 1 + pad) / scale));
    if (r > x && b > y) boxes.push({ x, y, w: r - x, h: b - y });
    if (boxes.length > 500) throw Error('文字区域过多，请分区识别。');
  }
  return boxes;
}

export function readingOrder(boxes: Box[]) {
  const center = (b: Box) => b.y + b.h / 2;
  const rows: Box[][] = [];
  for (const box of boxes.slice().sort((a, b) => center(a) - center(b))) {
    const row = rows.at(-1);
    if (row && center(box) - center(row[0]) <= Math.min(box.h, row[0].h) * 0.5) row.push(box);
    else rows.push([box]);
  }
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    // Crops expanded from adjacent words may include the same glyph twice.
    for (let i = 1; i < row.length; i++) {
      const a = row[i - 1],
        b = row[i];
      const end = a.x + a.w;
      if (end <= b.x || end >= b.x + b.w) continue;
      const boundary = Math.floor((end + b.x) / 2);
      a.w = boundary - a.x;
      b.w -= boundary - b.x;
      b.x = boundary;
    }
  }
  return rows;
}

export function decode(scores: Float32Array, classes: number, dict: string[]) {
  if (dict.length !== classes) throw Error('离线识别模型与字典不匹配，请检查插件是否完整。');
  let previous = 0,
    text = '',
    sum = 0,
    count = 0;
  for (let offset = 0; offset < scores.length; offset += classes) {
    let best = 0;
    for (let i = 1; i < classes; i++) if (scores[offset + i] > scores[offset + best]) best = i;
    if (best && best !== previous) {
      text += dict[best];
      sum += scores[offset + best];
      count++;
    }
    previous = best;
  }
  return { text: text.trim(), sum, count };
}

// Use only accepted fragments, in the resized crop's coordinate space.
// The client maps this line back into the original image like a single word.
export function lineBounds(boxes:Box[]):Box {
 const x=Math.min(...boxes.map(b=>b.x));
 const y=Math.min(...boxes.map(b=>b.y));
 return {x,y,w:Math.max(...boxes.map(b=>b.x+b.w))-x,h:Math.max(...boxes.map(b=>b.y+b.h))-y};
}
