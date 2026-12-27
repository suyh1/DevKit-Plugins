export type Field = { name: string; type: string; length?: number; bits?: string[] };
type Preview = { label: string; type: string; offset: number | null; bytes: number | null; note?: string };
const widths: Record<string, number> = {
  u8: 1,
  i8: 1,
  bits: 1,
  u16be: 2,
  u16le: 2,
  i16be: 2,
  i16le: 2,
  'crc16-modbus': 2,
  u32be: 4,
  u32le: 4,
  i32be: 4,
  i32le: 4,
  f32be: 4,
  f32le: 4,
};

export function frameLayout(fields: Field[]): Preview[] {
  let offset: number | null = 0;
  return fields.map((field, i) => {
    const type = String(field?.type || 'u8');
    const label = String(field?.name || 'f' + i);
    const fixed = Object.hasOwn(widths, type);
    const variable = ['ascii', 'utf8', 'bytes'].includes(type);
    const length = Number(field?.length);
    const bytes = fixed ? widths[type] : Number.isInteger(length) && length > 0 ? length : null;
    const note =
      !field || typeof field !== 'object' || Array.isArray(field)
        ? '需要字段对象'
        : !fixed && !variable
          ? '未知类型，按字节处理'
          : !fixed && field.length !== undefined && !bytes
            ? '长度须为正整数'
            : offset === null
              ? '无固定偏移，前一项读取剩余字节'
              : undefined;
    const row: Preview = { label, type, offset, bytes, note };
    offset = offset === null || bytes === null ? null : offset + bytes;
    return row;
  });
}

export function frameJson(text: string) {
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed) || !parsed.length) return { error: '请填写非空字段数组。' };
    if (parsed.length > 64) return { error: '帧模板最多支持 64 个字段，当前为 ' + parsed.length + ' 个。' };
    if (parsed.some((f) => !f || Array.isArray(f) || typeof f !== 'object'))
      return { error: '第 ' + (parsed.findIndex((f) => !f || Array.isArray(f) || typeof f !== 'object') + 1) + ' 项需要字段对象。' };
    return { fields: parsed as Field[] };
  } catch {
    return { error: '字段数组不是有效 JSON，请检查引号、逗号和括号。' };
  }
}
export function displayedBytes(mode: 'hex' | 'text', text: string) {
  if (mode === 'text') return new TextEncoder().encode(text).length;
  const hex = text.replace(/0x/gi, '').replace(/[^a-f\d]/gi, '');
  return /^[a-f0-9]*$/i.test(hex) && hex.length % 2 === 0 ? hex.length / 2 : null;
}
