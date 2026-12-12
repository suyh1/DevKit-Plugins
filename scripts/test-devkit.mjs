import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';

const repo = realpathSync(path.join(import.meta.dirname, '..'));
const explicit = process.env.DEVKIT_HOST_REPO;
const entry = 'scripts/dev-plugins.mjs';

function skipReason(host) {
  if (!existsSync(host)) return '未找到宿主目录';
  if (!explicit) {
    if (!existsSync(path.join(host, '.git'))) return '未找到宿主 Git 仓库';
    const remote = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: host, encoding: 'utf8', windowsHide: true });
    if (!/^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)suyh1\/DevKit(?:\.git)?\/?$/i.test(remote.stdout?.trim() ?? ''))
      return '未识别宿主来源，可用 DEVKIT_HOST_REPO 指定受信任的路径';
  }
  let pkg;
  try { pkg = JSON.parse(readFileSync(path.join(host, 'package.json'), 'utf8')); }
  catch { return '无法读取宿主 package.json'; }
  if (pkg?.name !== 'devkit' || !existsSync(path.join(host, entry)) || !pkg.scripts?.posttest?.includes('--if-changed'))
    return '请使用支持自动联调的 DevKit 源码';
  if (!existsSync(path.join(host, 'node_modules/vite/package.json'))) return '请在宿主仓库执行 npm ci';
}

function checkHost() {
  if (process.env.DEVKIT_PLUGIN_CHECK_ACTIVE === '1') return;
  const reasons = [];
  for (const dir of explicit ? [explicit] : ['../DevKit', '../toolkit']) {
    const host = path.resolve(repo, dir);
    const reason = skipReason(host);
    if (reason) {
      reasons.push(dir + ' ' + reason);
      continue;
    }
    // Run the host directly. Calling npm test here would chain the two posttest hooks.
    const child = spawnSync(process.execPath, [path.join(host, entry), '--if-changed'], {
      cwd: host, stdio: 'inherit', windowsHide: true,
      env: { ...process.env, DEVKIT_PLUGINS_REPO: repo, DEVKIT_PLUGIN_CHECK_ACTIVE: '1' },
    });
    if (child.error) throw child.error;
    process.exitCode = child.status ?? 1;
    return;
  }
  console.log('跳过插件联调。' + reasons.join('。') + '。');
}

checkHost();
