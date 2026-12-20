import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { atomicFile } from 'devkit:service';
import { displayLocalTimestamp, localFileTimestamp } from 'devkit:service';

import { collectBaseline } from './fleet-baseline.mjs';
import { prepareSshModule, sshExec } from 'devkit:service';

async function readSshBaseline(client, preferred, input, access) {
  const check = () => access.ensureCurrentSession?.();
  const { filename, command } = await prepareSshModule(client, preferred, 'inventory', check);
  check();
  const before = Date.now();
  const sample = Number(await sshExec(client, command(['-p', 'Date.now()'])));
  const after = Date.now();
  if (!Number.isSafeInteger(sample) || sample <= 0) throw new Error('目标主机未返回有效的时钟时间。');
  const encoded = Buffer.from(JSON.stringify(input), 'utf8').toString('base64url');
  check();
  const baseline = await sshExec(client, command([filename, encoded]), { timeout: 20_000, maxOutput: 96_000 });
  check();
  return { ...JSON.parse(baseline), clockOffsetMs: Math.round(sample - (before + after) / 2) };
}
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

const metricLabels = [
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

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// The original export format had no version. It used the same fields as v1.
function validateBaseline(input) {
  if (!record(input)) throw fail('离线基线应为 JSON 对象。');
  for (const key of ['schemaVersion', 'version']) {
    if (Object.hasOwn(input, key) && input[key] !== 1) throw fail(`离线基线 ${key} 仅支持版本 1。`);
  }
  for (const field of ['metrics', 'envHashes', 'files']) {
    const values = input[field];
    if (!record(values)) throw fail(`离线基线 ${field} 必须是对象。`);
    if (Object.keys(values).length > 200) throw fail(`离线基线 ${field} 最多允许 200 个字段。`);
    for (const [key, value] of Object.entries(values)) {
      if (!key || key.length > 512 || typeof value !== 'string' || value.length > 1024) {
        throw fail(`离线基线 ${field}.${key.slice(0, 80)} 必须为长度不超过 1024 的文本，字段名长度应为 1 到 512。`);
      }
    }
    if (field === 'metrics') {
      for (const [key] of metricLabels) {
        if (!Object.hasOwn(values, key)) throw fail(`离线基线缺少 metrics.${key}，请提供文本值。`);
      }
    }
  }
  for (const field of ['name', 'address']) {
    if (typeof input[field] !== 'string' || !input[field].trim()) throw fail(`离线基线 ${field} 必须为非空文本。`);
  }
  if (!Number.isSafeInteger(input.collectedAtMs) || input.collectedAtMs <= 0) throw fail('离线基线 collectedAtMs 必须为毫秒时间戳。');
  if (Object.hasOwn(input, 'reachable') && input.reachable !== true) throw fail('离线基线 reachable 必须为 true。');
  if (Object.hasOwn(input, 'clockOffsetMs') && input.clockOffsetMs !== null && !Number.isFinite(input.clockOffsetMs)) {
    throw fail('离线基线 clockOffsetMs 必须为数值或 null。');
  }
}

function restoreScan(scan) {
  if (!record(scan) || ![scan.id, scan.profileId, scan.profileName, scan.scannedAt].every(value => typeof value === 'string' && value)
      || !Number.isFinite(Date.parse(scan.scannedAt)) || !Array.isArray(scan.hosts) || !scan.hosts.length) throw fail('无效的历史扫描记录。');
  for (const host of scan.hosts) {
    if (!record(host) || ![host.id, host.name, host.address, host.error].every(value => typeof value === 'string')
        || typeof host.reachable !== 'boolean') throw fail('无效的历史主机快照。');
    if (host.reachable) validateBaseline(host);
    else Object.assign(host, { metrics: {}, envHashes: {}, files: {} });
  }
  // Never send a persisted (possibly malformed or stale) React cell to the UI.
  const reference = scan.matrix?.referenceId;
  return storedScan({ ...scan, matrix: buildDriftMatrix(scan.hosts, reference) });
}

// Only raw evidence and the chosen reference are needed to rebuild a matrix.
// Keep the recomputed count for the selector, never trust a persisted count.
function storedScan({ matrix, ...scan }) {
  return { ...scan, matrix: { referenceId:matrix.referenceId, driftCount:matrix.driftCount } };
}
function fullScan(scan) {
  return { ...scan, matrix:buildDriftMatrix(scan.hosts, scan.matrix.referenceId) };
}
function history(scans, payload) {
  const recent = scans.slice(0,20);
  if (payload.view !== 'summary') return recent.map(fullScan);
  return recent.map(({ id, profileId, profileName, scannedAt, matrix }) =>
    ({ id, profileId, profileName, scannedAt, summary:true, matrix:{ driftCount:matrix.driftCount } }));
}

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
        return value === refValue ? [value] : [value, 'drift', '与基准不同'];
      });
    }
  }

  const driftCount = rows.filter(r => r.status !== 'match').length;
  return { referenceId: ref.id, rows, driftCount };
}

