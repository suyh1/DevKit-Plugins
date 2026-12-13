
export function Fields({options:o,select,choices:sheetNames}) {
  return (sheetNames.length > 0 && select('sheet','工作表',sheetNames,o.sheet || sheetNames[0]));
}
