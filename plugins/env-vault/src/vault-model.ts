export type EnvEntry = { id?: string; key: string; value: string; secret: boolean; note: string; masked?: boolean };
export type EnvRevisionDetail = { id: string; at: string; by: string; count: number; entries: EnvEntry[] };
export type EnvSet = {
  id: string;
  version?: string;
  name: string;
  project: string;
  env: string;
  entries: EnvEntry[];
  revisions?: { at: string; by: string; count: number }[];
  updatedAt: string;
  updatedBy?: string;
};

const names = new Map(Object.entries({ dev: '开发环境', test: '测试环境', staging: '预发环境', prod: '生产环境' }));
export const envLabel = (env: string) => (names.has(env) ? names.get(env) + ' · ' + env : env);
export const maskedValue = (entry?: EnvEntry) => (entry ? (entry.secret || entry.masked ? '••••••••' : entry.value) : '—');

export function changedEntries(before: EnvEntry[], after: EnvEntry[]) {
  const originals = new Map(before.map((entry) => [entry.id || entry.key, entry]));
  let changed = 0;
  for (const row of after) {
    const id = row.id || row.key;
    const previous = originals.get(id);
    if (
      !previous ||
      row.key !== previous.key ||
      row.secret !== previous.secret ||
      row.value !== previous.value ||
      !!row.masked !== !!previous.masked ||
      row.note !== previous.note
    )
      changed++;
    originals.delete(id);
  }
  return changed + originals.size;
}

export function differences(before: EnvEntry[], after: EnvEntry[]) {
  const left = new Map(before.map((e) => [e.key, e])),
    right = new Map(after.map((e) => [e.key, e]));
  return [...new Set([...left.keys(), ...right.keys()])]
    .sort()
    .map((key) => {
      const a = left.get(key),
        b = right.get(key);
      const status = !a
        ? '仅对比集'
        : !b
          ? '仅当前集'
          : a.masked || a.secret || b.masked || b.secret
            ? '已掩码'
            : a.value === b.value
              ? '一致'
              : '不同';
      return { key, a: maskedValue(a), b: maskedValue(b), status };
    })
    .sort((a, b) => Number(a.status === '一致') - Number(b.status === '一致'));
}
