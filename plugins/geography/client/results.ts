export { readGeoCache, mergeGeoOutput } from '../geography';
export type { GeoPoint, GeoIssue, GeoResult } from '../geography';
import type { GeoIssue } from '../geography';

// The textarea normalizes CRLF/CR to LF. Keep offsets in its UTF-16 value,
// even when a clipboard excerpt starts after a label or spans multiple lines.
export function issueSelection(text: string, issue: GeoIssue): [number, number] | undefined {
  if (issue.line < 1) return;
  let lineStart = 0;
  for (let line = 1; line < issue.line; line++) {
    lineStart = text.indexOf('\n', lineStart) + 1;
    if (!lineStart) return;
  }
  const next = text.indexOf('\n', lineStart);
  const end = next < 0 ? text.length : next;
  const source = issue.source.replace(/\r\n?/g, '\n');
  const start = text.indexOf(source, lineStart);
  if (source && start >= lineStart && start < end) return [start, start + source.length];
  return [lineStart, end];
}
