export type Providers = Readonly<Record<string, string>>;

export function available(providers: Providers | undefined, id: string): boolean {
  return !!providers && Object.hasOwn(providers, id);
}

export type WorkspaceAccess = { workspaces?: Providers; editableWorkspaces?: readonly string[] };

export function canWriteTo({ workspaces, editableWorkspaces }: WorkspaceAccess, id: string): boolean {
  return available(workspaces, id) && !!editableWorkspaces?.includes(id);
}
