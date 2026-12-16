import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import path from 'node:path';

// Fixed programs only. Paths, names and identities travel as JSON on stdin,
// never as shell instructions or command-line switches.
const powershell = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
Add-Type -TypeDefinition @"
using System;
using System.IO;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class LocalRename {
  [StructLayout(LayoutKind.Sequential)]
  struct Info {
    public uint attrs, createLow, createHigh, accessLow, accessHigh, writeLow, writeHigh,
      volume, sizeHigh, sizeLow, links, indexHigh, indexLow;
  }
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern SafeFileHandle CreateFileW(string path, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
  [DllImport("kernel32.dll", SetLastError=true)]
  static extern bool GetFileInformationByHandle(SafeFileHandle handle, out Info info);
  [DllImport("kernel32.dll", SetLastError=true)]
  static extern bool SetFileInformationByHandle(SafeFileHandle handle, int cls, IntPtr buffer, uint length);
  static ulong Pair(uint high, uint low) { return ((ulong)high << 32) | low; }
  static string Id(Info i) { return i.volume + "/" + Pair(i.indexHigh, i.indexLow); }
  static string Stamp(Info i) {
    return Id(i) + "/" + Pair(i.sizeHigh,i.sizeLow) + "/" + Pair(i.createHigh,i.createLow) + "/" + Pair(i.writeHigh,i.writeLow);
  }
  public static string Run(string root, string directory, string from, string to, string expected) {
    List<SafeFileHandle> held = new List<SafeFileHandle>();
    try {
      string drive = Path.GetPathRoot(root);
      if (drive.Length != 3 || new DriveInfo(drive).DriveType != DriveType.Fixed) return "unsupported";
      string cursor = drive;
      Info parent = new Info();
      foreach(string component in root.Substring(drive.Length).Split(Path.DirectorySeparatorChar)) {
        cursor = Path.Combine(cursor,component);
        var handle = CreateFileW(cursor,128,3,IntPtr.Zero,3,0x02200000,IntPtr.Zero);
        held.Add(handle);
        if (handle.IsInvalid || !GetFileInformationByHandle(handle,out parent) || (parent.attrs & 0x410)!=16) return "directory";
      }
      if (Id(parent)!=directory) return "directory";
      if (String.IsNullOrEmpty(from)) return "ready";
      if (Path.GetFileName(from)!=from || Path.GetFileName(to)!=to) return "invalid";
      var source = CreateFileW(Path.Combine(root,from),0x10080,1,IntPtr.Zero,3,0x00200000,IntPtr.Zero);
      held.Add(source);
      if (source.IsInvalid) return "locked";
      Info file;
      if (!GetFileInformationByHandle(source,out file) || (file.attrs & 0x410)!=0 || file.links!=1 || Stamp(file)!=expected) return "changed";
      byte[] name = Encoding.Unicode.GetBytes(Path.Combine(root,to));
      int offset = IntPtr.Size*2;
      int size = offset+4+name.Length+2;
      IntPtr buffer = Marshal.AllocHGlobal(size);
      try {
        // FILE_RENAME_INFO, ReplaceIfExists = FALSE, RootDirectory = NULL.
        Marshal.Copy(new byte[size],0,buffer,size);
        Marshal.WriteInt32(buffer,offset,name.Length);
        Marshal.Copy(name,0,IntPtr.Add(buffer,offset+4),name.Length);
        if(SetFileInformationByHandle(source,3,buffer,(uint)size)) return "moved";
        int e=Marshal.GetLastWin32Error();
        if(e==80 || e==183) return "occupied";
        if(e==5 || e==32) return "locked";
        return "failed";
      } finally { Marshal.FreeHGlobal(buffer); }
    } finally { foreach(var handle in held) handle.Dispose(); }
  }
}
"@
while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    $r = ConvertFrom-Json -InputObject $line
    $result = [LocalRename]::Run($r.root,$r.directory,$r.from,$r.to,$r.expected)
  } catch { $result = 'failed' }
  [Console]::Out.WriteLine($result)
}
`;
const python = String.raw`
import sys, os, json, stat, ctypes, errno
lib = ctypes.CDLL(None, use_errno=True)
mac = sys.platform == 'darwin'
rename = getattr(lib, 'renameatx_np' if mac else 'renameat2', None)
def check(r):
    if not rename: return 'unsupported'
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    fd = os.open('/', flags)
    try:
        for part in r['root'].split('/'):
            if not part: continue
            child = os.open(part, flags, dir_fd=fd)
            os.close(fd)
            fd = child
        parent = os.fstat(fd)
        if str(parent.st_dev)+'/'+str(parent.st_ino) != r['directory']: return 'directory'
        if not r.get('from'): return 'ready'
        a, b = r['from'], r['to']
        if '/' in a or '/' in b or a in ('.','..') or b in ('.','..'): return 'invalid'
        s = os.stat(a,dir_fd=fd,follow_symlinks=False)
        identity = '/'.join(map(str,[s.st_dev,s.st_ino,s.st_size,s.st_mtime_ns,s.st_ctime_ns]))
        if not stat.S_ISREG(s.st_mode) or s.st_nlink != 1 or identity != r['expected']: return 'changed'
        if rename(fd,os.fsencode(a),fd,os.fsencode(b),4 if mac else 1)==0: return 'moved'
        e = ctypes.get_errno()
        if e in (errno.EEXIST,errno.ENOTEMPTY): return 'occupied'
        if e in (errno.ENOSYS,errno.ENOTSUP,errno.EINVAL): return 'unsupported'
        return 'failed'
    finally:
        os.close(fd)
