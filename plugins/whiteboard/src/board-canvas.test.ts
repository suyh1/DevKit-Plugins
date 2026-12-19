import { test, expect } from 'vitest';
import { compactStroke, mergeBoard, type Point } from './board-canvas';

test('Long strokes retain endpoints and the odd-index corner', () => {
  const points: Point[] = Array.from({length:1025}, (_,i) => i <= 301 ? [i,0] : [301,i-301]);
  const kept = compactStroke(points);
  expect(kept[0]).toBe(points[0]);
  expect(kept.at(-1)).toBe(points.at(-1));
  expect(kept.length).toBeLessThan(1024);
  expect(kept).toContain(points[301]);
});

test('A rename reuses immutable marks and a stale base cannot be applied', () => {
  const board = {id:'a', revision:1, image:false, marks:[], name:'old', width:1,height:1};
  const rename = {base:1,revision:2,name:'new'};
  const next = mergeBoard(board,rename);
  expect(next?.name).toBe('new');
  expect(next?.marks).toBe(board.marks);
  expect(() => mergeBoard(next,rename)).toThrow();
});
