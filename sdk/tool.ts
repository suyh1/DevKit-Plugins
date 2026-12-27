export type Opt = Record<string, string>;
export function csv(rows: unknown[][]) {
  return rows
    .map((row) =>
      row
        .map((item) => {
          const text = item == null ? '' : String(item);
          return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
        })
        .join(','),
    )
    .join('\r\n');
}
export type FileReport = {
  summary: string;
  rows: string;
  /** Optional, structured display data for the owning client. Never replaces the export. */
  details?: unknown;
  data?: string;
  ext?: string;
  blob?: Blob;
  choices?: string[];
  columnNames?: string[];
  sourceText?: string;
};

export type ToolRequest = { id: string; input: string; options: Opt; file?: File; right?: File; operation?: 'inverse' };
type Result = string | FileReport | {summary: string; files: {name: string; blob: Blob}[]; text?: string};
export function register(ids: string[], run: (request: ToolRequest) => Result | Promise<Result>) {
  if (typeof self === 'undefined' || typeof document !== 'undefined') return;
  self.onmessage = async ({ data }: MessageEvent<ToolRequest>) => {
    try {
      if (!ids.includes(data.id)) throw Error('此插件不支持该工具');
      if (data.file && Math.max(data.file.size, data.right?.size || 0) > 128 * 1024 * 1024) throw Error('单个文件上限 128 MiB');
      const result = await run(data);
      if (typeof result === 'string' && result.length > 4_000_000) throw Error('结果超过 4,000,000 字符，请缩小输入。');
      self.postMessage(typeof result === 'string' ? { output: result } : { report: result });
    } catch (error) {
      self.postMessage({ error: error instanceof Error ? error.message : String(error) });
    }
  };
}