for raw in sys.stdin.buffer:
    try: print(check(json.loads(raw.decode('utf-8'))), flush=True)
    except Exception: print('failed', flush=True)
`;
const windows = process.platform === 'win32';
const ticks = ns => ns / 100n + 116444736000000000n;
export const directoryId = s => s.dev + '/' + s.ino;
export const fileStamp = s => [directoryId(s),s.size,...(windows
  ? [ticks(s.birthtimeNs), ticks(s.mtimeNs)] : [s.mtimeNs, s.ctimeNs])].join('/');

export function openNative() {
  if (!((windows && process.arch === 'x64') ||
      (process.platform === 'linux' && ['x64','arm64'].includes(process.arch)) ||
      (process.platform === 'darwin' && process.arch === 'arm64'))) throw Error('当前平台只支持预演。');
  // Avoid launching the macOS developer-tools installer via its Python stub.
  const binary = windows ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    : process.platform === 'darwin'
      ? ['/Library/Developer/CommandLineTools/usr/bin/python3','/Applications/Xcode.app/Contents/Developer/usr/bin/python3'].find(existsSync)
      : '/usr/bin/python3';
  if (!binary) throw Error('当前平台只支持预演。');
  const args = windows ? ['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(powershell,'utf16le').toString('base64')]
    : ['-I','-S','-u','-c',python];
  const child = spawn(binary, args, { stdio: ['pipe','pipe','ignore'], windowsHide: true, shell: false });
  let pending, closed = false;
  function stop() {
    if (closed) return;
    closed = true;
    pending?.('unknown');
    child.stdin.end();
    child.kill();
  }
  child.once('error',stop);
  child.stdin.once('error',stop);
  child.once('exit',stop);
  createInterface({ input: child.stdout }).on('line', line => pending?.(line.trim()));
  return {
    request(payload) {
      if (closed || pending) throw Error('排他改名服务不可用，已停止。');
      return new Promise(resolve => {
        const timer=setTimeout(stop,15000);
        pending=answer=>{clearTimeout(timer);pending=undefined;resolve(answer);};
        child.stdin.write(JSON.stringify(payload)+'\n');
      });
    },
    close:stop,
  };
}
