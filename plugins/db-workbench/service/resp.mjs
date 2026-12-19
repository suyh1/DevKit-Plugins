// Incremental RESP2 parser. Each header/payload is consumed just once, even
// when a response contains nested arrays fragmented across many TCP packets.
export const redisBudget = 4 * 1024 * 1024;
const fail = (message, status = 502) => Object.assign(new Error(message), { status });
const tooLarge = () => fail('Redis 响应过大，请使用游标、范围或更小的 COUNT 分批读取（每批最多 4 MiB）。', 413);

export function createRespReader() {
  let buffer = Buffer.allocUnsafe(4096);
  let used = 0, offset = 0, scan = 0, items = 0;
  const stack = [];
  return (chunk, results, count) => {
    const end = used + chunk.length;
    if (end > redisBudget) throw tooLarge();
    if (end > buffer.length) {
      const next = Buffer.allocUnsafe(Math.min(redisBudget, Math.max(end, buffer.length * 2)));
      buffer.copy(next, 0, 0, used);
      buffer = next;
    }
    chunk.copy(buffer, used);
    used = end;
    const data = buffer.subarray(0, used);
    while (offset < used && results.length < count) {
      const crlf = data.indexOf('\r\n', scan);
      if (crlf < 0) {
        scan = Math.max(offset, used - 1);
        return;
      }
      const prefix = String.fromCharCode(data[offset]);
      const line = data.toString('utf8', offset + 1, crlf);
      const start = crlf + 2;
      let value;
      if (prefix === '-') throw fail('Redis 错误：' + line, 400);
      if (prefix === '+') value = line;
      else if (prefix === ':') value = Number(line);
      else if (prefix === '$' || prefix === '*') {
        if (!/^(?:-1|\d+)$/.test(line)) throw fail('Redis 响应长度无效。');
        const length = Number(line);
        if (length === -1) value = null;
        else if (prefix === '$') {
          const end = start + length;
          if (end + 2 > redisBudget) throw tooLarge();
          if (end + 2 > used) return;
          if (data[end] !== 13 || data[end + 1] !== 10) throw fail('Redis 数据结尾无效。');
          value = data.toString('utf8', start, end);
        } else {
          items += length;
          if (items > 100000 || stack.length >= 32) throw tooLarge();
          if (length) {
            stack.push({ values: [], length });
            scan = offset = start;
            continue;
          }
          value = [];
        }
      } else throw fail('无法解析 Redis 响应前缀：' + prefix);
      scan = offset = prefix === '$' && value !== null ? start + Number(line) + 2 : start;
      while (stack.length) {
        const frame = stack.at(-1);
        frame.values.push(value);
        if (frame.values.length !== frame.length) break;
        value = stack.pop().values;
      }
      if (!stack.length) results.push(value);
    }
  };
}
