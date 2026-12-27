import { fileWorker, reusableFileWorker } from '../../../tool-ui/LocalFiles';
import meta from '../plugin.json';
import { Workbench, slots } from './Workbench';

const pool = reusableFileWorker((globalThis.navigator?.deviceMemory ?? 4) < 4 ? 0 : 20000);
export const tools = {
  [meta.id]: {
    directory: { section: 'files', position: 40, purpose: '离线识别截图中的文字' },
    timeoutMs: 90000,
    imageAction: '识别文字',
    inlineControls: true,
    Workbench,
    async runClient(args) {
      const key = args.options.localKey;
      const slot = slots.get(key);
      if (!slot?.file) throw Error('请先拖入、粘贴或选择图片。');
      if (slot.dirty && !slot.replace) throw Error('已保留校对内容，请使用识别按钮确认替换。');
      slot.replace = false;
      const generation = slot.generation;
      const bitmap = slot.bitmap;
      slot.bitmap = undefined;
      const startedAt = slot.startedAt ?? performance.timeOrigin + performance.now();
      slot.startedAt = undefined;
      slot.onProgress?.('正在处理图片…');
      const report = await fileWorker(meta, {
        ...args,
        pool,
        slot: { file: slot.file, sample: slot.sample, bitmap },
        options: { ...args.options, startedAt: String(startedAt) },
        onProgress: (text) => slot.onProgress?.(text),
        assetUrl: () => args.assetUrl('worker.js'),
      }).finally(() => bitmap?.close());
      if (args.signal.aborted || slots.get(key) !== slot || generation !== slot.generation)
        throw Error('任务已取消。');
      slot.report = report;
      slot.dirty = false;
      return report.summary;
    },
    dispose() {
      pool.dispose();
      for (const slot of slots.values()) slot.bitmap?.close();
      slots.clear();
    },
  },
};
