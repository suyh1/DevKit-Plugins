export type PublishedShare = { id: string; name: string; roots: { label: string; directory: boolean }[]; href: string };
export type FileShare = {
  id: string; name: string; roots: { path: string; label: string; directory: boolean }[];
  port: number; lan: boolean; enabled: boolean; published: boolean; running: boolean; error?: string; links: string[];
};
export type FileShareState = { revision: number; shares: FileShare[] };
export type TodoDocument = { id: string; name: string; body: string; published: boolean; revision: number };
export type TodoState = { generation?: string; documents: (TodoDocument | Pick<TodoDocument, 'id' | 'revision'>)[]; selectedId?: string };
