import type { TextDesk } from '../../../tool-ui/tool-types';

const choices = new Map([
  ['mysql', 'MySQL'],
  ['postgresql', 'PostgreSQL'],
  ['oracle', 'Oracle'],
  ['dm8', '达梦 DM8'],
  ['kingbase', '人大金仓 KingbaseES'],
  ['sqlite', 'SQLite'],
]);
export function name(key: string) {
  return choices.get(key) || key;
}
export function Direction({ desk, field }: { desk: TextDesk; field: 'source' | 'targetDialect' | 'dialect' }) {
  const label = field === 'source' ? '源方言' : field === 'targetDialect' ? '目标方言' : '数据库方言';
  return (
    <select
      className="sql-direction"
      aria-label={label}
      value={desk.task.options[field]}
      disabled={desk.busy}
      onChange={(e) => desk.option({ [field]: e.target.value }, desk.ready)}
    >
      {[...choices].map(([key, title]) => (
        <option key={key} value={key}>
          {field === 'dialect' && key === 'mysql' ? 'MySQL · InnoDB' : title}
        </option>
      ))}
    </select>
  );
}
