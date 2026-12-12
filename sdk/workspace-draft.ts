import { useLayoutEffect, useState } from 'react';

// One host-owned slot per session and workspace. Change the schema when a
// previous version's editor state can no longer be read safely.
export type WorkspaceDraft<T> = {
  resource: string;
  data: T;
  save?: () => Promise<boolean>;
};
export type DraftSession = {
  read<T>(schema: string): T | undefined;
  publish<T>(schema: string, draft: WorkspaceDraft<T> | null): () => void;
};

export function useWorkspaceDraft<T>(session: DraftSession | undefined, schema: string, draft: WorkspaceDraft<T> | null) {
  // Publish only committed renders. On unmount the host releases callbacks,
  // retaining just the data for the next compatible editor in this session.
  useLayoutEffect(() => session?.publish(schema, draft), [session, schema, draft]);
}

// A form which already uses null to mean "closed" can keep the same editor
// lifecycle. Closing or successfully saving clears its recovery data.
export function useDraftEditor<T extends { id?: string }>(session: DraftSession | undefined, schema: string, editable: boolean) {
  const [editing, setEditing] = useState<T | null>(() => editable ? session?.read<T>(schema) ?? null : null);
  useWorkspaceDraft(session, schema, editable && editing ? { resource: editing.id || 'new', data: editing } : null);
  useLayoutEffect(() => { if (!editable) setEditing(null); }, [editable]);
  return [editable ? editing : null, setEditing] as const;
}
