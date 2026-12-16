import { DateTime, IANAZone } from 'luxon';
import { register, type Opt } from '../../sdk/tool';

const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function set(expr: string, min: number, max: number, names: string[] = []) {
  const values = new Set<number>();
  function number(v: string) {
    const n = names.includes(v) ? names.indexOf(v) + 1 : /^\d+$/.test(v) ? Number(v) : NaN;
    if (!(n >= min && n <= max)) throw Error('字段必须在 ' + min + ' 至 ' + max + ' 之间。');
    return n;
  }
  for (const part of expr.split(',')) {
    const [range, step, ...more] = part.split('/');
    const stride = step === undefined ? 1 : Number(step);
    if (more.length || (step !== undefined && !/^[1-9]\d*$/.test(step)) || stride > max)
      throw Error('步长无效。');
    const a = range.split('-');
    if (a.length > 2) throw Error('字段范围无效。');
    const start = range === '*' ? min : number(a[0]);
    const end = a.length === 2 ? number(a[1]) : range === '*' || step !== undefined ? max : start;
    if (start > end) throw Error('首版不支持跨界区间，请拆成两个区间。');
    for (let n = start; n <= end; n += stride) values.add(n);
  }
  return [...values].sort((a, b) => a - b);
}
function calendar(dom: string, dow: string) {
  if ((dom === '?') === (dow === '?')) throw Error('日和星期必须恰有一项为 ?。');
  if (dom !== '?') {
    const lw = /^L(?:-(\d{1,2}))?(W)?$/.exec(dom),
      work = /^(\d{1,2})W$/.exec(dom);
    if (!lw && !work) {
      const dates = set(dom, 1, 31);
      return (d: DateTime) => dates.includes(d.day);
    }
    const offset = Number(lw?.[1] || 0);
    if (offset > 30 || (work && (Number(work[1]) < 1 || Number(work[1]) > 31)))
      throw Error('月末偏移或工作日范围无效。');
    return (d: DateTime) => {
      const last = d.daysInMonth!,
        target = work ? Number(work[1]) : last - offset;
      if (target < 1 || target > last) return false;
      if (!work && !lw?.[2]) return d.day === target;
      const weekday = d.set({ day: target }).weekday;
      const adjusted =
        target + (weekday === 6 ? (target === 1 ? 2 : -1) : weekday === 7 ? (target === last ? -2 : 1) : 0);
      return d.day === adjusted;
    };
  }
  const m = /^([1-7]|SUN|MON|TUE|WED|THU|FRI|SAT)(L|#[1-5])$/.exec(dow);
  if (m) {
    const n = set(m[1], 1, 7, days)[0];
    return (d: DateTime) =>
      (d.weekday % 7) + 1 === n &&
      (m[2] === 'L' ? d.day + 7 > d.daysInMonth! : Math.ceil(d.day / 7) === Number(m[2][1]));
  }
  const valid = set(dow === 'L' ? '7' : dow, 1, 7, days);
  return (d: DateTime) => valid.includes((d.weekday % 7) + 1);
}
export function preview(input: string, o: Opt) {
  const f = input.toUpperCase().trim().split(/\s+/);
  if ((f.length !== 6 && f.length !== 7) || input.length > 300)
    throw Error('需要 Quartz 六段或七段表达式。五段请使用 Unix Cron 工具。');
  const seconds = set(f[0], 0, 59),
    minutes = set(f[1], 0, 59),
    hours = set(f[2], 0, 23);
  const month = set(f[4], 1, 12, months),
    year = set(f[6] ?? '*', 1970, 2199),
    matches = calendar(f[3], f[5]);
  const zone = o.zone?.trim() || Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!IANAZone.isValidZone(zone)) throw Error('IANA 时区无效，例如 Asia/Shanghai。');
  const start = o.start?.trim() ? DateTime.fromISO(o.start.trim(), { zone }) : DateTime.now().setZone(zone);
  const count = Number(o.count || 10);
  if (!start.isValid || !Number.isInteger(count) || count < 1 || count > 100)
    throw Error('起点必须是有效 ISO 时间，次数为 1–100。');
  const end = start.plus({ years: 8 });
  const rows: Array<Array<string | number>> = [];
  outer: for (let d = start.startOf('day'); d <= end; d = d.plus({ days: 1 })) {
    if (!year.includes(d.year) || !month.includes(d.month) || !matches(d)) continue;
    for (const hour of hours) {
      if (d.hasSame(start, 'day') && hour < start.hour) continue;
      for (const minute of minutes) {
        // A civil minute in a repeated hour is represented by the later instant,
        // matching GregorianCalendar's standard-time preference. Missing minutes are skipped.
        const minuteStart = d.set({ hour, minute, second: 0, millisecond: 0 });
        if (minuteStart.hour !== hour || minuteStart.minute !== minute) continue;
        const offsets = minuteStart.getPossibleOffsets();
        const base = offsets.at(-1)!;
        if (base.toMillis() + 59000 <= start.toMillis()) continue;
        for (const sec of seconds) {
          const t = base.plus({ seconds: sec });
          if (t <= start || t > end) continue;
          rows.push([
            t.toFormat('yyyy-MM-dd HH:mm:ss'),
            t.toFormat('ZZ'),
            t.toMillis(),
            (f[3] === '?' ? '星期 ' + f[5] : '日期 ' + f[3]) +
              (offsets.length > 1 ? ' · 重复时间取较晚一次' : ''),
          ]);
          if (rows.length >= count) break outer;
        }
      }
    }
  }
  return {
    summary: zone + ' · ' + (rows.length ? rows.length + ' 次触发' : '搜索范围内无结果'),
    message:
      '搜索至 ' +
      end.toISODate() +
      '。问号表示不限定，L 表示最后，W 取月内最近工作日，# 指本月第几次。跳过不存在的时间，重复时间取较晚一次。',
    columns: ['触发时间', 'UTC 偏移', '时间戳（毫秒）', '命中原因'],
    rows,
  };
}
register(['quartz-preview'], ({ input, options }) => JSON.stringify(preview(input, options)));
