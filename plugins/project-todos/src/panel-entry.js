export const bindings = ["react","react/jsx-runtime","./Confirmation","./project-components","./FloatingDetails","./TextControl","./Skeleton","./SegmentedControl","./directory-room","./files","./ops-api","./planning-share-api","./related-workspaces","./workspace-links","./catalog","./tools"];
export function createWorkspace(m) {
  const host = { todoRequest: (_portal, action, value) => m["./ops-api"].opsRequest("project-todos", action, value), ...m["./Confirmation"], ...m["./project-components"], FloatingDetails: m["./FloatingDetails"].default, ...m["./TextControl"], Skeleton: m["./Skeleton"].default, SegmentedControl: m["./SegmentedControl"].default, ...m["./directory-room"], ...m["./files"], ...m["./planning-share-api"], ...m["./related-workspaces"], ...m["./workspace-links"], ...m["./catalog"], ...m["./tools"] };
  return { TodoWorkspace: createComponent(m.react, m['react/jsx-runtime'], host) };
}
