import { Diagram } from './Diagram';
import {DiagramPreview} from './report';

type Mermaid = {
  initialize: (o: Record<string, unknown>) => void;
  render: (id: string, source: string) => Promise<{ svg: string }>;
};
let engine: Promise<Mermaid> | undefined;
const scope = () => window as Window & { mermaid?: Mermaid };
export function releaseDiagramEngine() {
  engine = undefined;
  delete scope().mermaid;
}

function renderer(assetUrl: (name:string)=>string) {
  if (engine) return engine;
  const loading = new Promise<Mermaid>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = assetUrl('mermaid.min.js');
    script.onload = () => {
      try {
        const api = scope().mermaid;
        delete scope().mermaid;
        if (engine !== loading || !api) throw Error('绘图插件已停止。');
        api.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          suppressErrorRendering: true,
          // Dagre honors the node and rank spacing for flowcharts only.
          flowchart: { htmlLabels: false, layout: 'dagre', minNodeWidth: 64, padding: 10,
            rankSpacing: 72, nodeSpacing: 240 },
          maxTextSize: 100000,
          maxEdges: 500,
        });
        resolve(api);
      } catch (error) {
        reject(error);
      } finally {
        script.remove();
      }
    };
    script.onerror = () => {
      script.remove();
      reject(Error('无法加载 Mermaid 绘图插件，请在插件管理中检查安装状态后重试。'));
    };
    document.head.append(script);
  });
  engine = loading;
  loading.catch(() => { if (engine === loading) releaseDiagramEngine(); });
  return loading;
}

export async function renderDiagram(source: string, assetUrl: (name:string)=>string, signal?:AbortSignal) {
  signal?.throwIfAborted();
  if (typeof document === 'undefined') throw Error('Mermaid 绘图需要桌面或浏览器工作台');
  if (source.length > 100000) throw Error('图形源码上限 100,000 字符');
  if (/%%\s*\{|^\s*---|(?:https?:|data:|javascript:|<img\b|<script\b)/im.test(source))
    throw Error('离线绘图不读取外部资源或图内配置');
  const current = renderer(assetUrl);
  const api = await current,
    id = 'diagram' + crypto.randomUUID().replaceAll('-', '');
  if (engine !== current) throw Error('绘图插件已停止。');
  signal?.throwIfAborted();
  const result = await api.render(id, source);
  signal?.throwIfAborted();
  if (engine !== current) throw Error('绘图插件已停止。');
  if (result.svg.length > 4_000_000) throw Error('SVG 超过 4,000,000 字符，请缩小图形');
  return result.svg;
}

export const tools = {
  'mermaid-diagram': { directory: { section: 'layout', position: 50, purpose: '预览 Mermaid 文本图表' }, Document:Diagram, Report:DiagramPreview, dispose:releaseDiagramEngine,
    runClient:({input,assetUrl,signal}:{
      input:string;assetUrl:(name:string)=>string;signal:AbortSignal;
    })=>renderDiagram(input,assetUrl,signal) }
};
