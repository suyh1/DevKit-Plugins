export type Providers = Readonly<Record<string, string>>;

export function available(providers: Providers | undefined, id: string): boolean {
  return !!providers && Object.hasOwn(providers, id);
}

export type WorkspaceAccess = {
  workspaces?: Providers;
  workspaceEntries?: Readonly<Record<string, { provider: string; route: string }>>;
  editableWorkspaces?: readonly string[];
};

export function canWriteTo({ workspaces, workspaceEntries, editableWorkspaces }: WorkspaceAccess, id: string): boolean {
  if (id.includes('/')) {
    const entry = workspaceEntries?.[id];
    if (!entry || workspaces?.[entry.route] !== entry.provider) return false;
    id = entry.route;
  }
  return available(workspaces, id) && !!editableWorkspaces?.includes(id);
}
