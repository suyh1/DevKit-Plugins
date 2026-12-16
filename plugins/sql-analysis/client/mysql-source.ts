// Only follow components written by the plan reader. Never run JSON path as code.
export function mysqlSource(root:unknown,path:string) {
  if(!path.startsWith('$') || path.length<2)return '';
  let value=root,i=1;
  const token=/\.([a-zA-Z_]\w*)|\[(\d+|"(?:[^"\\]|\\.)*")\]/y;
  while(i<path.length) {
    token.lastIndex=i;
    const match=token.exec(path);
    if(!match||!value||typeof value!=='object')return '';
    const key=match[1]??(match[2].startsWith('"')?JSON.parse(match[2]):match[2]);
    if(!Object.hasOwn(value,key))return '';
    value=(value as Record<string,unknown>)[key];
    i=token.lastIndex;
  }
  const text=JSON.stringify(value,null,2);
  return text.length>8000?text.slice(0,8000)+'…（已截取，请按路径查阅完整输入）':text;
}
