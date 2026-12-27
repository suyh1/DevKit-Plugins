type Source = { rootId: string; mode: 'children' | 'current'; folder: string[]; projects: string[] };
type JobIdentity = { id: string; created: number; rootId?: string };
type Item = { parent: number; name: string; directory?: boolean; bytes: number };
type Project = { name: string; files?: number; bytes?: number };

export type ArchiveScope = Omit<Source, 'projects'> & { created: number; projects: Project[] };

// Keep only what was selected in this tab. Preview items are in scan order,
// with descendants following each top-level directory until the next one.
export function captureScope(source: Source, created: number, items?: Item[]): ArchiveScope {
  const { rootId, mode, folder } = source;
  const projects: Project[] = [];
  let current: Project | undefined;
  for (const item of items ?? []) {
    if (item.parent === -1) {
      current = { name: item.name, files: 0, bytes: item.bytes };
      projects.push(current);
    } else if (current && !item.directory) current.files = (current.files ?? 0) + 1;
  }
  if (!projects.length && mode === 'children') {
    for (const name of source.projects) projects.push({ name });
  }
  return { rootId, mode, created, folder: [...folder], projects };
}

export function scopeFor(scopes: ReadonlyMap<string, ArchiveScope>, job: JobIdentity) {
  const scope = scopes.get(job.id);
  return scope && scope.rootId === job.rootId && scope.created === job.created ? scope : undefined;
}