const driftLabels = { match: '一致', missing: '缺失', drift: '漂移', warn: '告警' };
function buildMarkdownMatrix(scan, timeZone) {
  const hosts = scan.hosts || [];
  const cell = value => String(value).replaceAll('|', '\\|').replace(/[\r\n]+/g, ' ');
  const header = ['检查维度', '分类', '状态', ...hosts.map(h => cell(h.name))];
  const lines = [
    `# 多机环境漂移巡检报告 · ${scan.profileName}`,
    '',
    `- **扫描时间**：${displayLocalTimestamp(new Date(scan.scannedAt), timeZone)}`,
    `- **参与主机**：${hosts.length} 台（基准：${hosts.find((h) => h.id === scan.matrix.referenceId)?.name || '-'}）`,
    `- **漂移 / 告警项**：${scan.matrix.driftCount} / ${scan.matrix.rows.length}`,
    '',
    `| ${header.join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
  ];
  for (const row of scan.matrix.rows) {
    const details = hosts.map(h => {
      const reason = row.reasons[h.id];
      return cell(row.values[h.id] + (reason ? `（${reason}）` : ''));
    });
    lines.push(`| ${cell(row.label)} | ${row.category} | ${driftLabels[row.status]} | ${details.join(' | ')} |`);
  }
  return lines.join('\n') + '\n';
}

export async function createFleetRadar(directory, { lan } = {}) {
  const folder = path.join(directory, 'fleet-radar');
  const file = path.join(folder, 'state.json');
  await mkdir(folder, { recursive: true });

  let state = {
    profiles: [
      {
        id: 'default-local',
        name: '默认环境基线巡检',
        hostIds: ['local'],
        referenceHostId: 'local',
        envKeys: ['NODE_ENV', 'JAVA_HOME', 'PATH'],
        watchDir: '',
        updatedAt: new Date().toISOString(),
      },
    ],
    scans: [],
    invalidScans: [],
  };

  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'));
    if (Array.isArray(parsed.profiles)) state.profiles = parsed.profiles;
    if (Array.isArray(parsed.invalidScans)) state.invalidScans = parsed.invalidScans;
    for (const scan of Array.isArray(parsed.scans) ? parsed.scans : []) {
      try { state.scans.push(restoreScan(scan)); }
      catch { state.invalidScans.push(scan); }
    }
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }

  let writes = Promise.resolve();
  function commit(access, update) {
    const result = writes.then(async () => {
      // Updates replace arrays and never mutate a published object. Long scans
      // run outside the queue and recheck their chosen profile when committing.
      access.ensureCurrentSession?.();
      const next = { ...state, ...update() };
      await atomicFile(file, JSON.stringify(next), 0o600, { beforeReplace:access.ensureCurrentSession });
      state = next;
    });
    writes = result.catch(() => {});
    return result;
  }

  function profileFor(selection, allowDefault = false) {
    const profile = allowDefault && !Object.hasOwn(selection, 'id')
      ? state.profiles[0] : state.profiles.find(item => item.id === selection.id);
    if (!profile) throw fail('巡检方案已移除，请刷新后重新选择。', 404);
    if (selection.updatedAt !== undefined && profile.updatedAt !== selection.updatedAt) {
      throw fail('巡检方案已变更，请刷新后核对并重新选择。', 409);
    }
    return profile;
  }

  function listAvailableHosts() {
    const items = [{ id: 'local', name: `本机 (${os.hostname()})`, address: '127.0.0.1', kind: 'local' }];
    try {
      const lanCoord = lan?.();
      const saved = lanCoord?.sharedHosts?.({ jar: false, nginx: false }, { edit: false, diagnose: true }) || [];
      for (const h of saved) {
        if (h.protocol === 'ssh' || h.mode === 'ssh') {
          items.push({ id: h.id, name: h.name || h.address, address: `${h.address}:${h.port || 22}`, kind: 'ssh' });
        }
      }
    } catch { /* optional */ }
    return items;
  }

  return {
    async request(action, payload = {}, access = { edit: true, scan: true }) {
      if (action === 'get') {
        if (payload.view === 'detail') {
          const selected = state.scans.find(scan => scan.id === payload.id);
          if (!selected) throw fail('巡检结果不存在或已过期，请刷新后重新选择。', 404);
          return { scan:fullScan(selected) };
        }
        return {
          ...(payload.view === 'summary' && { summary:true }),
          profiles: state.profiles,
          scans: history(state.scans, payload),
          invalidScanCount: state.invalidScans.length,
          availableHosts: listAvailableHosts(),
        };
      }

      if (action === 'remove-invalid-scans') {
        if (!access.edit) throw fail('未授予扫描历史删除权限。', 403);
        await commit(access, () => {
          if (payload.count !== state.invalidScans.length) throw fail('异常记录数量已变化，请刷新后重试。', 409);
          return { invalidScans: [] };
        });
        return { invalidScanCount: 0 };
      }

      if (action === 'save-profile') {
        if (!access.edit) throw fail('未授予环境基线方案编辑权限。', 403);
        const name = String(payload.name || '').trim().slice(0, 80);
        if (!name) throw fail('请填写巡检方案名称。');
        const hostIds = Array.isArray(payload.hostIds) && payload.hostIds.length
          ? [...new Set(payload.hostIds.map((id) => String(id)))]
          : ['local'];
        const envKeys = (Array.isArray(payload.envKeys) ? payload.envKeys : String(payload.envKeys || '').split(/[,\s]+/))
          .map((k) => String(k).trim()).filter(Boolean);
        if (envKeys.length > 30) throw fail('最多填写 30 个环境变量名，当前 ' + envKeys.length + ' 个。请调整后再保存。');
        if (envKeys.some(key => key.length > 512)) throw fail('单个环境变量名长度不能超过 512。');
        const id = payload.id === undefined ? randomUUID() : payload.id;
        await commit(access, () => {
          const existing = payload.id === undefined ? null : profileFor(payload);
          const item = {
            id, name, hostIds,
            referenceHostId: hostIds.includes(payload.referenceHostId) ? payload.referenceHostId : hostIds[0],
            envKeys,
            watchDir: String(payload.watchDir || '').trim().slice(0, 400),
            updatedAt: new Date(Math.max(Date.now(), (Date.parse(existing?.updatedAt) || 0) + 1)).toISOString(),
          };
          return {
            profiles: existing ? state.profiles.map(p => p.id === id ? item : p) : [item, ...state.profiles],
          };
        });
        return { id, profiles: state.profiles, scans: history(state.scans, payload), availableHosts: listAvailableHosts() };
      }

      if (action === 'remove-profile') {
        if (!access.edit) throw fail('未授予巡检方案删除权限。', 403);
        await commit(access, () => {
          const profile = profileFor(payload);
          return { profiles: state.profiles.filter(p => p.id !== profile.id) };
        });
        return { profiles: state.profiles, scans: history(state.scans, payload), availableHosts: listAvailableHosts() };
      }

      if (action === 'scan') {
        if (!access.scan) throw fail('未授予触发环境漂移扫描权限。', 403);
        await writes;
        const profile = profileFor(payload, true);
        const external = Object.hasOwn(payload, 'externalBaseline') ? structuredClone(payload.externalBaseline) : null;
        if (Object.hasOwn(payload, 'externalBaseline')) validateBaseline(external);
        const available = listAvailableHosts();
        const byId = new Map(available.map(host => [host.id, host]));
        const hosts = [];
        async function collect(hostId) {
          access.ensureCurrentSession?.();
          if (hostId === 'local') {
            return collectBaseline({ envKeys: profile.envKeys, watchDir: profile.watchDir });
          }
          const info = byId.get(hostId);
          const identity = { id: hostId, name: info?.name || '已移除的主机', address: info?.address || '-' };
          try {
            if (!info) throw new Error('远程 SSH 档案已移除，请更新巡检方案。');
            if (access.allowSsh === false) throw new Error('未授予远程主机诊断权限。');
            const { client, platform } = await lan().openManagedSsh(hostId);
            try {
              access.ensureCurrentSession?.();
              const baseline = await readSshBaseline(client, platform, { envKeys: profile.envKeys, watchDir: profile.watchDir }, access);
              validateBaseline(baseline);
              return { ...baseline, ...identity, error: '' };
            } finally { client.destroy(); }
          } catch (error) {
            return { ...identity, reachable: false, error: error.message, metrics: {}, envHashes: {}, files: {} };
          }
        }

        // Bound simultaneous SSH connections and retain the configured matrix order.
        for (let i = 0; i < profile.hostIds.length; i += 3) {
          const batch = await Promise.allSettled(profile.hostIds.slice(i,i+3).map(collect));
          for (const result of batch) {
            if (result.status === 'rejected') throw result.reason;
            hosts.push(result.value);
          }
        }

        // Allow importing an external baseline JSON snapshot for offline air-gapped comparison
        if (external) {
          hosts.push({
            id: `imported-${randomUUID().slice(0, 6)}`,
            name: external.name.slice(0, 60),
            address: external.address.slice(0, 256),
            reachable: true,
            error: '',
            collectedAtMs: external.collectedAtMs,
            clockOffsetMs: null,
            metrics: external.metrics,
            envHashes: external.envHashes,
            files: external.files,
          });
        }

        const refId = payload.referenceHostId || profile.referenceHostId || hosts[0]?.id;
        const scan = {
          id: randomUUID(),
          profileId: profile.id,
          profileName: profile.name,
          scannedAt: new Date().toISOString(),
          hosts,
          matrix: buildDriftMatrix(hosts, refId),
        };
        await commit(access, () => {
          profileFor(profile);
          return { scans: [storedScan(scan), ...state.scans].slice(0, 20) };
        });
        return { scan, scans: history(state.scans, payload), profiles: state.profiles, availableHosts: available };
      }

      if (action === 'export-baseline') {
        if (!access.scan) throw fail('未授予采集环境基线的权限。', 403);
        await writes;
        access.ensureCurrentSession?.();
        const profile = profileFor(payload, true);
        const baseline = await collectBaseline({ envKeys: profile.envKeys, watchDir: profile.watchDir });
        await writes;
        profileFor(profile);
        return { text: JSON.stringify({ schemaVersion: 1, ...baseline }, null, 2), filename: `环境基线-${os.hostname()}-${localFileTimestamp(new Date(), payload.timeZone)}.json` };
      }

      if (action === 'export-report') {
        await writes;
        const stored = Object.hasOwn(payload, 'id') ? state.scans.find(s => s.id === payload.id) : state.scans[0];
        if (!stored) throw fail('巡检结果不存在或已过期，请刷新后重新选择。', 404);
        const scan = fullScan(stored);
        const stamp = localFileTimestamp(new Date(scan.scannedAt), payload.timeZone);
        if (payload.format === 'csv') return { id: scan.id, scan, filename: `环境巡检-${stamp}.csv` };
        return { id: scan.id, text: buildMarkdownMatrix(scan, payload.timeZone), filename: `环境巡检-${stamp}.md` };
      }

      throw fail('未知的多机环境基线比对操作。', 404);
    },
    async close() { await writes; },
  };
}
