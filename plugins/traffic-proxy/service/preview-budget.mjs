// Account for UTF-16 strings conservatively, including replay bytes held as
// base64. A marked capture may also be in the live list, but counts only once.
export function createPreviewBudget(limit = 32 * 1024 * 1024) {
  const recent = new Map(), pinned = new Map();
  let used = 0;
  function remove(row) {
    const pool = pinned.has(row) ? pinned : recent;
    const bytes = pool.get(row) ?? 0;
    if (pool.delete(row)) used -= bytes;
  }
  function evict(row) {
    remove(row);
    const reason = '正文预览已释放（代理共享内存达到上限）';
    if (row.reqBody || row.reqBodyBase64) {
      row.reqBody = '';
      delete row.reqBodyBase64;
      row.reqBodyNote = reason;
      row.reqBodyIncomplete = true;
    }
    if (row.resBody) {
      row.resBody = '';
      row.resBodyNote = reason;
    }
  }
  return {
    add(row) {
      const bytes = 2 * ((row.reqBody?.length ?? 0) + (row.reqBodyBase64?.length ?? 0) + (row.resBody?.length ?? 0));
      if (!bytes) return;
      recent.set(row, bytes);
      used += bytes;
      // Prefer marked records, but keep the newest request inspectable.
      while (used > limit) {
        const first = recent.keys().next().value;
        evict(first === row ? pinned.keys().next().value ?? row : first);
      }
    },
    mark(row, marked) {
      const from = marked ? recent : pinned;
      const to = marked ? pinned : recent;
      const bytes = from.get(row);
      if (from.delete(row)) to.set(row, bytes);
    },
    remove,
  };
}
