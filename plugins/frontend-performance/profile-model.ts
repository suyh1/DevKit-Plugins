export type ProfileNode = {
  id: number;
  callFrame: { functionName: string; url?: string; lineNumber?: number };
  children?: number[];
};

export function totals(nodes: Map<number, ProfileNode>, parents: Map<number, number>, sums: Map<number, number>) {
  // Fold each child into its parent exactly once. Broken parent cycles cannot yield reliable totals.
  const cumulative = new Map<number, number>();
  const remaining = new Map<number, number>();
  for (const id of nodes.keys()) {
    cumulative.set(id, sums.get(id) ?? 0);
    const parent = parents.get(id);
    if (parent !== undefined) remaining.set(parent, (remaining.get(parent) ?? 0) + 1);
  }
  const ready = Array.from(nodes.keys()).filter((id) => !remaining.has(id));
  for (const id of ready) {
    const parent = parents.get(id);
    if (parent === undefined) continue;
    cumulative.set(parent, cumulative.get(parent)! + cumulative.get(id)!);
    const n = remaining.get(parent)! - 1;
    remaining.set(parent, n);
    if (!n) ready.push(parent);
  }
  if (ready.length !== nodes.size) throw Error('调用树含循环引用，请检查采样文件');
  return cumulative;
}

export function profileIndex(text: string) {
  const raw = JSON.parse(text);
  const nodes = new Map<number, ProfileNode>(),
    parents = new Map<number, number>();
  const samples: number[] = raw.samples;
  const sums = new Map<number, number>();
  for (const node of raw.nodes as ProfileNode[]) {
    nodes.set(node.id, node);
    for (const id of node.children ?? []) parents.set(id, node.id);
  }
  const offsets = [0];
  for (const [i, id] of samples.entries()) {
    const delta = raw.timeDeltas[i];
    offsets.push(offsets[i] + delta);
    sums.set(id, (sums.get(id) ?? 0) + delta);
  }
  const ordered = [...sums.keys()].sort((a, b) => sums.get(b)! - sums.get(a)!);
  // The legacy timeline can show a malformed tree's finite sample sequence.
  // In that case there is no trustworthy cumulative time to display.
  let cumulative: Map<number, number> | undefined;
  try {
    cumulative = totals(nodes, parents, sums);
  } catch {
    cumulative = undefined;
  }
  return { nodes, parents, samples, sums, ordered, offsets, cumulative };
}
export type ProfileIndex = ReturnType<typeof profileIndex>;
export function pathTo({ parents }: ProfileIndex, id: number) {
  const seen = new Set<number>();
  let at: number | undefined = id;
  while (at !== undefined && !seen.has(at)) {
    seen.add(at);
    at = parents.get(at);
  }
  return [...seen].reverse();
}

type Block = { id: number; depth: number; first: number; last: number; from: number; until: number };
export function timeBlocks(model: ProfileIndex, start: number, size = 180) {
  const { samples, offsets } = model;
  const end = Math.min(samples.length, start + size);
  const layers: Block[][] = [];
  const cache = new Map<number, number[]>();
  for (let i = start; i < end; i++) {
    const id = samples[i];
    let path = cache.get(id);
    if (!path) {
      path = pathTo(model, id).slice(0, 35);
      cache.set(id, path);
    }
    path.forEach((node, depth) => {
      const level = layers[depth] ?? (layers[depth] = []);
      const previous = level.at(-1);
      if (previous && previous.id === node && previous.last === i - 1) {
        previous.until = offsets[i + 1];
        previous.last = i;
      } else level.push({ id: node, depth, first: i, last: i, from: offsets[i], until: offsets[i + 1] });
    });
  }
  return { layers, from: offsets[start], until: offsets[end], start, end };
}
