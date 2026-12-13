import type { ComponentType, ReactNode } from 'react';

export type RemoteDirectory = { directory: string; parent: string; entries: { name: string; path: string; directory: boolean }[]; truncated: boolean };
export const HostPathPicker: ComponentType<{ name: string; kind: 'directory'; request(directory: string): Promise<RemoteDirectory>; close(): void; select(path: string): void }>;
export const Modal: ComponentType<{ children?: ReactNode; active: boolean; title: string; closeLabel: string; close(): void; draft?: unknown; description?: string; busy?: boolean; className: string; icon?: ReactNode; footer?: ReactNode }>;
export const ModalCancel: ComponentType;
export const Skeleton: ComponentType<{ kind: string; label: string }>;
export function SegmentedControl<T extends string>(props: { disabled?: boolean; label: string; value: T; onChange: (value: T) => void;
  options: { value: T; label: string; content?: ReactNode }[] }): ReactNode;
export function remoteRequest<T>(module: 'project-archive', action: string, value: unknown): Promise<T>;
export function useBeforeUnload(dirty: boolean): void;
export function useConfirmation(): (message: { title: string; detail: ReactNode; confirm: string; cancel?: string }) => Promise<boolean>;
