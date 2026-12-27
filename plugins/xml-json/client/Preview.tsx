import { useMemo, useEffect, useRef, useState, useDeferredValue } from 'devkit:react';
import { TaskSurface, Rows, useNarrow } from '../../../tool-ui/TaskSurface';
import { inspectXml, previewTree } from '../inspect';
import { Tree } from './Tree';

function Information({ simple, xml, source }) {
  const counts = source?.counts;
  const warnings =
    counts &&
    [
      counts.comment && counts.comment + ' 条注释',
      counts.cdata && counts.cdata + ' 处 CDATA 类型',
      counts.mixed && counts.mixed + ' 处混排顺序',
      counts.instruction && counts.instruction + ' 条处理指令',
    ].filter(Boolean);
  return (
    <div className="dk-line dk-foot xj-note">
      {simple ? (
        <>
          <b>简化</b> 按名称分组，属性放在 @，文本放在 #text。
        </>
      ) : (
        <>
          <b>结构</b> 保留命名空间、属性、注释、CDATA 和节点顺序。
        </>
      )}
      {warnings?.length > 0 ? (
        <span className={simple ? 'dk-tag dk-caution' : ''}>简化会丢失{warnings.join('、')}。</span>
      ) : simple && (!xml || !source) ? (
        <span>简化无法还原注释、混排顺序和 CDATA 类型。</span>
      ) : null}
    </div>
  );
}

function Output({ tree, result, target, jump, copy, save }) {
  const [code, switchView] = useState(false);
  const preview = result.preview.replace(/[\uD800-\uDBFF]$/, '');
  const trimmed = preview.length < result.export.length;
  return (
    <section className="dk-card">
      <div className="dk-bar dk-head">
        <h2>{target}</h2>
        {tree && (
          <>
            <button
              type="button"
              className="dk-button dk-end"
              aria-pressed={!code}
              onClick={() => switchView(false)}
            >
              树视图
            </button>
            <button type="button" className="dk-button" aria-pressed={code} onClick={() => switchView(true)}>
              源码
            </button>
          </>
        )}
      </div>
      {tree && (
        <div hidden={code}>
          <Tree tree={tree} jump={jump} />
        </div>
      )}
      {(code || !tree) && <Rows text={preview} />}
      <div className="dk-bar dk-foot">
        <small>
          源码预览 {preview.length} / {result.export.length} 字符
        </small>
        <button type="button" className="dk-button dk-end" onClick={() => copy(result.export)}>
          复制完整 {target}
        </button>
        <button
          type="button"
          className="secondary-button"
          onClick={() => save(result.export, 'xml-json.' + result.extension)}
        >
          另存 {target} .{result.extension}
        </button>
      </div>
      {trimmed && (
        <small className="dk-line xj-limit">源码仅显示前 {preview.length} 字符，复制与另存均包含完整内容。</small>
      )}
    </section>
  );
}

export function Preview(props) {
  const {
    actions: { sample, status, headingActions, executeAs, error, receipt },
    task,
    result,
    source,
    locate,
    pick,
    edit,
    option,
    save,
    copy,
    o,
    busy,
  } = props;
  const root = useRef(null);
  const narrow = useNarrow(root, 900);
  const [output, show] = useState(false);
  const xml = o.direction !== 'json',
    simple = o.mode === 'simple',
    target = xml ? 'JSON' : 'XML';
  const input = useDeferredValue(task.input);
  const raw = result ? task.input : input;
  const doc = useMemo(() => (xml ? inspectXml(raw) : null), [xml, raw]);
  const tree = useMemo(
    () => (result ? previewTree(task.input, result.export, xml, simple, doc) : null),
    [result, xml, simple, doc],
  );
  useEffect(() => {
    show(!!result && narrow);
  }, [result]);
  const switchInput = () => {
    edit({ input: result.export, fileName: '', options: { ...o, direction: xml ? 'json' : 'xml' } });
    show(false);
  };
  const reading = !!result && narrow && output;
  function jump(line) {
    show(false);
    locate(line, false, undefined, undefined, () => show(true));
  }
  return (
    <TaskSurface
      root={root}
      className="xj"
      actions={
        <>
          <select
            aria-label="转换方向"
            disabled={busy}
            value={o.direction}
            onChange={(e) => option('direction', e.target.value)}
          >
            <option value="xml">XML → JSON</option>
            <option value="json">JSON → XML</option>
          </select>
          <div className="xj-mode" role="group" aria-label="转换方式">
            <button
              type="button"
              className="dk-button"
              aria-pressed={!simple}
              disabled={busy}
              onClick={() => {
                if (simple) option('mode', 'tree');
              }}
            >
              结构
            </button>
            <button
              type="button"
              className="dk-button"
              aria-pressed={simple}
              disabled={busy}
              onClick={() => {
                if (!simple) option('mode', 'simple');
              }}
            >
              简化
            </button>
          </div>
          {status}
          <div className="dk-bar dk-end">
            {sample}
            {headingActions}
            {result && (
              <button className="dk-button" type="button" onClick={switchInput}>
                将结果作为输入
              </button>
            )}
            {executeAs('转为 ' + target)}
          </div>
        </>
      }
    >
      {error}
      {result && narrow && (
        <div className="dk-bar">
          <button className="dk-button" type="button" aria-pressed={!reading} onClick={() => show(false)}>
            原文
          </button>
          <button className="dk-button" type="button" aria-pressed={reading} onClick={() => show(true)}>
            结果
          </button>
        </div>
      )}
      <div
        className={'xj-compare ' + (result && !narrow ? 'dk-split ' : '') + (xml ? 'xj-from-xml' : 'xj-to-xml')}
      >
        <div hidden={reading}>
          {source({
            title: xml ? 'XML 原文' : 'JSON 原文',
            rows: 26,
            showPick: false,
            tools: pick(false, '导入 XML 或 JSON', '.xml,.json,text/xml,application/xml,application/json'),
            placeholder: xml ? '粘贴 XML 或拖入文件' : '粘贴 JSON 或拖入文件',
            footer: <Information simple={simple} xml={xml} source={doc} />,
          })}
        </div>
        {result && (
          <div hidden={narrow && !reading}>
            <Output {...{ result, target, tree, jump, copy, save }} />
          </div>
        )}
      </div>
      {receipt}
    </TaskSurface>
  );
}
