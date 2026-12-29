import { once } from 'node:events';
import { createServer } from 'node:net';
import path from 'node:path';

export async function ftpFixture({ unix = false, rejectRename, rejectDelete } = {}) {
  const files = new Map([['/incoming/readme.txt', Buffer.from('hello')]]);
  const directories = new Set(['/', '/incoming']);
  let credentials;
  const sockets = new Set();
  const control = createServer(socket => {
    let user, login, current = '/', from, data;
    credentials = () => [user, login, current];
    function listing() {
      const row = (file, dir, size) => {
        const name = path.posix.basename(file);
        return unix ? (dir ? 'drwxr-xr-x' : '-rw-r--r--') + ' 1 ftp ftp ' + size + ' Jan 10 12:00 ' + name + '\r\n'
          : 'modify=20250204101112;Type=' + (dir ? 'Dir' : 'FILE') + ';size=' + size + '; ' + name + '\r\n';
      };
      const child = p => p !== current && path.posix.dirname(p) === current;
      return [...directories].filter(child).map(p => row(p, true, 0)).join('') +
        [...files].filter(([p]) => child(p)).map(([p, content]) => row(p, false, content.length)).join('');
    }
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.setEncoding('utf8');
    const reply = line => socket.write(line + '\r\n');
    reply('220 local fixture');
    let buffer = '';
    socket.on('data', chunk => {
      buffer += chunk;
      while (buffer.includes('\r\n')) {
        const end = buffer.indexOf('\r\n'), line = buffer.slice(0,end);
        buffer = buffer.slice(end+2);
        const [cmd, ...args] = line.split(' '), arg = args.join(' ');
        switch (cmd) {
          case 'USER': user = arg; reply('331 Password'); break;
          case 'PASS': login = arg; reply('230 OK'); break;
          case 'CWD':
            if (!directories.has(arg)) { reply('550 No such directory'); break; }
            current = arg; reply('250 OK'); break;
          case 'PWD': reply('257 "' + current + '"'); break;
          case 'FEAT': reply(unix ? '211 End' : '211-Features\r\n MLST type*;size*;\r\n211 End'); break;
          case 'EPSV': {
            const server = createServer().listen(0, '127.0.0.1');
            data = once(server, 'connection').then(([conn]) => { server.close(); return conn; });
            server.on('listening', () => reply('229 (|||' + server.address().port + '|)'));
            break;
          }
          case 'MLSD': case 'LIST': case 'RETR': case 'STOR':
            reply('150 Starting');
            void data.then(async conn => {
              if (cmd === 'STOR') {
                const chunks = [];
                for await (const chunk of conn) chunks.push(chunk);
                files.set(arg, Buffer.concat(chunks));
              } else {
                const ended = once(conn, 'close');
                conn.end(cmd === 'RETR' ? files.get(arg) : listing());
                await ended;
              }
              reply('226 Complete');
            });
            break;
          case 'MKD': directories.add(arg); reply('257 "' + arg + '"'); break;
          case 'RMD':
            if ([...directories, ...files.keys()].some(p => p.startsWith(arg + '/'))) reply('550 Not empty');
            else { directories.delete(arg); reply('250 OK'); }
            break;
          case 'RNFR': from = arg; reply('350 Ready'); break;
          case 'RNTO':
            if (files.has(arg) || directories.has(arg) || rejectRename?.(from, arg)) { reply('550 Cannot rename'); break; }
            for (const name of [...directories]) {
              if (name === from || name.startsWith(from + '/')) {
                directories.add(arg + name.slice(from.length));
                directories.delete(name);
              }
            }
            for (const [name, content] of [...files]) {
              if (name === from || name.startsWith(from + '/')) {
                files.set(arg + name.slice(from.length), content);
                files.delete(name);
              }
            }
            reply('250 OK'); break;
          case 'SIZE': reply('502 SIZE not supported'); break;
          case 'DELE':
            if (rejectDelete?.(arg)) { reply('550 Cannot delete'); break; }
            files.delete(arg); reply('250 OK'); break;
          case 'QUIT': socket.end(); break;
          default: reply('200 OK');
        }
      }
    });
  }).listen(0, '127.0.0.1');
  await once(control, 'listening');
  return { files, directories, port: control.address().port, credentials: () => credentials(), async close() {
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => control.close(resolve));
  } };
}
