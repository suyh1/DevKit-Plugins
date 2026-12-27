import { expect, it } from 'vitest';
import { profileIndex, timeBlocks, pathTo } from './profile-model';
const nodes = [
  { id: 1, children: [2, 3, 6] },
  { id: 2 },
  { id: 3, children: [4, 5] },
  { id: 4 },
  { id: 5 },
  { id: 6 },
];
it('joins adjacent parent intervals in one time base and keeps sibling boundaries exact', () => {
  const model = profileIndex(
    JSON.stringify({ nodes, samples: [2, 4, 4, 5, 6], timeDeltas: [12000, 13000, 5000, 15000, 5000] }),
  );
  const { layers, from, until } = timeBlocks(model, 0);
  expect([from, until]).toEqual([0, 50000]);
  expect(layers[1][1]).toMatchObject({ id: 3, from: 12000, until: 45000 });
  expect(layers[2]).toMatchObject([
    { id: 4, from: 12000, until: 30000 },
    { id: 5, from: 30000, until: 45000 },
  ]);
  expect(model.cumulative?.get(3)).toBe(33000);
  expect(model.sums.get(4)).toBe(18000);
  expect(pathTo(model, 5)).toEqual([1, 3, 5]);
});
it('keeps the first sample and interval of page two in global time', () => {
  const model = profileIndex(
    JSON.stringify({ nodes, samples: Array(182).fill(4), timeDeltas: Array(182).fill(1000) }),
  );
  expect(timeBlocks(model, 180).layers[0][0]).toMatchObject({
    first: 180,
    last: 181,
    from: 180000,
    until: 182000,
  });
});
