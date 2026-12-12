export function transform(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  return [...new Set(lines)].join('\n');
}
