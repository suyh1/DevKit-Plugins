// A loopback endpoint alone is not proof: Docker port mappings, tunnels and
// other local proxies may lead to a different machine or filesystem.
import { execFile } from 'node:child_process';
import { opendir, readFile, readlink, stat, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const loopback = address => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address);
// A dual-stack listener may expose an IPv4 connection in tcp6 as
// IPv4-mapped IPv6. A native ::1 connection with the same ports is unrelated.
function matchesAddress(hex, address) {
  if (address === '::1') return hex === '00000000000000000000000001000000';
  return ['127.0.0.1', '::ffff:127.0.0.1'].includes(address) &&
    ['0100007F', '0000000000000000FFFF00000100007F'].includes(hex);
}

export function peerSocket(table, socket, uid) {
  for (const row of table.trim().split('\n')) {
    const [, local = '', remote = '', state, , , , owner, , inode] = row.trim().split(/\s+/);
    if (state !== '01' || owner !== String(uid) || !/^[1-9]\d*$/.test(inode)) continue;
    const [source, port] = local.split(':'), [target, peer] = remote.split(':');
    if (matchesAddress(source, socket.remoteAddress) && matchesAddress(target, socket.localAddress) &&
        parseInt(port, 16) === socket.remotePort && parseInt(peer, 16) === socket.localPort)
      return 'socket:[' + inode + ']';
  }
}

async function linuxGuacd(socket, uid, root, info, signal) {
  const readPeer = async table => peerSocket(await readFile('/proc/net/' + table, { encoding: 'utf8', signal }), socket, uid);
  const peer = socket.remoteAddress === '::1' ? await readPeer('tcp6') : await readPeer('tcp') || await readPeer('tcp6');
  if (!peer) return false;
  const namespace = await readlink('/proc/self/ns/mnt');
  // Check only the executable identity and socket descriptors. Never read
  // process arguments, authentication material or other users' environments.
  const deadline = Date.now() + 1200;
  for await (const entry of await opendir('/proc')) {
    if (signal.aborted || Date.now() > deadline) return false;
    if (!/^\d+$/.test(entry.name)) continue;
    const processDir = '/proc/' + entry.name;
    try {
      if (path.basename(await readlink(processDir + '/exe')) !== 'guacd' ||
          (await stat(processDir)).uid !== uid || await readlink(processDir + '/ns/mnt') !== namespace) continue;
      const theirRoot = await stat(processDir + '/root' + root);
      if (theirRoot.dev !== info.dev || theirRoot.ino !== info.ino) continue;
      for await (const fd of await opendir(processDir + '/fd')) {
        if (signal.aborted || Date.now() > deadline) return false;
        if (await readlink(processDir + '/fd/' + fd.name).catch(() => '') === peer) return true;
      }
    } catch { /* Inaccessible or exited process. */ }
  }
  return false;
}

async function macGuacd(socket, uid, signal) {
  const { stdout } = await run('/usr/sbin/lsof', ['-nP', '-a', '-u', String(uid),
    '-iTCP:' + socket.remotePort, '-sTCP:ESTABLISHED', '-Fpcun'], { signal, timeout: 1500, maxBuffer: 65536 });
  const address = value => value.includes(':') ? '[' + value + ']' : value;
  const peer = 'n' + address(socket.remoteAddress) + ':' + socket.remotePort + '->' +
    address(socket.localAddress) + ':' + socket.localPort;
  return stdout.split(/^p\d+$/m).some(process => {
    const fields = process.split('\n');
    return fields.includes('cguacd') && fields.includes('u' + uid) && fields.includes(peer);
  });
}

// Return no location on unsupported hosts or any uncertainty. The desktop
// session remains available and the host can still explicitly map a volume.
export async function localDriveRoot(endpoint, socket, signal) {
  if (!['linux', 'darwin'].includes(process.platform) || !process.geteuid?.() ||
      !(loopback(endpoint.host) || endpoint.host === 'localhost') ||
      !loopback(socket.remoteAddress) || !loopback(socket.localAddress) || endpoint.port !== socket.remotePort) return;
  try {
    const uid = process.geteuid();
    const root = await realpath(tmpdir());
    const info = await stat(root);
    if (!info.isDirectory() || ![0, uid].includes(info.uid) || ((info.mode & 0o022) && !(info.mode & 0o1000))) return;
    const verified = process.platform === 'linux'
      ? await linuxGuacd(socket, uid, root, info, signal)
      : await macGuacd(socket, uid, signal);
    if (verified && !signal.aborted && socket.writable) return root;
  } catch { /* No automatic drive without a verified same-user gateway. */ }
}
