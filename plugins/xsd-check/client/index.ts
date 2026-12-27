import { createReview } from '../../../tool-ui/Review';
import meta from '../plugin.json';
import { Preview } from './Preview';

function runClient({ input, options, assetUrl, signal }) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(Error('校验已取消。'));
    if (!options.target?.trim() || options.target.length > 150000)
      return reject(Error('请输入 15 万字符内的 XSD。'));
    if (!input.trim() || input.length > 500000) return reject(Error('请输入 50 万字符内的 XML。'));
    const worker = new Worker(assetUrl('worker.js'), { type: 'module' });
    const stop = () => {
      clearTimeout(timeout);
      worker.terminate();
      signal.removeEventListener('abort', cancel);
    };
    const cancel = () => {
      stop();
      reject(Error('校验已取消。'));
    };
    const timeout = setTimeout(() => {
      stop();
      reject(Error('校验超过 20 秒，已释放离线引擎。请缩小 XML 或简化 Schema 后重试。'));
    }, 20000);
    signal.addEventListener('abort', cancel, { once: true });
    worker.onmessage = ({ data }) => {
      stop();
      if (data.error) reject(Error(data.error));
      else resolve(data.output);
    };
    worker.onerror = () => {
      stop();
      reject(Error('无法加载本地 XSD 引擎，请检查插件离线资源。'));
    };
    worker.postMessage({ id: meta.id, input, options });
  });
}
export const tools = { [meta.id]: { directory: { section: 'code', position: 53, purpose: '按 XSD 验证 XML 文档' }, inlineControls: true, Workbench: createReview(meta, Preview), runClient } };
