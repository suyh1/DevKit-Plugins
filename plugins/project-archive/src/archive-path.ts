type LocalGrant = { path?: string; hostId?: string; platform: string };

/** Find the most specific local authorization for a path supplied by the overview. */
export function findArchiveFolder<T extends LocalGrant>(roots: T[], path: string) {
  let match: { root: T; folder: string[] } | undefined;
  for (const root of roots) {
    if (root.hostId || !root.path) continue;
    const windows = root.platform === 'win32';
    const normalize = (value: string) => (windows ? value.replaceAll('\\', '/') : value).replace(/\/+$/, '');
    const base = normalize(root.path),
      target = normalize(path);
    const prefix = windows ? base.toLowerCase() : base;
    const candidate = windows ? target.toLowerCase() : target;
    if (candidate !== prefix && !candidate.startsWith(prefix + '/')) continue;
    const folder = target
      .slice(base.length)
      .split('/')
      .filter((part) => part && part !== '.');
    if (folder.includes('..')) continue;
    if (!match || folder.length < match.folder.length) match = { root, folder };
  }
  return match;
}

export type ArchiveSeed = ({ path: string } | { text: string }) & { consume?: () => void };
export function archiveInput(seed: ArchiveSeed) {
  if ('path' in seed) return { path: seed.path, level: 6 };
  const match = /^(?:(仅打包|极速压缩|快速压缩|普通压缩|极限压缩)(?:代码)?项目|代码项目打包|打包代码项目|项目打包|打包项目)[ \t]+(["']?)((?:\/|[a-z]:[\\/]|\\\\)[^\r\n]*)\2$/i.exec(seed.text.trim());
  if (!match) return;
  const levels: Record<string, number> = { 仅打包: 0, 极速压缩: 1, 快速压缩: 3, 普通压缩: 6, 极限压缩: 9 };
  return { path: match[3], level: levels[match[1]] ?? 6 };
}
