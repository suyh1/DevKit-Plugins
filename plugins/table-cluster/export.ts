import Papa from 'papaparse';
import type { cluster } from './tool';
export function exportTable(table: ReturnType<typeof cluster>, selected: Record<number, string>, mode:'both'|'map'|'copy'='both') {
  const rows = mode==='map' ? undefined : table.data.slice(),
    mapping = [['原值', '替换值', '规则', '影响行数']];
  for (const [i, g] of table.groups.entries()) {
    const to = selected[i];
    if (!g.some((m) => m.value === to)) continue;
    for (const m of g) {
      if (m.value === to) continue;
      if(rows)for(const j of m.rows){
        rows[j-1]=[...rows[j-1]];
        rows[j-1][table.col]=to;
      }
      if(mode!=='copy')mapping.push([m.value, to, table.rules.join('+'), String(m.rows.length)]);
    }
  }
  const escapeFormulae = /^(?:[\t\r\n]|\s*[=+\-@])/;
  return {
    copy: !rows?'':Papa.unparse(rows, { delimiter: table.delimiter, newline: table.newline, escapeFormulae }),
    map: mode==='copy'?'':Papa.unparse(mapping, { escapeFormulae }),
  };
}
