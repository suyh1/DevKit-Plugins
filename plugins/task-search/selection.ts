const json = /\bjson\b/;
const certObject = /证书|\b(?:ssl|tls|cert(?:ificate)?)\b/;
const colorObject = /颜色|色值|色号|像素|吸色|取色|什么色|\b(?:color|colour|shade|pixel)\b/;
const imageObject = /图片|图像|截图|截屏|照片|相片|屏幕|[个两这那张幅]图|图太|\b(?:photos?|pictures?|images?|screenshots?)\b/i;
const qrObject = /二维码|二维码?图|(?:图|照片|截图)(?:片|像)?里(?:面)?的?码|扫(?:个|下|一下)?码|\bqr(?: ?code)?\b/i;
function catalogTerms(text: string) {
  const terms = new Set<string>();
  for (const [part] of text.toLowerCase().matchAll(/[a-z][a-z0-9+#.-]*|[\p{Script=Han}]{2,}/gu)) {
    if (/^[a-z]/.test(part)) terms.add(part);
    else for (let i = 1; i < part.length; i++) terms.add(part.slice(i - 1, i + 1));
  }
  return terms;
}


// Embeddings can put unrelated questions close together. Require an object in the
// appropriate domain before promoting a semantic-only result.
const semanticObjects: Partial<Record<string, RegExp>> = {
  'zip-inventory': /归档|压缩包|压缩档|\b(?:zip|jar|archive)\b/,
  'cert-inspect': certObject, 'pixel-diff': imageObject, 'image-compress': imageObject,
  diff: /配置|文本|文字|逐行|\b(?:json|text)\b/,
  json, text: /文本|行|文字|\b(?:text|lines?)\b/,
  'mybatis-sql': /数据库|查询语句|\b(?:sql|mybatis)\b/,
  'har-waterfall': /请求|接口|网络耗时|\b(?:api|http|har|requests?)\b/,
  'qr-code': qrObject, timestamp: /时间戳|毫秒|秒数|\b(?:unix|epoch|timestamp)\b/,
  cron: /定时|表达式|计划|\b(?:cron|crontab|schedule)\b/,
  hash: /目录|文件夹|\b(?:director(?:y|ies)|folders?)\b/,
  password: /密码|口令|\b(?:password|passphrase)\b/,
  'color-picker': colorObject,
  'color-contrast': /背景|底色|前景|对比度|\b(?:contrast|background|legible)\b/,
  'project-archive': /项目|代码|\b(?:project|codebase|repo)\b/,
  transfer: /手机|设备|电脑|传文件|传送|发过去|\b(?:device|phone|transfer)\b/,
  http: /请求|接口|\b(?:api|http|request)\b/,
  monitor: /网站|网页|站点|监控|\b(?:website|uptime|monitor)\b/,
  'protocol-lab': /协议|双向连接|\b(?:ws|websocket)\b/,
};

export type SearchAction = { id: string; authored: boolean; alias?: string };

// Return an index into this worker's catalog. Only the caller owns navigation,
// input and permissions. A close tie is a valid result with no suggestion.
export function createSelector(actions: SearchAction[], phrases: string[][]) {
  const frequency = new Map<string, number>();
  const subjects = actions.map((action, index) => {
    const terms = catalogTerms([...phrases[index], action.alias ?? ''].join(' '));
    if (!action.authored) for (const term of terms) frequency.set(term, (frequency.get(term) ?? 0) + 1);
    return terms;
  });
  return (query: string, scores: number[]) => {
    if (!actions.length || actions.length !== scores.length || !scores.every(Number.isFinite)) return -1;
    const [first, second] = scores.map((score, index) => ({ score, index })).sort((a, b) => b.score - a.score);
    const { id, authored } = actions[first.index];
    if (first.score < (authored ? 0.68 : 0.72) || (second && first.score - second.score < 0.06)) return -1;
    const matches = authored ? semanticObjects[id]?.test(query)
      : [...catalogTerms(query)].some(term => subjects[first.index].has(term) && frequency.get(term)! <= 6);
    return matches ? first.index : -1;
  };
}
