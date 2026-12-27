export type PointRow = {
  line: number;
  source: [string, string];
  target: [string, string];
  meters: string;
  label: string;
};
const number = /^-?\d+(?:\.\d+)?$/;

// Current coordinates come from the export, never from a second projection or a rounded estimate.
export function pointRows(rows: string[][], input: string): PointRow[] {
  const lines = input.split(/\r?\n/);
  const points: PointRow[] = [];
  for (const row of rows.slice(1)) {
    const [index, srcLon, srcLat, lon, lat, meters] = row;
    const line = Number(index);
    if (
      !Number.isInteger(line) ||
      line < 1 ||
      line > lines.length ||
      row.length !== 6 ||
      !row.every((value) => number.test(value))
    )
      return [];
    const raw = lines[line - 1].trim().split(/[,，\t\s]+/, 3);
    const label = raw[2] && !number.test(raw[2]) ? raw[2] : '';
    points.push({ line, source: [srcLon, srcLat], target: [lon, lat], meters, label });
  }
  return points;
}
export function pairText(point: [string, string], latFirst: boolean) {
  return latFirst ? point[1] + ', ' + point[0] : point.join(', ');
}

export const coordinateFormats = [
  ['auto', '自动识别坐标 / WKT'],
  ['pairs', '坐标对 · CSV'],
  ['wkt', 'WKT 转 GeoJSON'],
  ['polyline-encode', '编码为 Polyline'],
  ['polyline-decode', '解码 Polyline'],
] as const;

export function pairMode(format: string, output: string) {
  return (format === 'auto' || format === 'pairs') && !output.trimStart().startsWith('{');
}
