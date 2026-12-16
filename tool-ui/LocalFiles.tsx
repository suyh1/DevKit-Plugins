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
      slot.sample = false;
      slot[right ? 'right' : 'file'] = file;
      change(extra.reset?.(o) ?? {});
    }
    function picker(label, right = false) {
      return (
        <label style={{ display: 'grid', gap: 6 }}>
          {label}
          <input
            style={{ width: '100%', minWidth: 0 }}
            type="file"
            accept={accept}
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) pick(f, right);
            }}
          />
          {slot[right ? 'right' : 'file']?.name && (
            <span>
              {slot[right ? 'right' : 'file'].name}{' '}
              <button disabled={busy} className="secondary-button" onClick={() => pick(undefined, right)}>
                移除
              </button>
            </span>
          )}
        </label>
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
              style={{ minWidth: 'max-content', whiteSpace: 'nowrap', paddingInline: 10, fontSize: 'inherit' }}
              disabled={busy}
              className="secondary-button"
              onClick={() => {
                slot.release?.();
                slot.file = slot.right = undefined;
                slot.sample = true;
                change(d.defaults);
              }}
            >
              示例
            </button>
          </div>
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
        <div style={grid}>
          {d.fields.map((f) => (
            <label key={f.key} style={{ display: 'grid', gap: 5 }}>
              {f.label}
              {f.entries ? (
                <select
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

export function fileWorker(meta, { slot, options, signal, assetUrl }) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(Error('处理取消'));
    const worker = new Worker(assetUrl('tool.js'), { type: 'module' });
    const close = () => {
      worker.terminate();
      signal.removeEventListener('abort', cancel);
    };
    const cancel = () => {
      close();
      reject(Error('处理取消'));
    };
    signal.addEventListener('abort', cancel, { once: true });
    worker.onmessage = ({ data }) => {
      close();
      if (data.error) reject(Error(data.error));
      else resolve(data.report);
    };
    worker.onerror = () => {
      close();
      reject(Error('无法加载本地工具资源，请检查插件是否完整。'));
    };
    worker.postMessage({
      id: meta.id,
      input: '',
      file: slot.file,
      right: slot.right,
      options: { ...options, sample: slot.sample ? 'yes' : 'no' },
    });
  });
}
