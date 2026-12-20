const MAX_ROWS = 300;
const MAX_ENDPOINT_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_BYTES = 16 * 1024 * 1024;
export const MAX_DECODE_BYTES = 64 * 1024;

export function createFrameHistory() {
  const profiles = new Map();
  const oldest = new Map();
  const evictions = new Map();
  let total = 0;

  // Both eviction policies remove the oldest frame of its endpoint.
  function evict(id) {
    const profile = profiles.get(id);
    const reason = profile.rows.length > MAX_ROWS ? 'rows' : 'bytes';
    const counts = evictions.get(id) ?? { rows: 0, bytes: 0 };
    counts[reason]++;
    evictions.set(id, counts);
    const frame = profile.rows.pop();
    oldest.delete(frame.header.id);
    total -= frame.cost;
    profile.bytes -= frame.cost;
    if (!profile.rows.length) profiles.delete(id);
  }

  return {
    evictions(id) { return evictions.get(id); },
    rows(id) { return profiles.get(id)?.rows ?? []; },
    add(id, header, bytes, fields) {
      // Copy the retained prefix, never hold a slice of a large socket buffer.
      // Committed configuration updates replace field arrays, so old frames
      // share their original template across edits and removals.
      const raw = Buffer.from(bytes.subarray(0, fields.length ? MAX_DECODE_BYTES : 4096));
      const cost = raw.length + 192 + 2 * header.peer.length;
      const profile = profiles.get(id) ?? { rows: [], bytes: 0 };
      profile.rows.unshift({ header, raw, fields, cost });
      profiles.set(id, profile);
      oldest.set(header.id, id);
      profile.bytes += cost;
      total += cost;
      while (profile.rows.length > MAX_ROWS || profile.bytes > MAX_ENDPOINT_BYTES) evict(id);
      while (total > MAX_TOTAL_BYTES) evict(oldest.values().next().value);
    },
    clear(id) {
      evictions.delete(id);
      const profile = profiles.get(id);
      if (!profile) return;
      for (const row of profile.rows) oldest.delete(row.header.id);
      total -= profile.bytes;
      profiles.delete(id);
    },
  };
}
