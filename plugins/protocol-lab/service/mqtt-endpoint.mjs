import { X509Certificate } from 'node:crypto';
import { isIP } from 'node:net';

// Accept a host, never a URI. The displayed target and the TLS connection must
// agree, including IPv6 and custom ports. No implicit URL/credential parsing.
export function endpoint({ host = '127.0.0.1', port, ca = '' }) {
  if (typeof host !== 'string' || !host || host.length > 253 || /[^\x21-\x7e]|%/.test(host))
    throw Error('请填写域名或 IP 地址，域名请使用 ASCII 形式。');
  if (host.startsWith('[') && host.endsWith(']') && isIP(host.slice(1, -1)) === 6) host = host.slice(1, -1);
  host = host.toLowerCase();
  const ip = isIP(host);
  if (!ip && (host.split('.').some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
      host.split('.').every(label => /^(?:\d+|0x[\da-f]+)$/.test(label))))
    throw Error('请填写完整 IP 或域名，不含协议、端口、账号或路径。');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('端口范围为 1 到 65535。');
  const target = 'mqtts://' + (ip === 6 ? '[' + host + ']' : host) + ':' + port;
  const options = { host, port, rejectUnauthorized: true, minVersion: 'TLSv1.2' };
  if (!ip) options.servername = host;

  // A private CA replaces the default roots for this connection only.
  let fingerprint = '';
  if (ca !== '') {
    try {
      if (typeof ca !== 'string' || ca.length > 32768 ||
          !/^-----BEGIN CERTIFICATE-----[\sA-Za-z0-9+/=]+-----END CERTIFICATE-----$/.test(ca.trim())) throw Error();
      const cert = new X509Certificate(ca);
      if (!cert.ca) throw Error();
      options.ca = cert.toString();
      fingerprint = cert.fingerprint256;
    } catch {
      throw Error('请输入一张有效的 PEM 格式 CA 证书，最多 32 KiB。请勿粘贴私钥。');
    }
  }
  return { options, target, local: host === '127.0.0.1', fingerprint };
}
