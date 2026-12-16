import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { permitted, key } from '../names.mjs';

const idPattern = /^[a-f0-9-]{36}\.jsonl$/;
const maxSize = 8 * 1024 * 1024;
export const today = (at) => {
  const date = new Date(at);
  const pad = number => String(number).padStart(2,'0');
  return String(date.getFullYear()) + pad(date.getMonth()+1) + pad(date.getDate()) +
    '-' + pad(date.getHours()) + pad(date.getMinutes()) + pad(date.getSeconds());
};

// Keep batches outside the user-selected directory. Re-opening a report
// requires an explicit, fresh directory grant for the same path and identity.
async function area(store, grant) {
  const directory = await fs.realpath(store);
  const key = createHash('sha256').update(grant.root+'\0'+grant.directory).digest('hex');
  let folder = directory;
  for (const name of ['batch-rename', key]) {
    folder = path.join(folder,name);
    try { await fs.mkdir(folder,{mode:0o700}); }
    catch(error) { if (error.code !== 'EEXIST') throw error; }
    if (!(await fs.lstat(folder)).isDirectory() || await fs.realpath(folder) !== folder)
      throw Error('回执目录已变化，已停止。');
  }
  return folder;
}

export async function recent(store, grant) {
  const folder = await area(store,grant), rows = [];
  for (const name of await fs.readdir(folder)) {
    if (!idPattern.test(name)) continue;
    const stat = await fs.lstat(path.join(folder,name)).catch(()=>null);
    if (stat?.isFile() && stat.nlink === 1) rows.push({id:name, at:stat.mtimeMs});
  }
  return rows.sort((a,b)=>b.at-a.at);
}
export async function readRecord(store, grant, id) {
  if (typeof id !== 'string' || !idPattern.test(id)) throw Error('找不到对应操作记录。');
  const file = path.join(await area(store,grant),id);
  const stat = await fs.lstat(file,{bigint:true});
  if (!stat.isFile() || stat.nlink !== 1n || stat.size > maxSize) throw Error('记录文件无效或已超出大小限制。');
  const handle = await fs.open(file,'r');
  try {
    const current = await handle.stat({bigint:true});
    if (current.dev !== stat.dev || current.ino !== stat.ino || current.size !== stat.size)
      throw Error('记录已变化，请重新选择。');
    return await handle.readFile();
  } finally { await handle.close(); }
}

const validStamp = stamp => typeof stamp === 'string' && /^\d+\/\d+\/\d+\/-?\d+\/-?\d+$/.test(stamp);
const isMove = row => permitted(row.from) && permitted(row.to) && key(row.from) !== key(row.to) &&
  validStamp(row.stamp) && typeof row.change === 'string' && /^-?\d+$/.test(row.change);
export function replay(raw, grant) {
  try {
    const lines = raw.toString('utf8').split('\n');
    // Never infer success from a torn final line or an intent without a result.
    lines.pop();
    const meta = JSON.parse(lines.shift());
    if (meta?.version !== 1 || !['rename','undo'].includes(meta.mode) || meta.root !== grant.root ||
        meta.directory !== grant.directory || !Number.isSafeInteger(meta.at) ||
        !Array.isArray(meta.rows) || !meta.rows.length || meta.rows.length > 2000)
      throw Error();
    const rows = meta.rows.map((row,i)=>{
      if (!isMove(row)) throw Error();
      return {id:i, from:row.from, to:row.to, stamp:row.stamp, change:row.change, status:'pending', reason:'尚未处理'};
    });
    let complete = false;
    for (const line of lines) {
      if (complete) throw Error();
      const e = JSON.parse(line);
      if (e.status === 'end') { complete = true; continue; }
      const row = rows[e.id];
      if (!Number.isSafeInteger(e.id) || !row || !['intent','done','skipped','uncertain'].includes(e.status) ||
          !(row.status === 'pending' ? ['intent','skipped'].includes(e.status) :
            row.status === 'intent' && e.status !== 'intent')) throw Error();
      if (e.status === 'done') {
        if (!validStamp(e.stamp) || row.stamp.split('/').slice(0,3).join('/') !== e.stamp.split('/').slice(0,3).join('/') ||
            typeof e.change !== 'string' || !/^-?\d+$/.test(e.change)) throw Error();
        row.stamp=e.stamp; row.change=e.change;
      }
      row.status=e.status;
      row.reason=typeof e.reason === 'string' ? e.reason.slice(0,240) : '';
    }
    for (const row of rows) if (row.status === 'intent') {
      row.status='uncertain'; row.reason='上次执行中断，结果未核实。请在目录核对新旧文件名。';
    }
    return {mode:meta.mode, at:meta.at, rows, complete};
  } catch { throw Error('无法安全解释此版本或损坏的记录。只能导出原始回执。'); }
}

export async function beginRecord(store, grant, mode, rows) {
  const id = randomUUID()+'.jsonl';
  const folder = await area(store,grant);
  const handle = await fs.open(path.join(folder,id),'wx',0o600);
  const append = async value => {
    await handle.writeFile(JSON.stringify(value)+'\n');
    await handle.sync();
  };
  const header = {version:1,at:Date.now(),root:grant.root,directory:grant.directory,mode,
    rows:rows.map(({from,to,stamp,change})=>({from,to,stamp,change}))};
  try { await append(header); }
  catch(error) { await handle.close(); throw error; }
  return {id,append,close:()=>handle.close()};
}
