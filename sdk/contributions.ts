export type Providers = Readonly<Record<string, string>>;

export function available(providers: Providers | undefined, id: string): boolean {
  return !!providers && Object.hasOwn(providers, id);
}

export type WorkspaceAccess = {
  workspaces?: Providers;
  workspaceEntries?: Readonly<Record<string, { provider: string; route: string }>>;
  workspaceGranted?: (key: string, permission: string) => boolean;
};

export function canWriteTo({ workspaces, workspaceEntries, workspaceGranted }: WorkspaceAccess, key: string): boolean {
  const entry = workspaceEntries?.[key];
  return !!entry && key.split('/')[2] === 'workspaces' && available(workspaces, entry.route) &&
    workspaces?.[entry.route] === entry.provider && workspaceGranted?.(key, 'edit') === true;
}
