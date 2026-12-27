export const metricLabels = [
  ['os', '操作系统与内核'],
  ['arch', 'CPU 架构'],
  ['glibc', 'C 运行库 / glibc'],
  ['cpus', 'CPU 核心数'],
  ['memoryGb', '内存总量'],
  ['diskRoot', '根分区使用率'],
  ['ulimitNofile', '文件句柄上限 (ulimit -n)'],
  ['node', 'Node.js 版本'],
  ['java', 'Java 版本'],
  ['python', 'Python 版本'],
  ['nginx', 'Nginx 版本'],
  ['containerRuntime', 'Docker / Podman 版本'],
  ['git', 'Git 版本'],
];

const severity = { match: 0, drift: 1, missing: 2, warn: 3 };

export function buildDriftMatrix(hosts, referenceId) {
  const ref = hosts.find(h => h.id === referenceId) || hosts.find(h => h.reachable) || hosts[0];
  if (!ref) return { referenceId: '', rows: [], driftCount: 0 };
  const rows = [];

  // Retain per-host evidence separately from the order-independent row status.
  function addRow(key, label, category, measure) {
    const values = Object.create(null);
    const reasons = Object.create(null);
    let status = 'match';
    for (const host of hosts) {
      const [value, level = 'match', reason = ''] = host.reachable
        ? measure(host) : ['不可达', 'warn', '主机不可达'];
      values[host.id] = value;
      reasons[host.id] = reason;
      if (severity[level] > severity[status]) status = level;
    }
    rows.push({ key, label, category, status, values, reasons });
  }

  addRow('clockSkew', '相对基准时钟偏移', '系统', host => {
    if (!ref.reachable || !Number.isFinite(host.clockOffsetMs) || !Number.isFinite(ref.clockOffsetMs)) {
      return ['未测量', 'missing', '缺少时钟偏移量'];
    }
    if (host.id === ref.id) return ['基准 (0s)'];
    const seconds = (host.clockOffsetMs - ref.clockOffsetMs) / 1000;
    const value = `${seconds >= 0 ? '+' : ''}${Number(seconds.toFixed(1))}s`;
    return Math.abs(seconds) >= 5 ? [value, 'warn', '时钟偏移达到 5 秒'] : [value];
  });

  for (const [key, label] of metricLabels) {
    const category = ['node', 'java', 'python', 'nginx', 'containerRuntime', 'git'].includes(key) ? '运行时' : '系统';
    const refValue = ref.metrics?.[key];
    addRow(key, label, category, host => {
      const value = host.metrics?.[key] ?? '-';
      if (value === '' || value === '-' || value === 'Windows N/A') return [value, 'missing', '未测量'];
      if (key === 'diskRoot') {
        const pct = Number.parseFloat(value);
        if (!Number.isFinite(pct)) return [value, 'missing', '未测量'];
        if (pct >= 85) return [value, 'warn', '根分区使用率达到 85%'];
      }
      if (key === 'ulimitNofile' && value !== 'unlimited') {
        const limit = Number(value);
        if (!Number.isFinite(limit) || limit < 0) return [value, 'missing', '未测量'];
        if (limit < 4096) return [value, 'warn', '文件句柄上限低于 4096'];
      }
      return value === refValue ? [value] : [value, 'drift', '与基准不同'];
    });
  }

  for (const [field, prefix, title, category] of [
    ['envHashes', 'env', '环境变量', '环境指纹'],
    ['files', 'file', '文件哈希', '目录一致性'],
  ]) {
    const names = [...new Set(hosts.flatMap(h => Object.keys(h[field] || {})))].sort();
    for (const name of names) {
      const read = host => Object.hasOwn(host[field] || {}, name) ? host[field][name] : 'MISSING';
      const refValue = read(ref);
      addRow(`${prefix}:${name}`, `${title} ${name}`, category, host => {
        const value = read(host);
        if (value === 'MISSING') return [value, 'missing', '未找到'];
        const shown = prefix === 'env' && !/^(?:SET#)?[0-9a-f]{8,64}$/i.test(value) ? '指纹格式异常' : value;
        return value === refValue ? [shown] : [shown, 'drift', '与基准不同'];
      });
    }
  }

  const driftCount = rows.filter(r => r.status !== 'match').length;
  return { referenceId: ref.id, rows, driftCount };
}
