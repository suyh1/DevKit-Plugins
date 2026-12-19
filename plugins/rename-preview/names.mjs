export const key = name => name.normalize('NFC').toUpperCase().replace(/[. ]+$/, '');
export function permitted(name) {
  return typeof name === 'string' && name.length > 0 && name.normalize('NFD').length <= 255 &&
    new TextEncoder().encode(name).length <= 255 &&
    !/[<>:"/\\|?*\x00-\x1f\u007f\u202a-\u202e\u2066-\u2069\ud800-\udfff]|[. ]$/u.test(name) &&
    !/^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³]) *(?:\.|$)/i.test(name);
}

export function namesFor(names, options, onTooLong) {
  const { find = '', replace = '', start = '', width = '3' } = options ?? {};
  if (![find,replace,start,width].every(value => typeof value === 'string') ||
      find.length > 255 || replace.length > 255 ||
      (start && (!/^\d{1,8}$/.test(start) || !/^[1-8]$/.test(width || '3'))))
    throw Error('请检查替换文本和编号范围。');
  if (!find && !start) throw Error('请填写查找原文或编号起点。');
  return names.map((raw, i) => {
    let out = find ? raw.replaceAll(find, () => replace) : raw;
    if (start) {
      const where = out.lastIndexOf('.') > 0 ? out.lastIndexOf('.') : out.length;
      out = out.slice(0,where)+'-'+String(Number(start)+i).padStart(Number(width || 3),'0')+out.slice(where);
    }
    if (out.length > 500 && onTooLong) return onTooLong(i);
    if (out.length > 500) throw Error('替换后名称过长，请缩短替换文本。');
    return out;
  });
}
