import './workspace.css';
import { useActionFocus } from '../../../tool-ui/useActionFocus';
import { exampleRequest, sources } from './request-example';
import { MockCoverage } from './MockCoverage';
type HttpDraft = { name: string; config: string };
import { OptionalPanel } from 'devkit:v1/forms';
import FloatingDetails from 'devkit:v1/FloatingDetails';
import Skeleton from 'devkit:v1/Skeleton';
import { scenarioRules, validField, type FieldHint, type Rule } from '../mock-request.mjs';
import { resolveSchemaObject } from '../schema-reference.mjs';
import MockScenarioRules from './MockScenarioRules';
import MockDatasetEditor, { orderDataset, type Dataset } from './MockDatasetEditor';
import { TextInput } from 'devkit:v1/TextControl';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { collab, useLive, useCollabList, useOperation, type PageProps } from 'devkit:v1/collaboration';
import { Braces, ListTree, Plus, Search, Radio, Save, Copy, KeyRound, History, FileInput, CheckCircle2 } from 'lucide-react';
import MockResponseEditor, { defaultGeneration, type ResponseBody } from './MockResponseEditor';
import { copyText } from 'devkit:v1/clipboard';
import { useBeforeUnload, useConfirmation } from 'devkit:v1/Confirmation';
import { useWorkspaceResource, openWorkspaceLink } from 'devkit:v1/navigation';
import { readEndpoints, type EndpointDefinition } from 'devkit:v1/endpoints';
import { CreateRelated, useRelatedCreation, useWorkspaceGuard } from 'devkit:v1/related';

type Scenario = ResponseBody & {
  name: string;
  status: number;
  delay: number;
  rules?: Rule[];
  queryKey?: string;
  queryValue?: string;
};
type Route = {
  id?: string;
  revision?: number;
  key?: string;
  name: string;
  path: string;
  method: string;
  published: boolean;
  cors: boolean;
  active: number;
  scenarios: Scenario[];
  fields?: FieldHint[];
  project?: string;
  projectKey?: string;
  dataset?: Dataset;
  size?: number;
};
type Summary = Route & { id: string; scenario: string };
type Log = {
  cursor?: string;
  at: number;
  scenario: string;
  method: string;
  status: number;
  delay: number;
  elapsed?: number;
  path?: string;
  reason?: string;
  headers?: Record<string, string>;
  body?: string;
  omitted?: boolean;
  replayable?: boolean;
};
const verbs = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const sample = (): Route => ({
  name: '',
  path: '/orders',
  method: 'GET',
  published: false,
  cors: false,
  active: 0,
  scenarios: [
    { name: '成功', status: 200, delay: 0, ...defaultGeneration, body: '{\n  "items": [{"id": 1}]\n}' },
    { name: '空数据', status: 200, delay: 0, format: 'json', body: '{"items":[]}' },
    { name: '服务异常', status: 503, delay: 800, format: 'json', body: '{"error":"temporarily unavailable"}' },
  ],
});
function mockTemplate(projectName: string, endpoint: EndpointDefinition): Route {
  const next: Route = {
    ...sample(),
    project: projectName.slice(0, 60),
    name: (projectName + ' / ' + endpoint.name).slice(0, 100),
    method: endpoint.method,
    path: endpoint.path.split('?')[0],
  };
  const fields: FieldHint[] = [];
  for (const { location, name } of endpoint.parameters) {
    if (fields.length < 80 && location !== 'cookie' && validField(location, name)) fields.push({ source: location, key: name });
  }
  try {
    const root = JSON.parse(endpoint.requestSchema || '{}');
    let visited = 0;
    function collect(properties: unknown, prefix: string, depth: number) {
      if (!properties || typeof properties !== 'object' || depth > 8) return;
      for (const [name, child] of Object.entries(properties)) {
        if (fields.length >= 80 || ++visited > 512) return;
        const key = prefix + name;
        const nested = resolveSchemaObject(root, child)?.properties;
        if (nested) collect(nested, key + '.', depth + 1);
        else if (validField('body', key)) fields.push({ source: 'body', key });
      }
    }
    collect(resolveSchemaObject(root, root)?.properties, '', 0);
  } catch {
    /* Request definitions may contain a draft schema. Response import is independent. */
  }
  next.fields = fields;
  if (endpoint.responses.length)
    next.scenarios = endpoint.responses.slice(0, 12).map((r) => ({
      name: r.description.slice(0, 60) || r.status,
      status: Number(r.status) || 200,
      delay: 0,
      format: r.contentType.includes('json') ? (!r.example && r.schema ? 'schema' : 'json') : 'text',
      schema: r.schema || undefined,
      body: r.example || (r.contentType.includes('json') ? '{}' : ''),
    }));
  return next;
}

