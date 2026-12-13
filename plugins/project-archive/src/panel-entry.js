export const bindings = ["react","react/jsx-runtime","./Confirmation","./workspace-remote","./project-components","./SegmentedControl","./HostPathPicker","./Skeleton"];
export function createWorkspace(m) {
  const host = { ...m["./Confirmation"], ...m["./workspace-remote"], ...m["./project-components"], SegmentedControl: m["./SegmentedControl"].default, HostPathPicker: m["./HostPathPicker"].default, Skeleton: m["./Skeleton"].default };
  return { ArchiveWorkspace: createComponent(m.react, m['react/jsx-runtime'], host) };
}
