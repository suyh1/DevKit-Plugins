import { useMemo, useState } from 'devkit:react';
import { SelectMode } from '../../../tool-ui/TextReports';
import type { TextDesk } from '../../../tool-ui/tool-types';

function Items({ value }: { value: unknown }) {
  const [limit, more] = useState(80);
  if (value === null || typeof value !== 'object') return <code>{JSON.stringify(value)}</code>;
  const keys = Object.keys(value);
  if (!keys.length) return <code>{Array.isArray(value) ? '[]' : '{}'}</code>;
  return (
    <ul>
      {keys.slice(0, limit).map((key) => (
        <Item key={key} label={key} value={(value as Record<string, unknown>)[key]} />
      ))}
      {keys.length > limit && (
        <li>
          <button type="button" className="text-button" onClick={() => more(limit + 80)}>
            再显示 {Math.min(keys.length - limit, 80)} 项
          </button>
        </li>
      )}
    </ul>
  );
}

function Item({ label, value }: { label: string; value: unknown }) {
  const [opened, show] = useState(false);
  const name = <b>{label}</b>;
  if (value !== null && typeof value === 'object') {
    return (
      <li>
        <details onToggle={(e) => show(e.currentTarget.open)}>
          <summary>
            {name} · {Object.keys(value).length} 项
          </summary>
          {opened && <Items value={value} />}
        </details>
      </li>
    );
  }
  return (
    <li>
      {name}
      <Items value={value} />
    </li>
  );
}

export function Decoded({ desk }: { desk: TextDesk }) {
  const { task, Code } = desk;
  const [tree, view] = useState(true);
  const decoded = useMemo(() => JSON.parse(task.output), [task.output]);
  return (
    <Code
      side="output"
      title="JSON 消息"
      language="json"
      copyLabel="复制 JSON"
      actions={
        <SelectMode
          label="解码结果视图"
          choices={[
            ['tree', '结构树'],
            ['raw', '原文'],
          ]}
          active={tree ? 'tree' : 'raw'}
          change={(v) => view(v === 'tree')}
        />
      }
      body={
        tree ? (
          <div className="proto-tree">
            <Items value={decoded} />
          </div>
        ) : undefined
      }
    />
  );
}