export default function MockService({
  active,
  edit,
  origin,
  onPrepareHttp,
}: PageProps & { origin?: string; onPrepareHttp: (draft: HttpDraft) => void }) {
  const guard = useWorkspaceGuard();
  const list = useCollabList<Summary>('mock', active);
  const resource = useWorkspaceResource('mock');
  const lastResource = useRef(resource);
  const [draft, setDraft] = useState<Route>(),
    [dirty, setDirty] = useState(false),
    [tab, setTab] = useState(0),
    [query, setQuery] = useState('');
  const [settings, setSettings] = useState(false);
  const [panel, setPanel] = useState<'response' | 'calls'>('response');
  const [railHidden, hideRail] = useState(false);
  const [coverage, setCoverage] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [importQuery, searchImports] = useState('');
  const rail = useRef<HTMLElement>(null);
  const [imports, setImports] = useState<Route[]>([]);
  useBeforeUnload(dirty);
  const op = useOperation(),
    confirm = useConfirmation();
  const restoreAction = useActionFocus(op.busy);
  const layout = useRef<HTMLDivElement>(null);
  const removed = useRef('');
  const selected = resource || list.value?.[0]?.id;
  type Detail = { route: Route; history?: Log[]; version: string };
  const cache = useRef<Detail | undefined>(undefined);
  const request = useRef(0);
  const load = useCallback(async () => {
    if (!selected) return;
    const fetchId = ++request.current;
    const prior = cache.current?.route.id === selected ? cache.current : undefined;
    const result = await collab<Detail | { version: string }>('mock', 'read', {
      id: selected,
      sync: true,
      calls: panel === 'calls',
      version: prior?.version,
    });
    const current = 'route' in result ? result : prior;
    if (fetchId === request.current) cache.current = current;
    return current;
  }, [selected, panel]);
  const detail = useLive(active && !!selected && !coverage, load);
  const current = detail.value?.route?.id === selected ? detail.value : undefined;
  const saved = current?.route;
  const row = dirty ? draft : saved;
  const index = Math.min(tab, (row?.scenarios.length || 1) - 1),
    scenario = row?.scenarios[index];
  // The list and the selected route are refreshed separately after removal.
  useLayoutEffect(() => {
    if (!removed.current || op.busy) return;
    if (!active || list.error || detail.error) {
      removed.current = '';
      return;
    }
    if (selected === removed.current || (selected && !current)) return;
    removed.current = '';
    if (!layout.current || document.activeElement !== document.body) return;
    const targets = layout.current.querySelectorAll<HTMLButtonElement>(
      '.mock-records [aria-pressed=true], .mock-directory-toggle, .mock-rail-switch, .mock-empty button',
    );
    Array.from(targets).find((button) => button.getClientRects().length)?.focus();
  }, [active, selected, current, op.busy, list.error, detail.error]);
  const rules = scenario ? scenarioRules(scenario) : [];
  const example = row ? exampleRequest(row.method, row.path, rules) : '';
  const routeLabel = row ? (row.name || '新建接口') + ' · ' + row.method + ' ' + row.path : '';
  const href =
    origin && saved && saved.published
      ? new URL('/mock/' + saved.key + saved.path.replace(/\/(?:\{\w+\}|:\w+)(?=\/|$)/g, '/1'), origin).href
      : '';
  useEffect(() => {
    if (resource && resource !== lastResource.current) {
      setSettings(false);
      lastResource.current = resource;
      setDirty(false);
      setTab(0);
    }
  }, [resource]);
  function patch(values: Partial<Route>) {
    if (row) {
      setDraft({ ...row, ...values });
      setDirty(true);
    }
  }
  function changeScenario(values: Partial<Scenario>) {
    if (row) patch({ scenarios: row.scenarios.map((item, i) => (i === index ? { ...item, ...values } : item)) });
  }
  const leave = () =>
    !dirty ||
    confirm({
      title: '放弃未保存的接口修改？',
      context: routeLabel,
      cancel: '取消',
      detail: '主机仍保留最近保存的接口定义。',
      confirm: '放弃修改',
    });
  async function start(template: Route) {
    if (!(await leave())) return false;
    setPanel('response');
    setListOpen(false);
    setDraft(template);
    setSettings(true);
    setDirty(true);
    setTab(0);
    setImports([]);
    searchImports('');
    const tools = rail.current?.querySelector('details');
    if (tools) tools.open = false;
    return true;
  }
  const finishCreation = useRelatedCreation('mock', active && edit && !op.busy, (_from, resource) => {
    if (!resource || !guard('http')) return;
    void op.run(async () => {
      const [projectId, endpointId] = resource.split(':');
      const projects = await readEndpoints();
      const project = projects.find((item) => item.id === projectId);
      const endpoint = project?.endpoints.find((item) => item.id === endpointId);
      if (!project || !endpoint) throw new Error('接口已移除或当前访客无权访问。');
      if (!verbs.includes(endpoint.method)) throw new Error('模拟服务不支持此请求方法。');
      if (!(await start(mockTemplate(project.name, endpoint)))) finishCreation();
    });
  });
  function openRequest(entry?: Log) {
    if (!saved || !href || !guard('http', 'send')) return;
    const url = entry?.path ? new URL('/mock/' + saved.key + entry.path, href).href : href;
    const config = JSON.stringify(
      { method: entry?.method ?? saved.method, url, headers: entry?.headers ?? {}, body: entry?.body },
      null,
      2,
    );
    onPrepareHttp({ name: saved.name, config });
    openWorkspaceLink('http');
  }
  const matches = (list.value || []).filter((item) =>
    [item.name, item.path, item.method, item.project, item.scenario].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  const candidates = imports.filter((item) =>
    [item.name, item.method, item.path].join(' ').toLowerCase().includes(importQuery.trim().toLowerCase()),
  );
  if (coverage && active && !list.error && list.value) return <MockCoverage routes={list.value} close={() => setCoverage(false)} />;
  const publish = row && (
    <fieldset disabled={!edit || op.busy}>
      <div className="mock-publish">
        <label className="collab-check">
          <input
            role="switch"
            className="liquid-toggle"
            type="checkbox"
            checked={row.cors}
            onChange={(e) => patch({ cors: e.target.checked })}
          />
          允许跨域调用
        </label>
        <label className="collab-check">
          <input
            role="switch"
            className="liquid-toggle"
            type="checkbox"
            checked={row.published}
            onChange={(e) => patch({ published: e.target.checked })}
          />
          发布到局域网，持调用地址即可访问
        </label>
      </div>
    </fieldset>
  );
  const notice = list.error || detail.error || op.message;
  return (
    <div
      ref={layout}
      className="collab-layout mock-layout"
      data-focused={railHidden && !!row}
      data-empty={!row && !!list.value && !list.value.length}
    >
      <OptionalPanel open={listOpen} title="接口列表" close={() => setListOpen(false)}>
        <aside ref={rail} id="mock-directory" className="collab-rail" data-open={listOpen || !row}>
          <div className="collab-bar">
            <h2>
              接口列表 <span className="collab-count">{list.value?.length ?? 0}</span>
            </h2>
            <button
              disabled={!list.value || !!list.error}
              onClick={async () => {
                if (guard('http') && (await leave())) {
                  setDirty(false);
                  setListOpen(false);
                  setCoverage(true);
                }
              }}
            >
              检查覆盖
            </button>
          </div>
          {!!list.value?.length && (
            <label className="collab-search">
              <Search size={16} />
              <TextInput
                aria-label="查找接口"
                placeholder="查找名称、路径或项目"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          )}
          {!!list.value?.length && !matches.length && <p role="status">没有匹配的接口。</p>}
          {matches.length > 0 && (
            <div className="mock-records">
              {matches.map((item) => (
                <button
                  className="collab-record"
                  key={item.id}
                  aria-pressed={row?.id === item.id}
                  onClick={async () => {
                    if (await leave()) {
                      setDirty(false);
                      setTab(0);
                      setListOpen(false);
                      setSettings(false);
                      setPanel('response');
                      openWorkspaceLink('mock', item.id);
                    }
                  }}
                >
                  <span className="route-line">
                    <b>{item.method}</b>
                    <code>{item.path}</code>
                  </span>
                  <small title={[item.name, item.project, item.scenario].filter(Boolean).join(' · ')}>
                    {item.name} ·{item.published ? (item.dataset ? '已发布数据集' : '已发布') : '未发布'}
                  </small>
                </button>
              ))}
            </div>
          )}
          <div className="mock-rail-actions">
            {edit && (
              <FloatingDetails className="mock-library-tools" panelTitle="导入与数据集">
                <summary>导入与数据集</summary>
                <button
                  disabled={op.busy}
                  onClick={() =>
                    guard('http') &&
                    void op.run(async () => {
                      const projects = await readEndpoints();
                      const choices = projects.flatMap((project) =>
                        project.endpoints
                          .filter((endpoint) => verbs.includes(endpoint.method))
                          .map((endpoint) => mockTemplate(project.name, endpoint)),
                      );
                      searchImports('');
                      setImports(choices);
                      return choices.length ? '选择要导入的接口' : 'HTTP 工作台中暂无可导入的接口';
                    })
                  }
                >
                  <FileInput size={15} />从 HTTP 工作台导入
                </button>
                <button
                  disabled={op.busy}
                  onClick={() => void start({ ...sample(), name: '订单数据集', dataset: { ...orderDataset } })}
                >
                  新建项目数据集
                </button>
                <CreateRelated from="mock" page="http">
                  新建 HTTP 接口
                </CreateRelated>
                {!!imports.length && (
                  <div className="mock-candidates">
                    <label className="collab-search">
                      <Search size={15} />
                      <TextInput
                        aria-label="筛选候选接口"
                        placeholder="搜索接口名称和路径"
                        value={importQuery}
                        onChange={(e) => searchImports(e.target.value)}
                      />
                    </label>
                    <div>
                      {candidates.map((item, i) => (
                        <button key={i} title={item.method + ' ' + item.path} disabled={op.busy} onClick={() => void start(item)}>
                          {item.name}
                        </button>
                      ))}
                      {!candidates.length && <p role="status">无匹配接口</p>}
                    </div>
                  </div>
                )}
              </FloatingDetails>
            )}
            {edit && !!list.value?.length && (
              <button disabled={op.busy} onClick={() => void start(sample())}>
                <Plus size={15} />
                新建接口
              </button>
            )}
          </div>
        </aside>
      </OptionalPanel>
      <section className="collab-detail">
        {notice && (
          <p className="mock-notice" role="status">
            {notice}
            {(list.error || detail.error) && (
              <button type="button" onClick={() => void (list.error ? list.refresh() : detail.refresh())}>
                重新读取接口
              </button>
            )}
          </p>
        )}
        {!row && !list.value ? (
          !list.error && <Skeleton kind="list" label="正在读取模拟接口" />
        ) : !row || !scenario ? (
          <div className="collab-empty mock-empty">
            <ListTree size={40} />
            <strong>{list.value?.length ? '选择一个接口' : '还没有模拟接口'}</strong>
            <p>{edit ? '创建接口并定义响应，供同一局域网内的应用调用。' : '已发布接口的调用地址与响应场景将在这里显示。'}</p>
            {edit && !list.value?.length && (
              <button className="primary-button" onClick={() => void start(sample())}>
                <Plus size={16} />
                创建第一个接口
              </button>
            )}
          </div>
        ) : (
          <>
            <header className="mock-heading">
              {row && (
                <button
                  className="mock-directory-toggle"
                  aria-expanded={listOpen}
                  aria-controls="mock-directory"
                  onClick={() => setListOpen(!listOpen)}
                >
                  <ListTree size={17} />
                  接口列表 <span className="collab-count">{list.value?.length ?? 0}</span>
                </button>
              )}
              <div>
                <span className="request-method">{row.method}</span>
                <h2 className="sr-only">{row.name || '新建模拟接口'}</h2>
                <code className="mock-current-path" title={row.path}>
                  {row.path}
                </code>
              </div>
              <span className="mock-state" data-dirty={dirty} data-published={!dirty && !!saved?.published && row.id === saved.id}>
                {dirty ? '有未保存修改' : saved?.published ? '已发布' : '草稿'}
              </span>
              {edit && (
                <div className="collab-actions mock-save">
                  <button
                    className="primary-button"
                    disabled={!dirty || op.busy}
                    onClick={() =>
                      void op.run(async () => {
                        const result = await collab<Route>('mock', row.id ? 'save' : 'create', row);
                        setSettings(false);
                        setDirty(false);
                        setPanel(result.published ? 'calls' : 'response');
                        if (!finishCreation()) openWorkspaceLink('mock', result.id);
                        await list.refresh();
                        if (selected === result.id) await detail.refresh();
                        return '接口已保存';
                      })
                    }
                  >
                    <Save size={16} />
                    {row.published ? '保存并发布' : '保存接口'}
                  </button>
                  {dirty && (
                    <button
                      onClick={async () => {
                        if (
                          !(await confirm({
                            title: '放弃模拟接口草稿？',
                            context: routeLabel,
                            detail: row.id ? '仅丢弃本地修改，恢复主机上最近保存的接口。' : '此接口尚未保存，放弃后不再保留草稿。',
                            confirm: '放弃草稿',
                            cancel: '继续编辑',
                          }))
                        )
                          return;
                        setSettings(false);
                        setDirty(false);
                        setTab(0);
                        finishCreation();
                      }}
                    >
                      放弃草稿
                    </button>
                  )}
                </div>
              )}
            </header>
            <nav className="mock-sections" aria-label="接口详情">
              <button className="mock-rail-switch" aria-expanded={!railHidden} onClick={() => hideRail(!railHidden)}>
                {railHidden ? '显示目录' : '收起目录'}
              </button>
              <button aria-pressed={!row.id || panel === 'response'} onClick={() => setPanel('response')}>
                <Braces size={16} />
                响应配置
              </button>
              {saved && row.id === saved.id && (
                <button aria-pressed={panel === 'calls'} onClick={() => setPanel('calls')}>
                  <Radio size={16} />
                  调用与记录
                </button>
              )}
              {panel === 'response' && (
                <button type="button" aria-expanded={settings} onClick={() => setSettings(!settings)}>
                  接口设置
                </button>
              )}
              {edit && !row.dataset && panel === 'response' && (
                <button
                  disabled={op.busy || row.scenarios.length >= 12}
                  onClick={() => {
                    patch({
                      scenarios: [...row.scenarios, { ...sample().scenarios[0], name: '新场景' }],
                    });
                    setTab(row.scenarios.length);
                  }}
                >
                  <Plus size={14} />
                  添加场景
                </button>
              )}
            </nav>
            {(!saved || row.id !== saved.id || panel === 'response') && (
              <div className="mock-editor">
                <section className="mock-route" hidden={!settings} aria-label="接口设置">
                  <fieldset disabled={!edit || op.busy}>
                    <div className="collab-fields">
                      <label>
                        接口名称
                        <TextInput value={row.name} maxLength={100} onChange={(e) => patch({ name: e.target.value })} />
                      </label>
                      <label>
                        方法
                        <select disabled={!!row.dataset} value={row.method} onChange={(e) => patch({ method: e.target.value })}>
                          {verbs.map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        路径
                        <TextInput value={row.path} onChange={(e) => patch({ path: e.target.value })} />
                      </label>
                      <label>
                        所属项目{row.dataset ? '（必填）' : '（可选）'}
                        <input
                          list="mock-project-names"
                          maxLength={60}
                          value={row.project || ''}
                          onChange={(e) => patch({ project: e.target.value })}
                          placeholder="选择或输入项目名称"
                        />
                        <datalist id="mock-project-names">
                          {[...new Set(list.value?.map((item) => item.project).filter(Boolean))].map((name) => (
                            <option value={name} key={name} />
                          ))}
                        </datalist>
                      </label>
                    </div>
                  </fieldset>
                  {edit && (
                    <div className="collab-actions">
                      {' '}
                      {!dirty && saved && selected && (
                        <button
                          onClick={() =>
                            void op.run(async () => {
                              if (
                                !(await confirm({
                                  title: '删除模拟接口？',
                                  context: saved.name,
                                  detail:
                                    saved.method +
                                    ' ' +
                                    saved.path +
                                    '\n移除　独立调用地址、场景和调用记录。' +
                                    (saved.dataset ? '\n移除　数据集及其当前记录。' : ''),
                                  confirm: '删除',
                                }))
                              )
                                return;
                              await collab('mock', 'remove', { id: saved.id, revision: saved.revision });
                              const position = matches.findIndex((item) => item.id === saved.id);
                              const next = position >= 0 ? (matches[position + 1] ?? matches[position - 1]) : undefined;
                              await list.refresh();
                              setTab(0);
                              removed.current = selected;
                              openWorkspaceLink('mock', next?.id);
                            })
                          }
                        >
                          删除接口
                        </button>
                      )}
                    </div>
                  )}
                </section>
                {row.dataset ? (
                  <>
                    <MockDatasetEditor
                      project={row.project}
                      dataset={row.dataset}
                      saved={!!row.id}
                      size={saved?.size}
                      disabled={!edit || op.busy}
                      change={(dataset) => patch({ dataset })}
                      reset={
                        edit
                          ? () =>
                              void op.run(async () => {
                                restoreAction();
                                if (dirty) throw new Error('请先保存或放弃接口草稿。');
                                if (
                                  !(await confirm({
                                    title: '恢复初始数据？',
                                    context: row.name,
                                    detail: '恢复　首次生成的全部记录。\n覆盖　之后的新增、修改和删除操作。',
                                    confirm: '恢复数据',
                                  }))
                                )
                                  return;
                                await collab('mock', 'reset', { id: row.id, revision: row.revision });
                                await detail.refresh();
                                return '数据集已恢复';
                              })
                          : undefined
                      }
                    />
                    {publish}
                  </>
                ) : (
                  <>
                    <section className="mock-scenarios" aria-label="响应场景">
                      {dirty && saved?.published && saved.id === row.id && (
                        <small>已发布默认场景 · {saved.scenarios[saved.active].name}</small>
                      )}
                      <div className="mock-choices">
                        {row.scenarios.map((item, i) => {
                          const first = scenarioRules(item)[0];
                          const active = row.active === i;
                          return (
                            <button key={i} type="button" aria-pressed={index === i} onClick={() => setTab(i)}>
                              <strong>{item.name || '未命名场景'}</strong>
                              <span>
                                {active && (
                                  <>
                                    <CheckCircle2 size={13} />
                                    {dirty ? '草稿默认' : saved?.published ? '生效' : '默认'}
                                  </>
                                )}
                              </span>
                              <small>{first ? first.key + ' = ' + first.value : active ? '默认响应' : '无条件'}</small>
                              <small>
                                <code data-family={Math.floor(item.status / 100)}>{item.status}</code>
                                {item.delay} ms
                              </small>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                    <div className="mock-stage">
                      <MockResponseEditor
                        publish={publish}
                        key={(row.id || 'draft') + ':' + index}
                        scenario={scenario}
                        path={row.path}
                        fields={row.fields}
                        disabled={!edit || op.busy}
                        change={changeScenario}
                      />
                      <aside className="mock-match-card" key={index}>
                        <MockScenarioRules
                          rules={rules}
                          disabled={!edit || op.busy}
                          change={(rules) => changeScenario({ rules, queryKey: '', queryValue: '' })}
                        />
                        <div className="mock-rule-summary">
                          {rules.length ? (
                            rules.map(({ source, key, value }, i) => (
                              <div key={i}>
                                <small>{sources[source]}</small>
                                <div>
                                  <code>{key || '未填字段'}</code> 等于 <code>{value || '空字符串'}</code>
                                </div>
                              </div>
                            ))
                          ) : (
                            <p>{row.active === index ? '未命中其他条件时返回此场景。' : '无匹配条件，设为默认后可返回此场景。'}</p>
                          )}
                        </div>
                        <section className="mock-example">
                          <h3>示例请求</h3>
                          <pre>{example}</pre>
                          <button
                            type="button"
                            onClick={() =>
                              void op.run(async () => {
                                await copyText(example);
                                return '已复制完整示例请求';
                              })
                            }
                          >
                            <Copy size={14} />
                            复制示例
                          </button>
                        </section>
                        <details className="mock-advanced">
                          <summary>
                            场景设置{' '}
                            <small>
                              {scenario.status} · {scenario.delay} ms
                            </small>
                          </summary>
                          <fieldset disabled={!edit || op.busy}>
                            <div className="collab-fields">
                              <label>
                                场景名称
                                <TextInput
                                  value={scenario.name}
                                  maxLength={60}
                                  onChange={(e) => changeScenario({ name: e.target.value })}
                                />
                              </label>
                              <label>
                                状态码
                                <input
                                  type="number"
                                  min={200}
                                  max={599}
                                  value={scenario.status}
                                  onChange={(e) => changeScenario({ status: Number(e.target.value) })}
                                />
                              </label>
                              <label>
                                延迟（ms）
                                <input
                                  type="number"
                                  min={0}
                                  max={10000}
                                  value={scenario.delay}
                                  onChange={(e) => changeScenario({ delay: Number(e.target.value) })}
                                />
                              </label>
                              <div className="delay-stepper">
                                <button
                                  type="button"
                                  aria-label="减少延迟"
                                  onClick={() => changeScenario({ delay: Math.max(0, scenario.delay - 50) })}
                                >
                                  −
                                </button>
                                <input
                                  aria-label="拖动调整延迟"
                                  type="range"
                                  min={0}
                                  max={10000}
                                  value={scenario.delay}
                                  onChange={(e) => changeScenario({ delay: Number(e.target.value) })}
                                />
                                <button
                                  type="button"
                                  aria-label="增加延迟"
                                  onClick={() => changeScenario({ delay: Math.min(10000, scenario.delay + 50) })}
                                >
                                  ＋
                                </button>
                              </div>
                            </div>
                            {edit && (
                              <div className="collab-actions">
                                <button disabled={row.active === index} onClick={() => patch({ active: index })}>
                                  设为默认场景
                                </button>
                                <button
                                  disabled={row.scenarios.length === 1}
                                  onClick={() => {
                                    patch({
                                      scenarios: row.scenarios.filter((_, i) => i !== index),
                                      active: row.active === index ? 0 : row.active - Number(row.active > index),
                                    });
                                    setTab(Math.min(index, row.scenarios.length - 2));
                                  }}
                                >
                                  移除场景
                                </button>
                              </div>
                            )}
                          </fieldset>
                        </details>
                      </aside>
                    </div>
                  </>
                )}
              </div>
            )}
            {saved && row.id === saved.id && panel === 'calls' && (
              <section className="mock-calls">
                <div className="mock-call-head">
                  <h3>调用地址</h3>
                  <span>
                    {saved.method} · {saved.dataset ? '项目数据集' : '默认场景 · ' + saved.scenarios[saved.active].name}
                  </span>
                </div>
                {href ? (
                  <>
                    <code className="collab-url">{href}</code>
                    {saved.projectKey && (
                      <details>
                        <summary>{saved.project} · 项目基础地址</summary>
                        <code className="collab-url">{new URL('/mock/' + saved.projectKey, href).href}</code>
                        <button
                          onClick={() =>
                            void op.run(async () => {
                              await copyText(new URL('/mock/' + saved.projectKey, href).href);
                              return '项目基础地址已复制';
                            })
                          }
                        >
                          复制基础地址
                        </button>
                      </details>
                    )}
                    <div className="collab-actions">
                      <button onClick={() => openRequest()}>用 HTTP 调试打开</button>
                      <button
                        onClick={() =>
                          void op.run(async () => {
                            await copyText(href);
                            return '调用地址已复制';
                          })
                        }
                      >
                        <Copy size={15} />
                        复制调用地址
                      </button>
                      {edit && (
                        <button
                          disabled={dirty || op.busy}
                          onClick={() =>
                            void op.run(async () => {
                              restoreAction();
                              if (
                                !(await confirm({
                                  title: '更换调用地址？',
                                  context: saved.name,
                                  detail:
                                    '独立地址　' +
                                    href +
                                    '\n确认后原地址失效，请更新调用方。' +
                                    (saved.projectKey ? '\n项目基础地址不受影响。' : ''),
                                  confirm: '更换',
                                }))
                              )
                                return;
                              await collab('mock', 'rotate', { id: saved.id, revision: saved.revision });
                              await detail.refresh();
                            })
                          }
                        >
                          <KeyRound size={15} />
                          更换地址
                        </button>
                      )}
                    </div>
                  </>
                ) : (
                  <p>开启栏目共享并发布接口后，这里会显示调用地址。</p>
                )}
                <h3>
                  <History size={17} />
                  最近调用
                </h3>
                <p>只保留最近 30 次调用，敏感字段和过长内容会省略。</p>
                {!current?.history ? <p>正在读取调用…</p> : !current.history.length && <p>等待首次调用。</p>}
                {current?.history
                  ?.slice()
                  .sort((a, b) => b.at - a.at)
                  .map((entry, i) => (
                    <details className="mock-call" key={entry.cursor ?? entry.at + ':' + i}>
                      <summary>
                        <time>{new Date(entry.at).toLocaleTimeString()}</time>
                        <b>{entry.status}</b>
                        <span>
                          {entry.method} {entry.path || entry.scenario}
                        </span>
                        <small>{entry.elapsed ?? entry.delay} ms</small>
                      </summary>
                      <p>
                        {entry.scenario} · {entry.reason || '默认场景'} · 配置延迟 {entry.delay} ms
                      </p>
                      {entry.path && (
                        <pre>
                          {entry.method} {entry.path}
                        </pre>
                      )}
                      {entry.headers && Object.keys(entry.headers).length > 0 && (
                        <details>
                          <summary>请求头</summary>
                          <pre>
                            {Object.entries(entry.headers)
                              .map(([name, value]) => name + ': ' + value)
                              .join('\n')}
                          </pre>
                        </details>
                      )}
                      {entry.body && (
                        <>
                          <h3>请求正文</h3>
                          <pre tabIndex={0}>{entry.body}</pre>
                        </>
                      )}
                      <div className="collab-actions">
                        {entry.omitted && <small>敏感字段、超长或非 JSON 正文已省略。</small>}
                        {entry.replayable && href && <button onClick={() => openRequest(entry)}>带入 HTTP 调试</button>}
                      </div>
                    </details>
                  ))}
              </section>
            )}
          </>
        )}
      </section>
    </div>
  );
}
