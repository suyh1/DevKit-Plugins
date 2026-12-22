// Infer missing glyphs from PDF fonts or encoding errors only in DMS unit positions.
// Exact matches require all three marks. Explicit fields also accept 116:23:28.68.
const unknownMark = '[\ue000-\uf8ff]|\ufffd{1,3}';
const dmsFields = (colon = '') =>
  `([+-]?\\d{1,9})\\s*(?:[°度oOdD*\`${colon}]|${unknownMark})\\s*` +
  `(\\d{1,9})\\s*(?:[′分\`${colon}]|${unknownMark})\\s*` +
  '(\\d{1,9}(?:\\.\\d{1,12})?)\\s*';
const secondsMark = `(?:[′\`][^\\S\\r\\n]*[′\`]|[″秒]|${unknownMark})`;
const dmsBody = dmsFields() + secondsMark;
export const dmsField = new RegExp(`^${dmsFields(':')}${secondsMark}?$`);
const direction = '(?:东经|西经|北纬|南纬|[NSEW](?![A-Za-z]))';
const labels = '(?:经度|纬度)';
export const role = `${direction}|${labels}`;
// A direction followed by another angle is its prefix, not the previous angle's suffix.
const suffixDirection = `(?:${direction})(?![ \\t]*(?::[ \\t]*)?[+-]?\\d)`;
export const angleToken = `(?:(?:${role})\\s*(?::\\s*)?${dmsBody}(?:[ \\t]*${suffixDirection})?|${dmsBody}(?:[ \\t]*${direction})?)`;
// Keep UTF-16 offsets intact for source excerpts, line numbers and reusing pasted fields.
export const normal = (text: string) => text.replace(/[！-～]/g, char => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
  .replace(/東/g, '东').replace(/經/g, '经').replace(/緯/g, '纬')
  // UTF-8 degree and prime marks pasted through Latin-1 or Windows-1252.
  .replace(/Â(?=[°º´])/g, ' ').replace(/â[€\u0080]²/g, '  ′').replace(/â[€\u0080]³/g, '  ″')
  .replace(/[º˚⁰ᵒᴼ∘○◦〇◯゜￮⸰˳\u030a]/g, '°')
  .replace(/['‘’‚‛ʼʹ´ˊˋʽʻˈˌ‵❛❜ꞌ\u0300\u0301]/g, '′')
  .replace(/["“”„‟ʺ‶˝ˮ〃〝〞〟❝❞\u030b\u030f]/g, '″')
  .replace(/[\u200b-\u200f\u2060\u2063]/g, ' ').replace(/[−﹣]/g, '-');

// Match the known grammar first. Restrict inference to the gaps between known
// angles so that a nearby row number cannot displace a perfectly good coordinate.
export type DmsCandidate = {
  start: number; end: number; value: string;
  evidence: 'exact' | 'marked' | 'partial' | 'bare';
  directed?: boolean;
  clockLike?: boolean;
  problem?: string;
};

const horizontal = String.raw`[^\S\r\n]`;
const separator = String.raw`(?:[^\d\r\n,;、]{1,24}|[,;]{2,8})`;
const trailing = String.raw`(?:\([^\p{L}\d\s()]{1,12}\)|\[[^\p{L}\d\s\[\]]{1,12}\]|[,;]{2,8}|[^\p{L}\d\s,.;、。()\[\]+|/−-]{1,24})`;
const startBoundary = String.raw`(?<![0-9A-Za-z.+-])`;

// All three fields stay on one line. Bound the gaps, including broken PDF
// character sequences, and never consume a fraction or the start of another word.
const possibleAngle = [
  startBoundary, `(?:(${role})${horizontal}{0,12}(?::${horizontal}{0,12})?)?`,
  String.raw`([+-]?\d{1,3})(${separator})(\d{1,3})(${separator})(\d{1,3}(?:\.\d{1,12})?)(?!\d|\.\d)`,
  `(?:${horizontal}{0,8}(秒|${trailing})|([sS])(?![a-z]))?`,
  `(?:${horizontal}{0,12}(${direction})(?!\\d))?`,
].join('');

function infer(match: RegExpExecArray, offset: number): DmsCandidate | undefined {
  const [whole, prefix, deg, first, min, second, sec, unit, letterS, endDirection] = match;
  const d = first.trim(), m = second.trim();
  // A single dot may stand for a degree mark, but dotted triples also match
  // version numbers and IP addresses, including their final decimal field.
  if (m.includes('.') || (d.includes('.') && /^[\s:∶/+-]*$/.test(m))) return;
  const english = /^d$/i.test(d) && /^m$/i.test(m) && !!letterS;
  const after = match.input.slice(match.index + whole.length, match.index + whole.length + 24);
  // "E116… N 39…" has two prefixes, while "116…E 39…N" has two suffixes.
  const nextPrefix = prefix && endDirection && /^\s*:?\s*[+-]?\d/.test(after);
  const suffix = nextPrefix ? '' : endDirection ?? (english ? '' : letterS ?? '');
  const directed = Boolean(prefix || suffix);
  const bare = !d && !m && !unit;
  // A row number followed by a marked angle is not its degrees field.
  const rowNumber = !d || (/^[:#)]$/.test(d) || /\s$/.test(first)) && Number(min) >= 60;
  if (!prefix && rowNumber && m && unit && /^\s*\d/.test(after)) return;
  // Ignore prose, dates, clock times, dimensions and arbitrary quantities.
  // A hemisphere or explicit axis can disambiguate otherwise plain separators.
  const unfamiliarLetters = /\p{L}/u.test(d.replace(/^[度do]$/i, '') + m.replace(/^[分m]$/i, ''));
  if (unfamiliarLetters && (d.length > 3 || m.length > 3 || /[年月日时点]|[\s]/.test(d + m))) return;
  const clockLike = !directed && !bare && /^[\s:∶/×x+–—-]+$/i.test(first + second) && !unit?.includes('″');
  if (clockLike && (!d || d !== m || unit || /[×x+–—]/i.test(d))) return;
  if (bare && !directed && (Math.abs(Number(deg)) > 180 || Number(min) >= 60 || Number(sec) >= 60)) return;
  // Two conspicuous nonstandard separators may survive even when the final
  // glyph is lost. A repeated replacement character alone could also be a time.
  const distinct = !/^[度°do]$/i.test(d) && !/^[分′m]$/i.test(m) && !/[.:∶/×*+�-]/.test(d + m);
  const marked = d && m && !unfamiliarLetters && (english || unit || distinct);
  const start = offset + match.index;
  // Some PDFs copy each unit as a single unrelated letter. Keep this case
  // for review unless the input itself provides axis or direction labels.
  const extra = !unit && !suffix && unfamiliarLetters ? /^(?![东西南北经纬])\p{L}(?=[\s,;、。]|$)/u.exec(after)?.[0] :
    d === '。' && m === '。' && after.startsWith('。') ? '。' : '';
  const length = nextPrefix ? whole.slice(0, -endDirection.length).trimEnd().length : whole.length;
  return {
    start, end: start + length + (extra?.length ?? 0),
    value: (prefix ?? '') + deg + '°' + min + '′' + sec + '″' + suffix,
    evidence: marked ? 'marked' : bare ? 'bare' : 'partial',
    directed, clockLike,
    problem: /[+-]/.test(d + m) && !(directed && d === '-' && m === '-') ? '分、秒前有加减号，请核对分隔符和数值。' : undefined,
  };
}

export function dmsCandidates(text: string): DmsCandidate[] {
  const tokens: DmsCandidate[] = [];
  const push = (item: DmsCandidate) => {
    if (tokens.length >= 10_000) throw new Error('坐标候选过多，最多处理 10,000 个角度 / 5,000 对。');
    tokens.push(item);
  };
  const pattern = new RegExp(possibleAngle, 'giu');
  let offset = 0;
  function scanGap(end: number) {
    if (end - offset < 5) return;
    const gap = text.slice(offset, end);
    pattern.lastIndex = 0;
    for (let m; (m = pattern.exec(gap));) {
      const item = infer(m, offset);
      if (item) {
        push(item);
        pattern.lastIndex = item.end - offset;
      } else pattern.lastIndex = m.index + 1;
    }
  }
  for (const m of text.matchAll(new RegExp(startBoundary + angleToken, 'gi'))) {
    scanGap(m.index!);
    offset = m.index! + m[0].length;
    push({start: m.index!, end: offset, value: m[0], evidence: 'exact', directed: /[东西南北经纬NSEW]/i.test(m[0])});
  }
  scanGap(text.length);
  return tokens;
}
