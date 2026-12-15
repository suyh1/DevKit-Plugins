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
export function targetName(value) {
  const name = remoteName(value);
  if (
    name &&
    (name.includes('..') ||
      name.endsWith('.') ||
      name.split('/').some((part) => !part || part.startsWith('.') || part.endsWith('.lock')))
  )
    fail('新远端名称不符合 Git 引用命名规则。');
  return name;
}

// A remote owns a whole refs/remotes/<name>/ namespace, including on
// case-insensitive filesystems. Never merge two namespaces during a rename.
export function overlaps(a, b) {
  a = a.normalize().toLowerCase();
  b = b.normalize().toLowerCase();
  return a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
}

export function selectionProblem(rows) {
  const addresses = new Map();
  const names = new Map();
  for (const row of rows) {
    // Existing aliases of the same URL can be renamed without changing it.
    const changed = row.next !== row.old;
    if (addresses.has(row.next) && (changed || addresses.get(row.next)))
      return '多个远端指向同一地址，请取消重复勾选或单独设置目标。';
    addresses.set(row.next, changed);
    if (!row.nextRemote) continue;
    const used = names.get(row.relative) ?? [];
    if (used.some((name) => overlaps(name, row.nextRemote)))
      return '同一项目内的新名称冲突，请只选一个远端或逐项设置不同名称。';
    used.push(row.nextRemote);
    names.set(row.relative, used);
  }
  return '';
}
function host(value) {
  const parts = /^([a-zA-Z0-9][a-zA-Z0-9._-]*)(?::([1-9]\d{0,4}))?$/.exec(value);
  if (!parts || +parts[2] > 65535 || parts[1].includes('..')) fail('请检查主机名与端口。');
  return value;
}
function pathPart(value) {
  if (value && value.split('/').some((p) => !/^[-\p{L}\p{N}._+~]+$/u.test(p) || p === '.' || p === '..'))
    fail('地址中存在不支持的路径段。');
  return value;
}
function sshLogin(user) {
  if (!/^[\p{L}\p{N}_][\p{L}\p{N}\p{M}_.+-]*$/u.test(user)) fail('SSH 用户名无效。');
  return user + '@';
}

// Keep the original transport, login and separator. SCP paths are relative to
// the SSH account unless they explicitly start with a slash.
export function parse(value, prefix = false) {
  if (typeof value !== 'string' || value.length > 1024 || /[\s\x00-\x1f\x7f]/.test(value))
    fail('无效或过长的地址。');
  const url = /^(https?|ssh):\/\/([^/]+)(?:\/(.*))?$/.exec(value);
  const scp = !url && /^([^/:]+):(\/?)(.*)$/.exec(value);
  if (!url && (!scp || /^(?:[a-z]:\/|[\w+.-]+:\/\/|(?:https?|ssh|file|git):)/i.test(value)))
    fail('请使用 HTTP(S)、ssh:// 或 [用户名@]主机:路径 地址。');
  const protocol = url ? url[1] : 'ssh';
  const authority = url ? url[2] : scp[1];
  const at = authority.indexOf('@');
  if (at >= 0 && protocol !== 'ssh') fail('不支持内嵌凭据。');
  const login = at < 0 ? '' : sshLogin(authority.slice(0, at));
  const server = host(authority.slice(at + 1));
  const separator = url ? '/' : ':' + scp[2];
  const tail = (url || scp)[3] ?? '';
  const path = pathPart(prefix ? tail.replace(/\/$/, '') : tail);
  if (!prefix && (!path || tail.endsWith('/'))) fail('请填写完整仓库路径。');
  const scheme = (url ? protocol + '://' : '') + login;
  const base = scheme + server + separator;
  return { protocol, scheme, server, separator, path, base, full: base + path + (prefix && path ? '/' : '') };
}
export const prefix = (value) => parse(field(value), true).full;
export function ruleOf(input) {
  const mode = input.mode,
    remote = remoteName(input.remote);
  const rule = {
    mode,
    remote,
    recursive: input.recursive === true,
    nextRemote: targetName(input.nextRemote),
  };
  if (mode === 'rename') return { ...rule, from: '', to: '' };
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
      if (to === 'ssh' && from !== 'ssh') {
        rule.sshUser = input.sshUser === undefined || input.sshUser === '' ? '' : field(input.sshUser);
        if (rule.sshUser) sshLogin(rule.sshUser);
      }
      break;
    case 'template':
      from = prefix(from);
      if (!/\{(path|repo)\}/.test(to)) fail('模板需包含 {path} 或 {repo}。');
      parse(to.replace(/\{(path|repo)\}/g, 'example'));
      break;
    default:
      fail('请选择修改方式。');
  }
  return { ...rule, from, to };
}
export function replace(old, { mode, from, to, sshUser }) {
  if (mode === 'rename') return old;
  const { path, server, base, scheme, separator, protocol } = parse(old);
  if (mode === 'host' && server === from) {
    if (separator.startsWith(':') && to.includes(':')) fail('简写 SSH 地址不能指定端口，请用地址前缀替换。');
    const port = !to.includes(':') && server.includes(':') ? server.slice(server.indexOf(':')) : '';
    return scheme + to + port + separator + path;
  }
  if (mode === 'group' && path.startsWith(from + '/')) return base + to + path.slice(from.length);
  if (mode === 'protocol' && protocol === from) {
    if (from === to) return old;
    if (server.includes(':')) fail('非标准端口请用地址前缀替换。');
    return (
      (to === 'ssh' ? (sshUser ? sshLogin(sshUser) : '') + server + ':' : 'https://' + server + '/') + path
    );
  }
  if (from.startsWith(base) && old.startsWith(from)) {
    const rest = old.slice(from.length);
    if (mode === 'prefix') return to + rest;
    if (mode === 'template')
      return to.replace(/\{(path|repo)\}/g, (_, key) => (key === 'repo' ? rest.split('/').at(-1) : rest));
  }
}
export function allowed(url, targets, admin) {
  const { base } = parse(url);
  if (!admin && !targets.some((target) => target.startsWith(base) && url.startsWith(target)))
    fail('目标不在管理员允许的范围内。', 403);
}
