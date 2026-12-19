import { useMemo, useState } from 'devkit:react';
import { parseCsv } from 'devkit:practical';

export function PointChanges({ text }: { text:string }) {
  const {fields,points} = useMemo(()=>{
    const rows=text.startsWith('{')?[[]]:parseCsv(text,',',true,Number.MAX_SAFE_INTEGER);
    return {fields:rows[0],points:rows.slice(1)};
  },[text]);
  const [cursor, setCursor] = useState(0);
  const index = Math.min(cursor, points.length - 1);
  const current = points[index];
  if (!current || current.length < 6) return null;
  return <section className="geo-point-changes">
    <label>当前坐标 · {index+1} / {points.length}
      <input type="range" min={0} max={points.length-1} value={index} onChange={e=>setCursor(Number(e.target.value))}/>
    </label>
    <div role="status">
      <span>{fields[1]} · {current[1]}, {current[2]}</span>
      <strong>{fields[3]} · {current[3]}, {current[4]}</strong>
      <span>偏移 · {current[5]} 米</span>
    </div>
  </section>;
}
