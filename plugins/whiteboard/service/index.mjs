import { openBoards } from './board-store.mjs';
import { desktopAccess, sharedAccess, checkAccess } from '../../../sdk/collection.mjs';
export const storage = 'collaboration/whiteboard.json';
export const reads = ['list', 'read', 'image'];
export const open = ({ directory, section }) => openBoards(directory, section);
export async function desktop(manager, action, input, { owner }) {
  return { data: await manager.request(action, input, desktopAccess(owner)) };
}
export function shared(manager, action, input, ctx) {
  checkAccess(reads.includes(action) || ctx.access.edit);
  return manager.request(action, input, sharedAccess(ctx));
}
