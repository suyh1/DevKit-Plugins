export function parse(value: string, prefix?: boolean): {
  protocol: 'http' | 'https' | 'ssh';
  server: string;
  scheme: string;
  separator: string;
  path: string;
  base: string;
  full: string;
};
