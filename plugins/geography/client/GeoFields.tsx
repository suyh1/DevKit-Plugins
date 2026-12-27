import type { ReactNode } from 'react';
import type { Opt } from '../../../sdk/tool';
import { parseCoordinate } from '../geography';

type Choice = readonly [string, string];
export const orders: Choice[] = [
  ['lon-lat', '经度、纬度'],
  ['lat-lon', '纬度、经度'],
];
export type Settings = { options: Opt; busy: boolean; update(patch: Opt): void };

export function Selection({
  options,
  busy,
  update,
  field,
  label,
  choices,
  caption = false,
}: Settings & {
  field: string;
  label: string;
  choices: Choice[];
  caption?: boolean;
}) {
  const control = (
    <select
      aria-label={label}
      value={options[field]}
      disabled={busy}
      onChange={(event) => update({ [field]: event.target.value })}
    >
      {choices.map(([value, title]) => (
        <option key={value} value={value}>
          {title}
        </option>
      ))}
    </select>
  );
  return caption ? (
    <label className="geo-option">
      {label}
      {control}
    </label>
  ) : (
    control
  );
}

export function Disclosure({
  summary,
  children,
  className = '',
}: {
  summary: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <details
      className={'geo-format ' + className}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && event.currentTarget.open) {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary')?.focus();
        }
      }}
    >
      <summary>{summary}</summary>
      <div className="geo-inline">{children}</div>
    </details>
  );
}

export function Precision(props: Settings) {
  const places = (count: number): Choice[] => Array.from({ length: count + 1 }, (_, i) => [String(i), String(i)]);
  return (
    <Disclosure className="geo-precision" summary={`精度 · ${props.options.decimals} 位`}>
      <Selection {...props} caption field="decimals" label="十进制度小数位" choices={places(10)} />
      <Selection {...props} caption field="seconds" label="秒的小数位" choices={places(6)} />
      <Selection
        {...props}
        caption
        field="style"
        label="度分秒样式"
        choices={[
          ['symbols', '符号 + E/W/N/S'],
          ['chinese', '中文度分秒'],
        ]}
      />
    </Disclosure>
  );
}

// The small graticule illustrates hemispheres only; numerical output always comes from the worker.
export function Compass({ lon, lat }: { lon: string; lat: string }) {
  let point;
  try {
    const x = parseCoordinate(lon, 'lon'),
      y = parseCoordinate(lat, 'lat');
    const vertical = (y * Math.PI) / 180;
    point = {
      x: 86 + Math.cos(vertical) * Math.sin((x * Math.PI) / 360) * 64,
      y: 86 - Math.sin(vertical) * 64,
      title: `${x < 0 ? '西经' : '东经'}${Math.abs(x)}°，${y < 0 ? '南纬' : '北纬'}${Math.abs(y)}°`,
    };
  } catch {
    /* Draft fields can be incomplete. Validation is reported on conversion. */
  }
  return (
    <svg className="geo-compass" viewBox="0 0 172 172" role="img" aria-label={point?.title ?? '经纬方向示意'}>
      <circle cx="86" cy="86" r="65" fill="var(--tint)" stroke="var(--line)" />
      <g stroke="currentColor" opacity=".32" fill="none" strokeWidth=".8">
        {[22, 42, 57].map((r) => (
          <ellipse key={r} cx="86" cy="86" rx={r} ry="65" />
        ))}
        {[-56, -42, -22, 22, 42, 56].map((y) => {
          const width = Math.sqrt(65 ** 2 - y ** 2);
          return <path key={y} d={`M${86 - width} ${86 + y}h${2 * width}`} />;
        })}
      </g>
      <path d="M21 86H151 M86 21V151" stroke="currentColor" />
      <g fill="currentColor" textAnchor="middle" fontSize="12">
        <text x="86" y="14">
          N
        </text>
        <text x="86" y="168">
          S
        </text>
        <text x="10" y="90">
          W
        </text>
        <text x="162" y="90">
          E
        </text>
      </g>
      {point && (
        <circle cx={point.x} cy={point.y} r="5.5" fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" />
      )}
    </svg>
  );
}
