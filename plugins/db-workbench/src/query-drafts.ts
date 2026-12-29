import { useCallback, useLayoutEffect, useState } from 'react';
import { useWorkspaceDraft, type DraftSession } from '../../../sdk/workspace-draft';

type Connection = { id: string; engine: string };
type QueryDraft = { sql: string; title: string; start: number; end: number };
type Queries = Record<string, QueryDraft[]>;
type Draft<T> = { selectedId: string; editing: T | null; queries: Queries };

function fresh(sql: string, title = ''): QueryDraft {
  return { sql, title, start: 0, end: 0 };
}

// The SDK has one session slot per workspace. Publish the connection form and
// query drafts together, excluding results, confirmations and revoked fields.
export function useDatabaseDrafts<T extends { id: string }>(
  session: DraftSession | undefined,
  selectedId: string,
  canEdit: boolean,
  canQuery: boolean,
) {
  const [initial, clearInitial] = useState(() => session?.read<Draft<T>>('db-workbench-v2'));
  const [form, setEditing] = useState<T | null>(() =>
    canEdit ? (initial?.editing ?? session?.read<T>('db-workbench-v1') ?? null) : null,
  );
  const [queries, setQueries] = useState<Queries>(() => (canQuery ? (initial?.queries ?? {}) : {}));
  const editing = canEdit ? form : null;
  useLayoutEffect(() => clearInitial(undefined), []);
  useLayoutEffect(() => {
    if (!canQuery) setQueries({});
    if (!canEdit) setEditing(null);
  }, [canEdit, canQuery]);
  useWorkspaceDraft<Draft<T>>(
    session,
    'db-workbench-v2',
    editing || (canQuery && Object.keys(queries).length)
      ? { resource: editing?.id || selectedId || 'new', data: { selectedId, editing, queries: canQuery ? queries : {} } }
      : null,
  );

  const retain = useCallback((connections: Connection[]) => {
    setQueries((prior) => Object.fromEntries(Object.entries(prior).filter(([id]) => connections.some((c) => key(c) === id))));
  }, []);
  const open = useCallback((connection: Connection, sql: string, title = '') => {
    const id = key(connection);
    setQueries((prior) => ({ ...prior, [id]: [fresh(sql, title), ...(prior[id] ?? [])] }));
  }, []);

  function drafts(connection?: Connection) {
    return canQuery && connection ? (queries[key(connection)] ?? []) : [];
  }
  function current(connection?: Connection) {
    return drafts(connection)[0] ?? fresh(connection?.engine === 'redis' ? 'INFO server' : 'SELECT 1;');
  }
  function update(connection: Connection, patch: Partial<QueryDraft>) {
    if (!canQuery) return;
    const id = key(connection);
    setQueries((prior) => {
      const [first = current(connection), ...other] = prior[id] ?? [];
      const next = { ...first, ...patch };
      if (first.title === next.title && first.sql === next.sql && first.start === next.start && first.end === next.end)
        return prior;
      return { ...prior, [id]: [next, ...other] };
    });
  }
  function switchDraft(connection: Connection, index: number) {
    const id = key(connection);
    setQueries((prior) => {
      const all = [...prior[id]];
      if (index < 0) all.shift();
      else all.unshift(...all.splice(index, 1));
      const next = { ...prior };
      if (all.length) next[id] = all;
      else delete next[id];
      return next;
    });
  }
  return { restoredId: initial?.selectedId, editing, setEditing, drafts, current, open, update, switchDraft, retain };
}

function key(connection: Connection) {
  return connection.engine + '/' + connection.id;
}
