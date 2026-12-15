export function parse(value: string, prefix?: boolean): {
  protocol: 'http' | 'https' | 'ssh';
  server: string;
  scheme: string;
  separator: string;
  path: string;
  base: string;
  full: string;
};
export function selectionProblem(
  rows: { relative: string; nextRemote?: string; old?: string; next?: string }[],
): string;
