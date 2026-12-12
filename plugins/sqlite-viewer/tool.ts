import { csv, register, type Opt, type FileReport } from '../../sdk/tool';
type SqliteValue = null | number | bigint | string | Uint8Array;

function readVarint(data: Uint8Array, offset: number): [number, number] {
  let value = 0;
  let pos = offset;
  for (let i = 0; i < 8; i++) {
    if (pos >= data.length) throw Error('SQLite 变长整数超出页面边界');
    const byte = data[pos++];
    value = value * 128 + (byte & 0x7f);
    if ((byte & 0x80) === 0) return [value, pos];
  }
  if (pos >= data.length) throw Error('SQLite 变长整数超出页面边界');
  const last = data[pos++];
  value = value * 256 + last;
  return [value, pos];
}

function readRowId(data: Uint8Array, offset: number): [bigint, number] {
  let value = 0n;
  for (let i = 0; i < 9 && offset < data.length; i++) {
    const byte = data[offset++];
    const last = i === 8;
    value = (value << (last ? 8n : 7n)) | BigInt(last ? byte : byte & 127);
    if (last || byte < 128) return [BigInt.asIntN(64, value), offset];
  }
  throw Error('SQLite 行号超出页面边界');
}

function readSignedInt(view: DataView, offset: number, bytes: number): number | bigint {
  if (bytes === 1) return view.getInt8(offset);
  if (bytes === 2) return view.getInt16(offset, false);
  if (bytes === 3) {
    const raw = (view.getUint8(offset) << 16) | (view.getUint8(offset + 1) << 8) | view.getUint8(offset + 2);
    return raw & 0x800000 ? raw | ~0xffffff : raw;
  }
  if (bytes === 4) return view.getInt32(offset, false);
  if (bytes === 6) {
    const hi = view.getInt16(offset, false);
    const lo = view.getUint32(offset + 2, false);
    return hi * 4294967296 + lo;
  }
  if (bytes === 8) return view.getBigInt64(offset, false);
  return 0;
}

function decodeSqliteText(bytes: Uint8Array, encoding: number): string {
  const label = encoding === 2 ? 'utf-16le' : encoding === 3 ? 'utf-16be' : 'utf-8';
  return new TextDecoder(label).decode(bytes);
}

function formatSqliteValue(v: SqliteValue): string {
  if (v === null) return '';
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Uint8Array) {
    const preview = Array.from(v.subarray(0, 24), (b) => b.toString(16).padStart(2, '0')).join('');
    return `BLOB(${v.length}B: 0x${preview}${v.length > 24 ? '…' : ''})`;
  }
  return String(v);
}

function extractColumnMetaFromDdl(sql: string): { names: string[]; integerPkIndex: number; storageOrder: number[] } {
  const start = sql.indexOf('(');
  const end = sql.lastIndexOf(')');
  if (start < 0 || end <= start) return { names: [], integerPkIndex: -1, storageOrder: [] };
  const body = sql.slice(start + 1, end);
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let chunk = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote) {
      chunk += ch;
      if (ch === quote && body[i - 1] !== '\\') quote = '';
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`' || ch === '[') {
      quote = ch === '[' ? ']' : ch;
      chunk += ch;
      continue;
    }
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(chunk.trim());
      chunk = '';
      continue;
    }
    chunk += ch;
  }
  if (chunk.trim()) parts.push(chunk.trim());
  const cols: string[] = [];
  let integerPkIndex = -1;
  const primaryColumns: string[] = [];
  const definitions: string[] = [];
  const withoutRowid = /\bWITHOUT\s+ROWID\b/i.test(sql);
  const column = /^(?:"([^"]+)"|`([^`]+)`|\[([^\]]+)\]|([\p{L}_][\p{L}\p{N}_$]*))/u;
  const tableConstraint = /^(?:CONSTRAINT|PRIMARY\s+KEY|UNIQUE|CHECK|FOREIGN\s+KEY)\b/i;
  for (const part of parts) {
    const clean = part.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (!clean) continue;
    const primary = /^(?:CONSTRAINT\s+(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|\S+)\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)/i.exec(clean);
    if (primary) {
      for (const item of primary[1].split(',')) {
        const key = column.exec(item.trim());
        if (key) primaryColumns.push(key.slice(1).find(Boolean)!.toLowerCase());
      }
    }
    if (tableConstraint.test(clean)) continue;
    const m = column.exec(clean);
    if (m) {
      const idx = cols.length;
      const name = m[1] || m[2] || m[3] || m[4];
      const definition = clean.slice(m[0].length).trim();
      cols.push(name);
      definitions.push(definition);
      if (/\bPRIMARY\s+KEY\b/i.test(definition)) {
        primaryColumns.push(name.toLowerCase());
        if (!withoutRowid && /^INTEGER\s+PRIMARY\s+KEY\b(?!\s+DESC\b)/i.test(definition)) integerPkIndex = idx;
      }
    }
  }
  const preferred = primaryColumns.map(name => cols.findIndex(col => col.toLowerCase() === name)).filter(index => index >= 0);
  if (!withoutRowid && integerPkIndex < 0 && preferred.length === 1 &&
      /^INTEGER(?:\s|$)/i.test(definitions[preferred[0]]) &&
      !/\bPRIMARY\s+KEY\s+DESC\b/i.test(definitions[preferred[0]])) integerPkIndex = preferred[0];
  const order = cols.map((_, i) => i);
  const storageOrder = withoutRowid ? [...new Set(preferred), ...order.filter(i => !preferred.includes(i))] : order;
  return { names: cols, integerPkIndex, storageOrder };
}

