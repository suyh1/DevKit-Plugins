import { TaskSurface, TaskStatus, sourcePanel, tableHeader } from './TaskSurface';
import { useState, useEffect, useMemo, useRef } from 'devkit:react';
import { saveText, readText } from 'devkit:files';
import { MotionButton } from 'devkit:Motion';
import { copyText } from 'devkit:motion-primitives';

// This is compiled into the owning plugin, never shared at runtime.
export function createReview(meta, Details?) {
  const d = meta.desktop[0];
  return function Workbench({ task, onEdit, onRun, onCancel, onNotice }) {
    const o = { ...d.defaults, ...task.options },
      busy = task.status === 'running';
    const [pending, setPending] = useState(''),
      [page, setPage] = useState(0),
      [q, filter] = useState(''),
      [saved, setSaved] = useState('');
    const first = useRef(null),
      other = useRef(null),
      stamps = useRef([0,0]),
      reading = useRef(['','']),
      draft = useRef(null),
      positions = useRef(new WeakMap());
    draft.current={input:task.input,options:o,fileName:task.fileName};
    const result = useMemo(() => {
      if (task.status !== 'success') return;
      try {
        return JSON.parse(task.output);
      } catch {
        return undefined;
      }
    }, [task.status, task.output]);
    const records = useMemo(() => {
      const needle = q.trim().toLowerCase();
      const rows = result?.rows ?? [];
      return needle ? rows.filter((row) => row.some((x) => String(x).toLowerCase().includes(needle))) : rows;
    }, [result, q]);
    useEffect(() => {
      setPage(0);
      filter('');
      setSaved('');
    }, [result]);
    useEffect(
      () => () => {
        stamps.current[0]++;
        stamps.current[1]++;
      },
      [task.id],
    );
    function updatePending(){
      const names=reading.current.filter(Boolean);
      setPending(names.length?'正在读取 '+names.join('、'):'');
    }
    const edit = (v, side = -1) => {
      for(const i of [0,1])if(side===-1||side===i){
        stamps.current[i]++;
        reading.current[i]='';
      }
      updatePending();
      draft.current={...draft.current,...v};
      onEdit({ ...draft.current, status: 'idle', output: '', error: '' });
    };
    const option = (key, value) => edit({ options: { ...draft.current.options, [key]: value } },key==='target'?1:2);
    async function load(file, second) {
      if (!file || busy) return;
      const side=second?1:0;
      const version=++stamps.current[side];
      reading.current[side]=file.name;
      updatePending();
      try {
        const { text } = await readText(file);
        if (stamps.current[side] !== version) return;
        if (second) option('target', text);
        else edit({ input: text, fileName: file.name },0);
      } catch (e) {
        if (stamps.current[side] === version) onNotice(String(e), 'error');
      } finally {
        if (stamps.current[side] === version){
          reading.current[side]='';
          updatePending();
        }
      }
    }
    function locate(line, secondary = false) {
      const el = (secondary ? other : first).current;
      if (!el || !line) return;
      let index=positions.current.get(el);
      const value=el.value;
      if(!index || index.value!==value){
        const starts=[0];
        for(let at=value.indexOf('\n');at>=0;at=value.indexOf('\n',at+1))starts.push(at+1);
        index={value,starts};
        positions.current.set(el,index);
      }
      const start=index.starts[line-1];
      if(start===undefined)return;
      el.focus();
      el.setSelectionRange(start,(index.starts[line]??value.length+1)-1);
      el.scrollTop = Math.max(0, (line - 3) * parseFloat(getComputedStyle(el).lineHeight));
      el.scrollLeft = 0;
    }
    function source(label, second = false) {
      return (
        <section
          key={label}
          style={sourcePanel}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void load(e.dataTransfer.files[0], second);
          }}
        >
          <div style={bar}>
            <strong>{label}</strong>
            <label className="secondary-button" style={{ maxWidth: '100%', flexWrap: 'wrap' }}>
              <input
                type="file"
                aria-label={'导入' + label}
                style={{ width: '100%', maxWidth: 185, minWidth: 0 }}
                disabled={busy}
                onChange={(e) => {
                  void load(e.target.files?.[0], second);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
          <textarea
            style={{
              ...box,
              width: '100%',
              fontFamily: 'var(--font-mono)',
              lineHeight: '21px',
              resize: 'vertical',
              minHeight: 100,
            }}
            ref={second ? other : first}
            aria-label={label}
            spellCheck={false}
            rows={6}
            wrap={result?.lineColumn!==undefined||Details?'off':'soft'}
            readOnly={busy}
            placeholder="粘贴文字或拖入文件"
            value={second ? (o.target ?? '') : task.input}
            onChange={(e) =>
              second ? option('target', e.target.value) : edit({ input: e.target.value, fileName: '' },0)
            }
          />
        </section>
      );
    }
    async function save(content, name) {
      try {
        const path = await saveText(typeof content === 'function' ? content() : content, name, onNotice);
        if (path) setSaved(path);
      } catch (e) {
        onNotice('另存失败，可重试。' + String(e), 'error');
      }
    }
    const ext = result?.extension ?? 'json',
      output = () => result.export ?? JSON.stringify(result, null, 2);
    const max = Math.max(0, Math.ceil(records.length / 30) - 1),
      index = Math.min(page, max);
    return (
      <TaskSurface actions={<>
          <MotionButton className="run-button" style={{marginInlineStart:0}} disabled={!!pending} onClick={busy ? onCancel : onRun}>
            {busy ? '停止' : d.action}
          </MotionButton>
          <div
            className="editor-footer"
            style={{ border: 0, padding: 0, display: 'inline-flex', minWidth: 'max-content', flex: 'none' }}
          >
            <button
              style={{ minWidth: 'max-content', whiteSpace: 'nowrap', paddingInline: 10, fontSize: 'inherit' }}
              className="secondary-button"
              disabled={busy}
              onClick={() => edit({ input: d.sample, options: { ...d.defaults }, fileName: '' })}
            >
              示例
            </button>
          </div>
          <TaskStatus status={task.status}>
            {pending || (busy ? '正在本机处理' : task.status === 'error' ? '处理失败' : (result?.summary ?? '仅在本机处理'))}
          </TaskStatus>
      </>}>
        <small>{d.hint}</small>
        <div style={grid}>
          {source(d.input)}
          {d.analysis?.second && source(d.analysis.second, true)}
        </div>
        {!!d.fields.length && (
          <div style={grid}>
            {d.fields.map((f) => (
              <label key={f.key} style={{ display: 'grid', gap: 5, minWidth: 0 }}>
                {f.label}
                {f.entries ? (
                  <select
                    style={box}
                    disabled={busy}
                    value={o[f.key] ?? f.default}
                    onChange={(e) => option(f.key, e.target.value)}
                  >
                    {f.entries.map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    style={box}
                    value={o[f.key] ?? f.default}
                    disabled={busy}
                    onChange={(e) => option(f.key, e.target.value)}
                  />
                )}
              </label>
            ))}
          </div>
        )}
        {task.status === 'error' && <div role="alert" style={{ padding: 10, borderRadius: 8, background: 'var(--error-tint)', color: 'var(--error)' }}>{task.error}</div>}
        {result && (
          <>
            {result.message && <p>{result.message}</p>}
            {!result.noSave && (
              <div style={bar}>
                <MotionButton className="secondary-button" onClick={() => void save(output, meta.id + '.' + ext)}>
                  另存完整结果 .{ext}
                </MotionButton>
                <MotionButton
                  variant="copy"
                  className="secondary-button"
                  onClick={async () => {
                    try {
                      await copyText(output());
                      onNotice('已复制', 'success');
                    } catch {
                      onNotice('无法复制，可另存结果', 'error');
                    }
                  }}
                >
                  复制完整结果
                </MotionButton>
                <small>{saved || '保存时选择位置，筛选仅影响预览。'}</small>
              </div>
            )}
            {result.noSave && <small role="status">{saved || '另存时选择目标位置。'}</small>}
            {Details && (
              <Details key={task.output.slice(0, 100)} {...{ task, o, result, option, save, edit, locate }} />
            )}
            {result.preview !== undefined && (
              <pre
                style={{ maxHeight: 360, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}
              >
                {result.preview}
              </pre>
            )}
            {result.columns && (
              <>
                <div style={bar}>
                  <input
                    type="search"
                    aria-label="筛选预览"
                    placeholder="筛选预览"
                    style={box}
                    value={q}
                    onChange={(e) => {
                      filter(e.target.value);
                      setPage(0);
                    }}
                  />
                  <span role="status" style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {records.length} 条 · 第 {index + 1}/{max + 1} 页
                  </span>
                  <div style={bar}>
                    <button className="secondary-button" disabled={!index} onClick={() => setPage(index - 1)}>
                      上一页
                    </button>
                    <button
                      className="secondary-button"
                      disabled={index === max}
                      onClick={() => setPage(index + 1)}
                    >
                      下一页
                    </button>
                  </div>
                </div>
                <div style={{ overflow: 'auto', maxHeight: '55dvh', minWidth: 0, scrollPaddingBlockStart: 44, border: '1px solid var(--line)', borderRadius: 10 }}>
                  <table style={{ width: '100%', textAlign: 'left', borderSpacing: 0 }}>
                    <thead>
                      <tr>
                        {result.columns.map((c, i) => (
                          <th key={i} scope="col" style={tableHeader}>
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {records.slice(index * 30, index * 30 + 30).map((r, i) => (
                        <tr key={i}>
                          {r.map((v, j) => (
                            <td key={j} style={cell}>
                              {(j === result.lineColumn || j === result.rightColumn) && Number(v) > 0 ? (
                                <button
                                  className="secondary-button"
                                  onClick={() =>
                                    locate(
                                      Number(v),
                                      j === result.rightColumn || r[0] === result.secondaryName,
                                    )
                                  }
                                >
                                  第 {v} 行
                                </button>
                              ) : (
                                String(v ?? '')
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!records.length && <small>没有符合条件的条目。</small>}
                </div>
              </>
            )}
          </>
        )}
      </TaskSurface>
    );
  };
}
const grid = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%, 260px),1fr))',
  gap: 12,
};
const bar = { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' };
const box = {
  border: '1px solid var(--line,#aaa)',
  borderRadius: 8,
  padding: 8,
  minWidth: 0,
  maxWidth: '100%',
  background: 'transparent',
  color: 'inherit',
};
const cell = {
  padding: '6px 8px',
  verticalAlign: 'top',
  minWidth: 86,
  fontVariantNumeric: 'tabular-nums',
  borderBottom: '1px solid var(--line,#ccc)',
  whiteSpace: 'pre-wrap',
};
