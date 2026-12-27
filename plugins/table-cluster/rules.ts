import type { Opt } from '../../sdk/tool';
export function normalize(s: string, o: Opt) {
  if (o.width !== 'no') s = s.replace(/[！-～　]/g, (c) => c.normalize('NFKC'));
  if (o.space !== 'no') s = s.trim().replace(/\s+/g, ' ');
  if (o.case !== 'no') s = s.toLowerCase();
  return s;
}
