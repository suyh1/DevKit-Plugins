import { useMemo, useState, useEffect } from 'devkit:react';
import { TextInput } from 'devkit:TextControl';
import { DataActions, reportRows, useSources } from '../../../tool-ui/TextReports';
import type { TextDesk } from '../../../tool-ui/tool-types';
import { mavenVersions } from '../inspection';

type Path = ReturnType<typeof mavenVersions>[number];

function route(item: string) {
  const [group, name, ...rest] = item.split(':');
  if (!name) return item;
  const scoped = /^(?:test|import|system|provided|compile|runtime)$/.test(rest.at(-1) ?? '');
  const version = rest.at(scoped ? -2 : -1) ?? '';
  return group + ':' + name + ':' + version;
}

function Branch({
  item,
  selected,
  select,
  compact,
  order,
}: {
  item: Path;
  selected: boolean;
  select: () => void;
  compact: boolean;
  order: number;
}) {
  const path = item.path.split(' → ');
  const title = item.depth === 0 ? '根项目' : item.depth === 1 ? '直接依赖' : '传递依赖';
  const label = title + ' · ' + item.version + ' · ' + item.status;
  return (
    <article className="jm-branch" data-active={selected}>
      <header className="tr-head">
        {compact ? (
          <button
            type="button"
            className="text-button"
            aria-label={label}
            aria-pressed={selected}
            onClick={select}
          >
            路径 {order + 1}
          </button>
        ) : (
          <h3>路径 {order + 1}</h3>
        )}
        <small>{title}</small>
        <b className="tr-value" data-tone={item.conflict ? 'warn' : 'good'}>
          {item.status}
        </b>
      </header>
      <ol>
        {path.map((step, i) => (
          <li key={i}>
            <b>{route(step)}</b>
            <small>{i === 0 ? '根项目' : i === 1 ? '直接引入' : '传递引入'}</small>
            <code>{step}</code>
          </li>
        ))}
      </ol>
      {item.note && (
        <p>
          {item.conflict && <>冲突省略 · 采用 {item.conflict} · </>}
          {item.note}
        </p>
      )}
    </article>
  );
}

