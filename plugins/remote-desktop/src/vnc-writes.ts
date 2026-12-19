// RFB is a byte stream. Keep all key releases and pointer transitions in order,
// coalescing sends within a turn and while the previous write is in flight.
const maxChunk = 65536;
export class VncWrites {
  private pending: { buffer: Uint8Array; length: number; since: number }[] = [];
  private writing = false;
  private closed = false;
  private queued = 0;
  get bufferedAmount() { return this.queued; }
  get queueDelayMs() {
    const first = this.pending[0];
    return first ? Math.round(performance.now() - first.since) : 0;
  }
  constructor(private write: (data: Uint8Array) => Promise<unknown>, private fail: (error: unknown) => void) {}

  send(bytes: Uint8Array) {
    if (this.closed || !bytes.length) return;
    if (this.queued + bytes.length > 44 * 1024 * 1024) {
      this.fail(new Error('VNC 输入积压，请重新连接。'));
      this.close();
      return;
    }
    this.queued += bytes.length;
    // noVNC immediately reuses its source buffer. Copy before returning.
    for (let offset = 0; offset < bytes.length;) {
      let last = this.pending.at(-1);
      if (!last || last.length === maxChunk) {
        const size = Math.min(maxChunk, Math.max(256, bytes.length - offset));
        last = { buffer: new Uint8Array(size), length: 0, since: performance.now() };
        this.pending.push(last);
      }
      const count = Math.min(maxChunk - last.length, bytes.length - offset);
      if (last.length + count > last.buffer.length) {
        const larger = new Uint8Array(Math.min(maxChunk, Math.max(last.length + count, last.buffer.length * 2)));
        larger.set(last.buffer);
        last.buffer = larger;
      }
      last.buffer.set(bytes.subarray(offset, offset + count), last.length);
      last.length += count;
      offset += count;
    }
    if (!this.writing) {
      this.writing = true;
      queueMicrotask(() => void this.drain());
    }
  }

  private async drain() {
    try {
      while (this.pending.length) {
        const { buffer, length } = this.pending.shift()!;
        await this.write(buffer.subarray(0, length));
        if (!this.closed) this.queued -= length;
      }
    } catch (error) {
      if (!this.closed) this.fail(error);
      this.close();
    } finally { this.writing = false; }
  }

  close() {
    this.closed = true;
    this.pending.length = 0;
    this.queued = 0;
  }
}
