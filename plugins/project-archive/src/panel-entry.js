export const bindings = ["react","react/jsx-runtime","devkit:v1/Confirmation","devkit:v1/operations","devkit:v1/remote","devkit:v1/forms","devkit:v1/SegmentedControl","devkit:v1/HostPathPicker","devkit:v1/Skeleton"];
export function createWorkspace(m) {
  const host = { ...m["devkit:v1/Confirmation"], ...m["devkit:v1/operations"], ...m["devkit:v1/remote"], ...m["devkit:v1/forms"], SegmentedControl: m["devkit:v1/SegmentedControl"].default, HostPathPicker: m["devkit:v1/HostPathPicker"].default, Skeleton: m["devkit:v1/Skeleton"].default };
  return { ArchiveWorkspace: createComponent(m.react, m['react/jsx-runtime'], host) };
}
