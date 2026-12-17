import { fileWorker } from '../../../tool-ui/LocalFiles';
import meta from '../plugin.json';
import { Workbench, slots } from './Workbench';

export const tools = {
  [meta.id]: {
    imageAction: '识别文字',
    Workbench,
    async runClient(args) {
      const key = args.options.localKey;
      const slot = slots.get(key);
      if (!slot?.file) throw Error('请先拖入、粘贴或选择图片。');
      if (slot.dirty && !slot.replace) throw Error('已保留校对内容，请使用识别按钮确认替换。');
      slot.replace = false;
      const report = await fileWorker(meta, { ...args, slot, assetUrl: () => args.assetUrl('worker.js') });
      if (args.signal.aborted || slots.get(key) !== slot) throw Error('任务已取消。');
      slot.report = report;
      slot.dirty = false;
      return report.summary;
    },
    dispose() {
      slots.clear();
    },
  },
};