function extractColumnsFromDdl(sql: string): string[] {
  return extractColumnMetaFromDdl(sql).names;
}

export function inspectSqlite(bytes: ArrayBuffer, o: Opt): FileReport {
  const raw = new Uint8Array(bytes);
  if (raw.length < 100) throw Error('文件过小，不是有效的 SQLite 3 数据库');
  const magic = new TextDecoder('ascii').decode(raw.subarray(0, 16));
  if (magic !== 'SQLite format 3\0') throw Error('文件头不是 SQLite format 3');
  const view = new DataView(bytes);
  const rawPageSize = view.getUint16(16, false);
  const pageSize = rawPageSize === 1 ? 65536 : rawPageSize;
  if (pageSize < 512 || (pageSize & (pageSize - 1)) !== 0) throw Error(`SQLite 页面大小无效：${pageSize}`);
  const reserved = raw[20];
  const usableSize = pageSize - reserved;
  const pageCount = view.getUint32(28, false) || Math.floor(raw.length / pageSize);
  const freelistCount = view.getUint32(36, false);
  const schemaCookie = view.getUint32(40, false);
  const encoding = view.getUint32(56, false) || 1;
  const userVersion = view.getUint32(60, false);
  const appId = view.getUint32(68, false);
  const sqliteVersion = view.getUint32(96, false);
  const verStr = `${Math.floor(sqliteVersion / 1_000_000)}.${Math.floor((sqliteVersion % 1_000_000) / 1000)}.${sqliteVersion % 1000}`;
  const encodingName = encoding === 2 ? 'UTF-16LE' : encoding === 3 ? 'UTF-16BE' : 'UTF-8';

  function readPayload(pageStart: number, pos: number, totalSize: number, isIndex = false): Uint8Array {
    const maxLocal = isIndex ? Math.floor(((usableSize - 12) * 64) / 255) - 23 : usableSize - 35;
    if (!Number.isSafeInteger(totalSize) || totalSize < 0 || totalSize > raw.length ||
        pos < pageStart || pos > pageStart + usableSize) {
      throw Error('SQLite 记录长度超出文件范围');
    }
    if (totalSize <= maxLocal) {
      if (pos + totalSize > pageStart + usableSize) throw Error('SQLite 记录超出页面范围');
      return raw.subarray(pos, pos + totalSize);
    }
    const minLocal = Math.floor(((usableSize - 12) * 32) / 255) - 23;
    const k = minLocal + ((totalSize - minLocal) % (usableSize - 4));
    const localSize = k <= maxLocal ? k : minLocal;
    if (pos + localSize + 4 > pageStart + usableSize) throw Error('SQLite 溢出指针超出页面范围');
    const out = new Uint8Array(totalSize);
    out.set(raw.subarray(pos, pos + localSize), 0);
    let copied = localSize;
    let nextPage = view.getUint32(pos + localSize, false);
    let guard = 0;
    while (copied < totalSize && nextPage > 0 && nextPage <= pageCount && guard++ < 4096) {
      const ovStart = (nextPage - 1) * pageSize;
      if (ovStart + usableSize > raw.length) break;
      nextPage = view.getUint32(ovStart, false);
      const take = Math.min(usableSize - 4, totalSize - copied);
      out.set(raw.subarray(ovStart + 4, ovStart + 4 + take), copied);
      copied += take;
    }
    if (copied !== totalSize) throw Error('SQLite 记录的溢出页面不完整');
    return out;
  }

  function decodeRecord(payload: Uint8Array): SqliteValue[] {
    const [headerSize, headerPosStart] = readVarint(payload, 0);
    let pos = headerPosStart;
    const types: number[] = [];
    while (pos < headerSize && pos < payload.length) {
      const [serial, next] = readVarint(payload, pos);
      types.push(serial);
      pos = next;
    }
    let dataPos = headerSize;
    const pv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
    const values: SqliteValue[] = [];
    for (const serial of types) {
      if (serial === 0) values.push(null);
      else if (serial === 1) { values.push(readSignedInt(pv, dataPos, 1)); dataPos += 1; }
      else if (serial === 2) { values.push(readSignedInt(pv, dataPos, 2)); dataPos += 2; }
      else if (serial === 3) { values.push(readSignedInt(pv, dataPos, 3)); dataPos += 3; }
      else if (serial === 4) { values.push(readSignedInt(pv, dataPos, 4)); dataPos += 4; }
      else if (serial === 5) { values.push(readSignedInt(pv, dataPos, 6)); dataPos += 6; }
      else if (serial === 6) { values.push(readSignedInt(pv, dataPos, 8)); dataPos += 8; }
      else if (serial === 7) { values.push(pv.getFloat64(dataPos, false)); dataPos += 8; }
      else if (serial === 8) values.push(0);
      else if (serial === 9) values.push(1);
      else if (serial >= 12 && serial % 2 === 0) {
        const len = (serial - 12) / 2;
        values.push(payload.slice(dataPos, dataPos + len));
        dataPos += len;
      } else if (serial >= 13 && serial % 2 === 1) {
        const len = (serial - 13) / 2;
        values.push(decodeSqliteText(payload.subarray(dataPos, dataPos + len), encoding));
        dataPos += len;
      } else {
        values.push(null);
      }
    }
    return values;
  }

  function scanTable(rootPage: number, maxRows = 50000): { rowid: number | bigint; values: SqliteValue[] }[] {
    const records: { rowid: number | bigint; values: SqliteValue[] }[] = [];
    const visited = new Set<number>();
    function walk(pageNum: number) {
      if (records.length >= maxRows || pageNum < 1 || pageNum > pageCount || visited.has(pageNum)) return;
      visited.add(pageNum);
      const pageStart = (pageNum - 1) * pageSize;
      const hdrOffset = pageNum === 1 ? 100 : 0;
      if (pageStart + hdrOffset + 8 > raw.length) return;
      const pageType = raw[pageStart + hdrOffset];
      const cellCount = view.getUint16(pageStart + hdrOffset + 3, false);
      if (pageType === 0x05) {
        // Interior table b-tree
        const rightMost = view.getUint32(pageStart + hdrOffset + 8, false);
        const ptrBase = pageStart + hdrOffset + 12;
        for (let i = 0; i < cellCount; i++) {
          if (records.length >= maxRows) return;
          const cellOffset = view.getUint16(ptrBase + i * 2, false);
          const childPage = view.getUint32(pageStart + cellOffset, false);
          walk(childPage);
        }
        walk(rightMost);
      } else if (pageType === 0x02) {
        // Interior index b-tree (used by WITHOUT ROWID tables)
        const rightMost = view.getUint32(pageStart + hdrOffset + 8, false);
        const ptrBase = pageStart + hdrOffset + 12;
        for (let i = 0; i < cellCount; i++) {
          if (records.length >= maxRows) return;
          const cellOffset = view.getUint16(ptrBase + i * 2, false);
          const childPage = view.getUint32(pageStart + cellOffset, false);
          walk(childPage);
          if (records.length >= maxRows) return;
          const [payloadSize, p1] = readVarint(raw, pageStart + cellOffset + 4);
          const payload = readPayload(pageStart, p1, payloadSize, true);
          records.push({ rowid: records.length + 1, values: decodeRecord(payload) });
        }
        walk(rightMost);
      } else if (pageType === 0x0a) {
        // Leaf index b-tree (used by WITHOUT ROWID tables)
        const ptrBase = pageStart + hdrOffset + 8;
        for (let i = 0; i < cellCount; i++) {
          if (records.length >= maxRows) return;
          const cellOffset = view.getUint16(ptrBase + i * 2, false);
          const [payloadSize, p1] = readVarint(raw, pageStart + cellOffset);
          const payload = readPayload(pageStart, p1, payloadSize, true);
          records.push({ rowid: records.length + 1, values: decodeRecord(payload) });
        }
      } else if (pageType === 0x0d) {
        // Leaf table b-tree
        const ptrBase = pageStart + hdrOffset + 8;
        for (let i = 0; i < cellCount; i++) {
          if (records.length >= maxRows) return;
          const cellOffset = view.getUint16(ptrBase + i * 2, false);
          let pos = pageStart + cellOffset;
          const [payloadSize, p1] = readVarint(raw, pos);
          const [rowid, p2] = readRowId(raw, p1);
          const payload = readPayload(pageStart, p2, payloadSize);
          records.push({ rowid, values: decodeRecord(payload) });
        }
      }
    }
    walk(rootPage);
    return records;
  }

  const masterRows = scanTable(1, 5000);
  const objects = masterRows.map((r) => ({
    type: String(r.values[0] ?? ''),
    name: String(r.values[1] ?? ''),
    tblName: String(r.values[2] ?? ''),
    rootpage: Number(r.values[3] ?? 0),
    sql: String(r.values[4] ?? ''),
  }));
  const tables = objects.filter((item) => item.type === 'table' && item.rootpage > 0);
  const schemaRows: unknown[][] = [
    ['类型', '名称', '所属表', '根页', '列数', 'DDL 定义'],
    ...objects.map((item) => [
      item.type,
      item.name,
      item.tblName,
      item.rootpage,
      item.type === 'table' ? extractColumnsFromDdl(item.sql).length : '',
      item.sql.replace(/\s+/g, ' ').trim(),
    ]),
  ];

  const chosenName = o.sheet && tables.some((t) => t.name === o.sheet) ? o.sheet : tables[0]?.name ?? '';
  const chosenTable = tables.find((t) => t.name === chosenName);
  const offset = Math.max(0, Number.parseInt(o.offset || '0', 10) || 0);
  const limit = Math.min(5000, Math.max(1, Number.parseInt(o.limit || '500', 10) || 500));
  const filter = (o.query || '').trim().toLowerCase();

  let tableDataCsv = '';
  let tableCountInfo = '';
  if (chosenTable) {
    const { names: cols, integerPkIndex, storageOrder } = extractColumnMetaFromDdl(chosenTable.sql);
    const allRows = scanTable(chosenTable.rootpage, 50001);
    const limited = allRows.length > 50000;
    if (limited) allRows.pop();
    const logical = new Map(storageOrder.map((column, position) => [column, position]));
    const colCount = Math.max(cols.length, allRows[0]?.values.length ?? 0);
    const headers = Array.from({ length: colCount }, (_, i) => cols[i] || `col_${i + 1}`);
    const formatted = allRows.map((r) => {
      const cells = Array.from({ length: colCount }, (_, i) => {
        const val = r.values[logical.get(i) ?? i];
        if (val === null && i === integerPkIndex) return String(r.rowid);
        return formatSqliteValue(val ?? null);
      });
      return cells;
    });
    const matched = filter ? formatted.filter((cells) => cells.some((c) => c.toLowerCase().includes(filter))) : formatted;
    const sliced = matched.slice(offset, offset + limit);
    tableDataCsv = csv([headers, ...sliced]);
    tableCountInfo = `当前表 ${chosenTable.name}：${limited ? '仅扫描前 ' : '共 '}${allRows.length} 行${filter ? `（筛选命中 ${matched.length} 行）` : ''}，${sliced.length ? `导出第 ${offset + 1}–${offset + sliced.length} 行` : '当前范围无数据'}`;
  }

  return {
    summary: [
      `SQLite ${verStr} · ${encodingName} · 页大小 ${pageSize} B · 共 ${pageCount} 页（空闲页 ${freelistCount}）`,
      `表 ${tables.length} 张 · 索引 ${objects.filter((x) => x.type === 'index').length} 个 · 视图 ${objects.filter((x) => x.type === 'view').length} 个 · 触发器 ${objects.filter((x) => x.type === 'trigger').length} 个 · user_version=${userVersion} · app_id=${appId} · schema=${schemaCookie}`,
      tableCountInfo,
    ].filter(Boolean).join('\n'),
    choices: tables.map((t) => t.name),
    rows: csv(schemaRows),
    data: tableDataCsv || undefined,
    ext: 'csv',
  };
}


register(['sqlite-inspect'], async ({ file, options }) => inspectSqlite(await file!.arrayBuffer(), options));
