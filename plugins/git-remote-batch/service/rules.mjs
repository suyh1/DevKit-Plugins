export function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status, display: true });
}
export function field(value, max = 1024) {
  if (typeof value !== 'string' || value.length > max || !value.trim() || /[\x00-\x1f\x7f]/.test(value))
    fail('请输入有效的规则内容。');
  return value.trim();
}
export function supportedRemote(name) {
  return name.length <= 100 && /^[\p{L}\p{N}_][\p{L}\p{N}\p{M}./_-]*$/u.test(name);
}
export function remoteName(value) {
  if (value === undefined || value === '') return '';
  const name = field(value, 100);
  if (!supportedRemote(name)) fail('远端名称仅支持文字、数字、点、下划线、斜杠和短横线。');
  return name;
}
function host(value) {
  const parts = /^([a-zA-Z0-9][a-zA-Z0-9.-]*)(?::([1-9]\d{0,4}))?$/.exec(value);
  if (!parts || +parts[2] > 65535 || parts[1].includes('..')) fail('请检查主机名与端口。');
  return value;
}
function pathPart(value) {
  if (value && value.split('/').some((p) => !/^[-\p{L}\p{N}._+~]+$/u.test(p) || p === '.' || p === '..'))
    fail('地址中存在不支持的路径段。');
  return value;
}
// Preserve Git spelling. In particular git@host:path is relative to the SSH
// account, whereas ssh://git@host/path is absolute.
export function parse(value, prefix = false) {
  if (typeof value !== 'string' || value.length > 1024 || /[\s\x00-\x1f\x7f]/.test(value))
    fail('无效或过长的地址。');
  const url = /^(https?:\/\/|ssh:\/\/(?:git@)?)([^/]+)(?:\/(.*))?$/.exec(value);
  const scp = !url && /^(git@)([^:]+):(.*)$/.exec(value);
  if (!url && !scp) fail('仅支持无凭据的 HTTP(S)、ssh:// 或 git@主机:路径 地址。');
  const [, scheme, server, tail = ''] = url || scp;
  const path = pathPart(prefix ? tail.replace(/\/$/, '') : tail);
  if (!prefix && (!path || tail.endsWith('/'))) fail('请填写完整仓库路径。');
  const base = scheme + host(server) + (url ? '/' : ':');
  return { scheme, server, path, base, full: base + path + (prefix && path ? '/' : '') };
}
export const prefix = (value) => parse(field(value), true).full;
export function ruleOf(input) {
  const mode = input.mode,
    remote = remoteName(input.remote);
  let from = field(input.from),
    to = field(input.to);
  switch (mode) {
    case 'prefix':
      from = prefix(from);
      to = prefix(to);
      break;
    case 'host':
      host(from);
      host(to);
      break;
    case 'group':
      from = pathPart(from.replace(/\/$/, ''));
      to = pathPart(to.replace(/\/$/, ''));
      if (!from || !to) fail('请填写新旧组织路径。');
      break;
    case 'protocol':
      if (!['https', 'http', 'ssh'].includes(from) || !['https', 'ssh'].includes(to)) fail('协议无效。');
      break;
    case 'template':
      from = prefix(from);
      if (!/\{(path|repo)\}/.test(to)) fail('模板需包含 {path} 或 {repo}。');
      parse(to.replace(/\{(path|repo)\}/g, 'example'));
      break;
    default:
      fail('请选择修改方式。');
  }
  return { mode, from, to, remote, recursive: input.recursive === true };
}
export function replace(old, { mode, from, to }) {
  const { path, server, base, scheme } = parse(old);
  if (mode === 'host' && server === from) return scheme + to + base.at(-1) + path;
  if (mode === 'group' && path.startsWith(from + '/')) return base + to + path.slice(from.length);
  if (mode === 'protocol' && (scheme === 'git@' ? 'ssh' : scheme.split(':')[0]) === from) {
    if (server.includes(':')) fail('非标准端口请用地址前缀替换。');
    return (to === 'ssh' ? 'git@' + server + ':' : 'https://' + server + '/') + path;
  }
  if (old.startsWith(from)) {
    const rest = old.slice(from.length);
    if (mode === 'prefix') return to + rest;
    if (mode === 'template')
      return to.replace(/\{(path|repo)\}/g, (_, key) => (key === 'repo' ? rest.split('/').at(-1) : rest));
  }
}
export function allowed(url, targets, admin) {
  parse(url);
  if (!admin && !targets.some((target) => url.startsWith(target))) fail('目标不在管理员允许的范围内。', 403);
}
