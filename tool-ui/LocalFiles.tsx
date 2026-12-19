import { useState, useRef, useEffect } from 'devkit:react';
import { MotionButton } from 'devkit:Motion';
import { saveBlob } from 'devkit:files';

// File handles and generated blobs belong to this one mounted task. Only form
// fields travel through task.options, so serialized drafts cannot reopen files.
export function localFiles(meta, accept, execute, Preview, extra = {}) {
  const slots = new Map(),
    d = meta.desktop[0];
  async function runClient(args) {
    const key = args.options.localKey;
    const slot = slots.get(key);
    if (!slot) throw Error('任务已恢复，请重新选择文件。');
    if (!slot.file && !slot.sample) throw Error('请先选择本地文件。');
    const report = await execute({ ...args, slot });
    if (args.signal.aborted || slots.get(key) !== slot) throw Error('任务已取消。');
    slot.report = report;
    return report.summary;
  }
  function Workbench({ task, onEdit, onNotice, onRun, onCancel }) {
    const key = task.id;
    const slot = useRef({}).current;
    const [saveLocation, saved] = useState('');
    const results = useRef(null);
    useEffect(() => {
      slots.set(key, slot);
      return () => {
        slots.delete(key);
        slot.release?.();
      };
    }, []);
    const o = { ...d.defaults, ...task.options };
    const busy = task.status === 'running';
    const report = task.status === 'success' ? slot.report : undefined;
    const change = (values) => {
      slot.report = undefined;
      saved('');
      onEdit({
        input: '',
        options: { ...o, ...values, localKey: key },
        fileName: slot.file?.name ?? '',
        status: 'idle',
        output: '',
      });
    };
    function pick(file, right = false) {
      slot.release?.();
      slot.columns = slot.confirm = undefined;
      slot.sample = false;
      slot[right ? 'right' : 'file'] = file;
      change(extra.reset?.(o) ?? {});
    }
    function picker(label, right = false) {
      const chosen = slot[right ? 'right' : 'file'];
      return (
        <div style={{display:'grid',gap:6, minWidth:0, alignContent:'start'}}>
          <span>{label}</span>
          <div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center'}}>
            <label className="secondary-button" style={{position:'relative',overflow:'hidden',cursor:'pointer'}}
              onFocus={e=>{e.currentTarget.style.outline='2px solid currentColor'}}
              onBlur={e=>{e.currentTarget.style.outline=''}}>
              {chosen ? '更换文件' : '选择文件'}
              <input aria-label={label} type="file" accept={accept} disabled={busy}
                style={{position:'absolute',inset:0,width:'100%',height:'100%',opacity:0,cursor:'pointer'}}
                onChange={e=>{
                  const f=e.target.files?.[0];
                  e.target.value='';
                  if (f) pick(f,right);
                }}/>
            </label>
            <span style={{minWidth:0,flex:'1 1 9em',overflowWrap:'anywhere'}}>{chosen?.name || (slot.sample?'使用示例':'尚未选择')}</span>
            {!!chosen && <button disabled={busy} className="secondary-button" onClick={()=>pick(undefined,right)}>移除</button>}
          </div>
        </div>
      );
    }
    function action() {
      return (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <MotionButton className="run-button" onClick={busy ? onCancel : onRun}>
            {busy ? '停止' : d.action}
          </MotionButton>
          <div
            className="editor-footer"
            style={{ border: 0, padding: 0, display: 'inline-flex', minWidth: 'max-content', flex: 'none' }}
          >
            <button
              style={{
                minWidth: 'max-content',
                whiteSpace: 'nowrap',
                paddingInline: 10,
                fontSize: 'inherit',
              }}
              disabled={busy}
              className="secondary-button"
              onClick={() => {
                slot.release?.();
                slot.columns = slot.confirm = undefined;
                slot.file = slot.right = undefined;
                slot.sample = true;
                change(d.defaults);
              }}
            >
              示例
            </button>
          </div>
          {report && <button className="secondary-button" onClick={()=> {
            results.current?.scrollIntoView({block:'start'});
            results.current?.focus({preventScroll:true});
          }}>查看结果</button>}
          <span className={'status-' + task.status} role="status">
            {busy
              ? '正在本机处理'
              : task.status === 'error'
                ? task.error
                : (report?.summary ?? (slot.sample ? '已载入本地示例' : '选择文件后运行'))}
          </span>
        </div>
      );
    }
    const download = async (blob, name) => {
      try {
        const message = await saveBlob(blob, name);
        saved(message);
        onNotice(message, 'info');
      } catch (e) {
        onNotice('另存失败，可重试。' + String(e), 'error');
      }
    };
    const grid = {
      display: 'grid',
      gridTemplateColumns: 'repeat(auto-fit,minmax(min(260px,100%),1fr))',
      gap: 10,
    };
    return (
      <section
        style={{
          display: 'grid',
          alignContent: 'start',
          gridTemplateColumns: 'minmax(0,1fr)',
          gridAutoRows: 'max-content',
          overflow: 'auto',
          minWidth: 0,
          minHeight: 0,
          padding: 10,
          gap: 12,
          overflowWrap: 'anywhere',
        }}
        onPaste={
          extra.paste
            ? (e) => {
                const file = e.clipboardData.files[0];
                if (file && !busy) {
                  e.preventDefault();
                  pick(file);
                }
              }
            : undefined
        }
      >
        <div style={{ position: 'sticky', top: 0, zIndex: 1, background: 'var(--panel,Canvas)', padding: 5 }}>
          {action()}
        </div>
        <small>{d.hint}</small>
        <div style={grid}>
          {picker(d.input)}
          {extra.second && picker(extra.second, true)}
        </div>
        {extra.Controls && <extra.Controls {...{ slot, busy, o, change, onNotice }} />}
        <div style={grid}>
          {d.fields
            .filter((f) => !extra.hide?.(f, o))
            .map((f) => (
              <label key={f.key} style={{ display: 'grid', gap: 5 }}>
                {f.label}
                {slot.columns?.[f.key] ? (
                  <select
                    style={{ minWidth: 0, maxWidth: '100%' }}
                    aria-label={f.label}
                    value={o[f.key]}
                    disabled={busy}
                    onChange={(e) => change({ [f.key]: e.target.value })}
                  >
                    <option value="">{f.defaultLabel || '第一列'}</option>
                    {slot.columns[f.key].map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                ) : f.entries ? (
                  <select
                    aria-label={f.label}
                    style={{ minWidth: 0, maxWidth: '100%' }}
                    value={o[f.key]}
                    disabled={busy}
                    onChange={(e) => change({ [f.key]: e.target.value })}
                  >
                    {f.entries.map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    style={{ minWidth: 0 }}
                    value={o[f.key]}
                    disabled={busy}
                    onChange={(e) => change({ [f.key]: e.target.value })}
                  />
                )}
              </label>
            ))}
        </div>
        {!!report && (
          <>
            <div tabIndex={-1} ref={results} style={{scrollMarginTop:145}}><strong>{report.blob?'查询结果':'处理结果'}</strong></div>
            {report.blob && (
              <div>
                <button className="secondary-button" onClick={() => void download(report.blob, report.name)}>
                  另存 {report.name}
                </button>{' '}
                {saveLocation || '另存时选择目标位置'}
              </div>
            )}
            {!report.blob && saveLocation && <small role="status">{saveLocation}</small>}
            <Preview key={task.elapsed} {...{ report, change, o, download, slot, run: onRun }} />
          </>
        )}
      </section>
    );
  }
  return {
    runClient,
    Workbench,
    dispose() {
      for (const slot of slots.values()) slot.release?.();
      slots.clear();
    },
  };
}

// Opt in only for workers with expensive local models. Never share an active
// worker or carry a model across asset URLs (including plugin upgrades).
export function reusableFileWorker(idleMs) {
  let idle, timer;
  const active = new Set();
  function discard() {
    clearTimeout(timer);
    idle?.worker.terminate();
    idle = undefined;
  }
  return {
    take(url, cancel) {
      if (idle?.url !== url) discard();
      const worker = idle?.worker ?? new Worker(url, { type: 'module' });
      clearTimeout(timer);
      idle = undefined;
      active.add(cancel);
      return worker;
    },
    finish(url, worker, cancel, success) {
      active.delete(cancel);
      if (!success || !idleMs || active.size || idle) return worker.terminate();
      idle = { worker, url };
      timer = setTimeout(discard, idleMs);
    },
    dispose() {
      discard();
      for (const cancel of active) cancel();
    },
  };
}

export function fileWorker(meta, { slot, options, signal, assetUrl, pool = undefined, onProgress = undefined }) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(Error('处理取消'));
    const url = assetUrl('tool.js');
    const close = (success = false) => {
      clearTimeout(timeout);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      if (pool) pool.finish(url, worker, cancel, success);
      else worker.terminate();
      signal.removeEventListener('abort', cancel);
    };
    const cancel = () => {
      close();
      reject(Error('处理取消'));
    };
    const worker = pool ? pool.take(url, cancel) : new Worker(url, { type: 'module' });
    const timeout = setTimeout(() => {
      close();
      reject(Error('本次处理超过 90 秒，已停止本机任务。请缩小输入后再试。'));
    }, 90000);
    signal.addEventListener('abort', cancel, { once: true });
    worker.onmessage = ({ data }) => {
      if (onProgress && typeof data.progress === 'string') {
        onProgress(data.progress);
        return;
      }
      close(!!data.report && !data.error);
      if (data.error) reject(Error(data.error));
      else resolve(data.report);
    };
    worker.onmessageerror = worker.onerror = () => {
      close();
      reject(Error('无法加载本地工具资源，请检查插件是否完整。'));
    };
    try {
      const request = {
        id: meta.id,
        input: '',
        file: slot.file,
        right: slot.right,
        ...(onProgress ? { reportProgress: true } : {}),
        options: { ...options, sample: slot.sample ? 'yes' : 'no' },
      };
      if (slot.bitmap) worker.postMessage({ ...request, bitmap: slot.bitmap }, [slot.bitmap]);
      else worker.postMessage(request);
    } catch (error) {
      close();
      reject(error);
    }
  });
}
