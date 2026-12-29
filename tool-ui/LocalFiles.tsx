import { TaskStatus, FileName, Pick, Sample, Execute } from './TaskSurface';
import { useState, useRef, useEffect } from 'devkit:react';
import { saveBlob } from 'devkit:files';

// File handles and generated blobs belong to this one mounted task. Only form
// fields travel through task.options, so serialized drafts cannot reopen files.
export function localFiles(meta, accept, execute, View, extra = {}) {
  const slots = new Map();
  const d = meta.desktop[0];
  async function runClient(args) {
    const key = args.options.localKey;
    const slot = slots.get(key);
    if (!slot) throw Error('任务已恢复，请重新选择文件。');
    if (!slot.file && !slot.sample) throw Error('请先选择本地文件。');
    const generation = slot.generation;
    const report = await execute({ ...args, slot });
    if (args.signal.aborted || slots.get(key) !== slot || slot.generation !== generation)
      throw Error('任务已取消。');
    slot.report = report;
    slot.lastReport = report;
    slot.sampleLoaded = false;
    return report.summary;
  }

  // Older hosts omit initialDraft and onDraft. The same pickers still work.
  function Workbench({ task, onEdit, onNotice, onRun, onCancel, headingActions, initialDraft, onDraft }) {
    const key = task.id;
    const slot = useRef({
      generation: 0,
      file: initialDraft?.file,
      right: extra.second ? initialDraft?.right : undefined,
    }).current;
    const [saveLocation, saved] = useState('');
    const [saving, setSaving] = useState(false);
    useEffect(() => {
      slots.set(key, slot);
      // Link the opaque slot only. Do not serialize files, inspect them or run.
      if ((slot.file || slot.right) && task.options.localKey !== key) change({});
      return () => {
        slots.delete(key);
        slot.generation++;
        slot.release?.();
      };
    }, [key, slot]);
    const o = { ...d.defaults, ...task.options };
    const busy = task.status === 'running';
    const report = task.status === 'success' ? slot.report : undefined;
    const change = (values) => {
      if (busy) return;
      slot.generation++;
      slot.report = slot.confirm = undefined;
      saved('');
      onDraft?.({ file: slot.file, right: slot.right });
      onEdit({
        input: '',
        options: { ...o, ...values, localKey: key },
        fileName: slot.file?.name ?? '',
        status: 'idle',
        output: '',
        error: '',
      });
    };
    function reset() {
      slot.release?.();
      slot.fileRevision=(slot.fileRevision??0)+1;
      slot.lastReport = slot.columns = undefined;
      slot.sample = slot.sampleLoaded = false;
    }
    function sample() {
      if (busy) return;
      reset();
      [slot.file, slot.right] = extra.samples?.() ?? [];
      slot.sample = !slot.file;
      slot.sampleLoaded = true;
      change(d.defaults);
    }
    function pick(file, right) {
      if (busy) return;
      const sample = right && slot.sample;
      reset();
      slot.sample = sample;
      slot[right ? 'right' : 'file'] = file;
      change(extra.reset?.(o, right) ?? {});
    }
    function pair(files) {
      if (busy || !extra.second) return;
      if (files.length > 2) {
        onNotice('请只选择两份文件。已保留原选择。', 'error');
        return;
      }
      if (files.length < 2) return pick(files[0], false);
      reset();
      [slot.file, slot.right] = files;
      change({ ...extra.reset?.(o, false), ...extra.reset?.(o, true) });
    }
    function picker(right = false, annotation) {
      const label = right ? extra.second : d.input;
      const chosen = slot[right ? 'right' : 'file'];
      const hasFile = !!chosen || (slot.sample && !right);
      return (
        <div
          className="dk-bar"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!right && extra.second && e.dataTransfer.files.length > 1) return pair(e.dataTransfer.files);
            const file = e.dataTransfer.files[0];
            if (file) pick(file, right);
          }}
        >
          <div className="dk-grow">
            {hasFile ? (
              <>
                <div className="dk-bar">
                  <FileName name={chosen?.name ?? 'sample.pdf'} />
                </div>
                <small>{annotation || label}</small>
              </>
            ) : (
              <strong>{label}</strong>
            )}
          </div>
          <Pick label={label} accept={accept} busy={busy} multiple={!right && !!extra.second}
            onPick={!right && extra.second ? pair : (file) => pick(file, right)}>
            {hasFile ? '更换' : '选择文件'}
          </Pick>
          {hasFile && (
            <button
              type="button"
              className="dk-button"
              aria-label={'移除' + label}
              disabled={busy}
              onClick={() => pick(undefined, right)}
            >
              移除
            </button>
          )}
        </div>
      );
    }
    async function download() {
      if (!report?.blob || saving) return;
      setSaving(true);
      try {
        const message = await saveBlob(report.blob, report.name);
        if (slot.report === report) saved(message);
        onNotice(message, message === '已取消保存' ? 'info' : 'success');
      } catch (e) {
        onNotice('另存失败，可重试。' + String(e), 'error');
      } finally {
        setSaving(false);
      }
    }
    const status = (
      <TaskStatus status={task.status}>
        {busy
          ? '正在本机处理'
          : task.status === 'error'
            ? '处理失败'
            : report
              ? (extra.status?.(report) ?? report.summary)
              : slot.sampleLoaded
                ? '已载入本地示例'
                : slot.file
                  ? '已选择文件'
                  : '选择文件后运行'}
      </TaskStatus>
    );
    const actions = {
      swap: slot.file && slot.right && extra.second && (
        <button type="button" className="dk-button" disabled={busy} onClick={() => pair([slot.right, slot.file])}>
          交换两份文件
        </button>
      ),
      sample: <Sample busy={busy} onClick={sample} />,
      status,
      headingActions,
      execute: <Execute {...{ onRun, onCancel, busy }}>{d.action}</Execute>,
      error: task.status === 'error' && (
        <div role="alert" className="dk-notice dk-bad">
          {task.error}
        </div>
      ),
      receipt: saveLocation && (
        <div role="status" className="dk-notice dk-muted">
          {saveLocation}
        </div>
      ),
      save: report?.blob && (
        <button type="button" className="dk-primary secondary-button" disabled={saving} onClick={download}>
          另存 {report.name}
        </button>
      ),
    };
    return <View {...{ actions, d, o, picker, slot, busy, report, change, run: onRun }} />;
  }
  return {
    directory: extra.directory,
    inlineControls: true,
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