export function Maven(desk: TextDesk) {
  const { task, ready, Frame, Code, narrow, maximized, option } = desk;
  const scope = task.options.query ?? '';
  const [query, find] = useState('');
  const [group, choose] = useState<string>();
  const [row, pick] = useState<number>();
  const [limit, show] = useState(80);
  const [advanced, more] = useState(false);
  useEffect(() => {
    find('');
    choose(undefined);
    pick(undefined);
    show(80);
  }, [task.input, scope]);
  const records = useMemo(
    () => (ready ? mavenVersions(reportRows(task.output), task.input, scope) : []),
    [task.output, ready, task.input, scope],
  );
  const buckets = useMemo(() => {
    const groups = new Map<string, Path[]>();
    const needle = query.trim().toLocaleLowerCase();
    for (const item of records) {
      if (needle && !item.coordinate.toLocaleLowerCase().includes(needle)) continue;
      const list = groups.get(item.name) ?? [];
      list.push(item);
      groups.set(item.name, list);
    }
    return groups;
  }, [records, query]);
  const selected =
    group && buckets.has(group)
      ? group
      : ([...buckets].find(([, paths]) => paths.length > 1)?.[0] ?? [...buckets.keys()][0]);
  const items = buckets.get(selected) ?? [];
  const current = items.find((item) => item.index === row) ?? items[0];
  const compact = items.length <= 2;
  const docs = useSources(desk, {
    title: '依赖树',
    meta: scope ? '范围 · ' + scope : '完整依赖树',
    pinned: !narrow,
  });
  function locate() {
    if (!current) return;
    docs.reveal('input', current.pos);
  }
  const actions = current && (
    <div className="tr-foot">
      <code>{current.path}</code>
      <button type="button" className="text-button" onClick={() => desk.copy(current.path)}>
        复制依赖路径
      </button>
      <button type="button" className="text-button" onClick={locate}>
        定位原文第 {current.line} 行
      </button>
    </div>
  );
  return (
    <Frame
      outputLabel="依赖来源"
      inputLabel="依赖树原文"
      settings={docs.strip}
      commands={desk.largeReport}
      extra={<><span>匹配 {Array.from(buckets.values()).reduce((total, group) => total + group.length, 0)} / {records.length} 条路径</span>
        <DataActions desk={desk} label="复制全部" exportLabel="导出全部依赖路径 CSV" /></>}
      onShow={docs.onShow}
      accept=".txt,.log"
      showRouting={false}
    >
      {ready && !maximized && (
        <section className="report-card jm-view output-card" tabIndex={-1}>
          <header className="tr-head">
            <h2>{current ? current.name + ' · ' + items.length + ' 条来源' : '依赖来源'}</h2>
            {buckets.size > 1 && (
              <select
                aria-label="查看组件"
                value={selected}
                onChange={(e) => {
                  choose(e.target.value);
                  pick(undefined);
                  show(80);
                }}
              >
                {[...buckets].map(([name, paths]) => (
                  <option key={name} value={name}>
                    {name} · {paths.length}
                  </option>
                ))}
              </select>
            )}
            <TextInput
              type="search"
              aria-label="查找组件或版本"
              placeholder="查找组件或版本"
              value={query}
              onChange={(e) => {
                find(e.target.value);
                show(80);
              }}
            />
          </header>
          {!current ? (
            <p className="tr-pad" role="status">
              {query ? '没有匹配的组件或版本。' : '指定分析范围内没有可用坐标。'}
            </p>
          ) : (
            <div className={'jm-body ' + (!compact || items.length === 2 ? 'tr-columns' : 'tr-stack')}>
              {compact ? (
                items.map((item, order) => (
                  <Branch
                    key={item.index}
                    order={order}
                    item={item}
                    selected={current === item}
                    select={() => pick(item.index)}
                    compact
                  />
                ))
              ) : (
                <>
                  <div>
                    <div className="jm-labels">
                      <span>路径</span>
                      <span>直接引入组件</span>
                      <span>版本</span>
                      <span>结果</span>
                    </div>
                    <div className="tr-list jm-list">
                      {items.slice(0, limit).map((item, order) => {
                        const steps = item.path.split(' → ');
                        return (
                          <button
                            type="button"
                            key={item.index}
                            aria-pressed={current === item}
                            onClick={() => pick(item.index)}
                          >
                            <span>{order + 1}</span>
                            <span>{route(steps[1] ?? steps[0])}</span>
                            <code>{item.version}</code>
                            <span className="tr-value" data-tone={item.conflict ? 'warn' : 'good'}>
                              {item.status}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {items.length > limit && (
                      <button type="button" className="text-button" onClick={() => show(limit + 80)}>
                        再显示 80 条
                      </button>
                    )}
                  </div>
                  <Branch
                    order={items.indexOf(current)}
                    item={current}
                    selected
                    compact={false}
                    select={() => {}}
                  />
                </>
              )}
            </div>
          )}
          {actions}
        </section>
      )}
      <Code
        side="input"
        title="依赖树原文"
        language="text"
        highlight={current?.line}
        hidden={narrow && ready && !docs.visible('input')}
        actions={
          <button type="button" className="text-button" aria-expanded={advanced} onClick={() => more(!advanced)}>
            高级范围{scope ? ' · 已限定' : ''}
          </button>
        }
        heading={
          advanced && (
            <div className="rp-line tr-pad jm-scope">
              <label>
                分析范围{' '}
                <TextInput
                  aria-label="筛选坐标或冲突说明"
                  placeholder="留空分析完整依赖树"
                  disabled={desk.busy}
                  value={scope}
                  onChange={(e) => option({ query: e.target.value })}
                />
              </label>
              <button
                type="button"
                className="text-button"
                disabled={!scope}
                onClick={() => option({ query: '' })}
              >
                清除范围
              </button>
              <small>仅在分析时生效，结果搜索不改变导出范围。</small>
            </div>
          )
        }
        placeholder="粘贴 Maven dependency:tree 输出"
      />
    </Frame>
  );
}
