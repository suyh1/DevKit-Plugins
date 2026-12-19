export function parseColumns(text: string | undefined, names: string[]) {
  if(!text?.trim())return names;
  if(text.trimStart().startsWith('["')) {
    try {
      const parsed=JSON.parse(text);
      if(Array.isArray(parsed)&&parsed.every(s=>typeof s==='string'))return parsed as string[];
    } catch { /* Keep partially edited input visible. */ }
  }
  return text.split(',').map(s=>s.trim());
}
export function encodeColumns(names:string[]){
  return names.some(s=>s.includes(',')||s.trim()!==s||s.startsWith('["'))?JSON.stringify(names):names.join(',');
}
