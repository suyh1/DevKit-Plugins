type Endpoint = { listenHost: string; port: number; targetOrigin: string };
export function routingSummary(config: Endpoint, running: boolean, port: number, address?: string) {
  let target = config.targetOrigin;
  try {
    target = new URL(target).host;
  } catch {
    /* Preserve a legacy draft exactly. */
  }
  const socket = (running && address) || config.listenHost;
  const scope = socket === '127.0.0.1' ? '仅本机' : '局域网';
  const actual = running ? port : config.port;
  return scope + ' · ' + (actual ? '端口 ' + actual : '自动分配端口') + ' → ' + target;
}
export function harName(name: string, stamp: string, single: boolean, filtered = false) {
  const stem =
    name
      .trim()
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
      .slice(0, 72) || 'devkit-traffic';
  return stem + '-' + (single ? '单条' : filtered ? '已筛选' : '实时流量') + '-' + stamp + '.har';
}
export function statusTitle(status: number) {
  if (!status) return '连接中断';
  return (
    (
      {
        400: '请求无效',
        401: '需要认证',
        403: '访问受限',
        404: '未找到资源',
        408: '请求超时',
        429: '请求过多',
        500: '上游服务出错',
        502: '网关错误',
        503: '服务暂时不可用',
        504: '网关超时',
      } as Record<number, string>
    )[status] ?? (status >= 500 ? '服务出错' : status >= 400 ? '请求失败' : status >= 300 ? '重定向或缓存' : '响应成功')
  );
}
export function contentType(headers: Record<string, string | string[]>) {
  const raw = Object.entries(headers).find(([name]) => name.toLowerCase() === 'content-type')?.[1];
  const [type, ...params] = String(raw ?? '').split(';');
  const charset = params
    .find((x) => /^\s*charset\s*=/i.test(x))
    ?.split('=')[1]
    ?.trim()
    .replace(/^"|"$/g, '');
  return [type.trim() || '未声明类型', charset?.toUpperCase()].filter(Boolean).join(' · ');
}
