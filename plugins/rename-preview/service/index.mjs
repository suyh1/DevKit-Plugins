import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { key, namesFor, permitted } from '../names.mjs';
import { openNative, directoryId, fileStamp } from './native.mjs';
import { beginRecord, recent, readRecord, replay, today } from './records.mjs';

const stat = file => fs.lstat(file,{bigint:true});
const clauses = {
  occupied:'目标已被占用，未覆盖', locked:'文件被占用或未获写入权限',
  changed:'文件身份或内容已变化', directory:'目录已变化或无法锁定',
  invalid:'名称无效', unsupported:'当前文件系统不支持排他改名', failed:'系统未能改名，请检查名称和文件权限',
};
function usable(file) {
  if (!file?.isFile() || file.nlink !== 1n || !file.ino) return false;
  return true;
}
function identity(s) { return {stamp:fileStamp(s), change:String(s.ctimeNs)}; }
const same = (row,s) => usable(s) && fileStamp(s) === row.stamp && String(s.ctimeNs) === row.change;
// After a successful move Windows can inherit a recently deleted target's
// creation time (NTFS tunnelling). POSIX updates ctime. Keep comparing the
// exact file ID, size and mtime, then record the complete new identity.
function sameAfterRename(row,s) {
  if (!usable(s)) return false;
  const after=fileStamp(s).split('/');
  return row.stamp.split('/').every((field,i)=>i===(process.platform==='win32'?3:4) || field===after[i]);
}
function view(row,id) {
  return {id,from:row.from,to:row.to,reason:row.reason,status:row.status};
}
export function validPath(root, name, os = process.platform) {
  if (!permitted(name)) return false;
  const full = path.join(root,name);
  if (os === 'win32') return full.length < 260;
  return Buffer.byteLength(os === 'darwin' ? full.normalize('NFD') : full) < (os === 'darwin' ? 1024 : 4096);
}
async function assertRoot(grant) {
  const s = await stat(grant.root);
  if (!s.isDirectory() || !s.ino || directoryId(s)!==grant.directory || await fs.realpath(grant.root)!==grant.root)
    throw Error('授权目录已变化，请重新选择。');
}
// Mutations still re-enumerate the live directory. Only keep the two relevant equivalence classes.
async function entries(grant, candidate) {
  await assertRoot(grant);
  const folder = await fs.opendir(grant.root);
  const names=[];
  const relevant=candidate && new Set([key(candidate.from), key(candidate.to)]);
  let seen=0;
  for await (const entry of folder) {
    if (++seen > 2000) throw Error('当前目录超过 2,000 项，请按较小目录处理。');
    if (!relevant || relevant.has(key(entry.name))) names.push(entry.name);
  }
  return names;
}
function counts(names) {
  const map = new Map();
  for (const name of names) {
    const normalized=key(name);
    map.set(normalized,(map.get(normalized)??0)+1);
  }
  return map;
}
function selected(rows,ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length>2000 || ids.some(i=>!Number.isSafeInteger(i)||!rows[i]||rows[i].status!=='ready'))
    throw Error('选择中包含无效项，请刷新并重新勾选。');
  const wanted = new Set(ids);
  if (wanted.size!==ids.length) throw Error('选择中存在重复项。');
  return rows.filter((_,i)=>wanted.has(i));
}
async function inspectBatch(items, inspect) {
  const results=[];
  for (let start=0; start<items.length; start+=8) {
    results.push(...await Promise.all(items.slice(start,start+8).map(inspect)));
  }
  return results;
}
const privateName = name => /^\.|^(?:authorized_keys|id_rsa|id_ed25519|.*\.(?:pem|key|pfx|p12))$/i.test(name);
function remoteDirectory(root, config) {
  if (!path.isAbsolute(root) || path.normalize(root) !== root || /^[/\\]{2}/.test(root)) return false;
  const parts = root.slice(path.parse(root).root.length).split(path.sep);
  const system = /^(?:etc|bin|boot|dev|proc|sys|run|root|sbin|lib(?:32|64)?|usr|system|applications|library|windows|program files(?: \(x86\))?|programdata|recovery)$/i;
  return parts.length >= 2 && !parts.some(privateName) && !system.test(parts[0]) &&
    !/^var[\\/](?:log|lib|run|spool|cache)(?:[\\/]|$)/i.test(parts.join(path.sep)) &&
    [homedir(), config].every(file => {
      const relative = path.relative(root, file);
      return path.isAbsolute(relative) || relative === '..' || relative.startsWith('..'+path.sep);
    });
}
async function snapshot(grant) {
  const names = (await entries(grant)).sort();
  const existing = counts(names);
  const rows=await inspectBatch(names,async from=>{
    let reason='';
    if (grant.remote && privateName(from)) reason='跳过敏感文件';
    else if (from.includes('\uFFFD') || !validPath(grant.root,from)) reason='名称或完整路径不符合限制';
    else if (existing.get(key(from))!==1) reason='大小写或 Unicode 形式冲突';
    const s = !reason && await stat(path.join(grant.root,from)).catch(()=>null);
    if (!reason && !usable(s)) reason='跳过目录、链接、不可读或身份不明确的文件';
    return {from,reason,status:reason?'blocked':'ready',...(!reason && identity(s))};
  });
  await assertRoot(grant);
  return rows;
}
async function checkCandidate(grant,row,names) {
  if (grant.remote && (privateName(row.from) || privateName(row.to))) return '不能改动敏感文件名';
  if (!validPath(grant.root,row.from)||!validPath(grant.root,row.to)) return '保留名、非法名称或路径过长';
  if (row.from===row.to) return '名称不变';
  if (key(row.from)===key(row.to)) return '仅大小写或 Unicode 形式不同';
  if (names.has(key(row.to))) return clauses.occupied;
  if (names.get(key(row.from))!==1) return '原文件不存在或存在同名冲突';
  const s = await stat(path.join(grant.root,row.from)).catch(()=>null);
  if (!same(row,s)) return clauses.changed;
  return '';
}

export function createRename(store) {
  let grant, plan, job, closed = false, busy;
  function verify(input,ctx) {
    ctx.authorize();
    if (closed || !grant || grant.owner !== ctx.owner || input.grant !== grant.id)
      throw Error('目录授权已失效，请重新选择目录。');
  }
  async function scan(grant) {
    const rows = await snapshot(grant);
    grant.files=rows;
    const history=await recent(store,grant);
    return {grant:grant.id,root:grant.root,rows:rows.map(view),history,notice:grant.notice};
  }
  async function choose(ctx, input) {
    const result = ctx.remote ? { filePaths:[input.directory] } : await ctx.dialog.showOpenDialog({title:'选择要整理的本机目录（仅当前层）',properties:['openDirectory']});
    ctx.authorize();
    if (result.canceled || !result.filePaths[0]) return null;
    if (ctx.remote && (typeof input.directory !== 'string' || !path.isAbsolute(input.directory)))
      throw Error('请选择共享主机绝对目录。');
    const root = path.resolve(result.filePaths[0]);
    const s = await stat(root);
    const config = await fs.realpath(store);
    const relative = path.relative(config,root);
    if (ctx.remote && !remoteDirectory(root, config)) throw Error('该目录不允许远程批量改名。');
    if (!s.isDirectory() || !s.ino || await fs.realpath(root)!==root || path.dirname(root)===root ||
        (!relative || (!path.isAbsolute(relative) && relative!=='..' && !relative.startsWith('..'+path.sep))) ||
        process.platform==='win32' && !/^[A-Za-z]:\\/.test(root))
      throw Error('请选择本机普通目录。不能使用磁盘根目录、共享盘、链接或应用配置目录。');
    const next = {id:randomUUID(),root,remote:ctx.remote,directory:directoryId(s),owner:ctx.owner,notice:''};
    let helper;
    try {
      helper=openNative();
      const answer=await helper.request({root,directory:next.directory});
      if (answer!=='ready') throw Error();
    } catch { next.notice='本机无法启用排他改名，仅可预演。请检查本地文件系统与系统运行环境。'; }
    finally { helper?.close(); }
    const resultView=await scan(next);
    ctx.authorize();
    grant=next;plan=undefined;
    return resultView;
  }
  async function review(input,ctx) {
    let rows, mode='rename';
    if (input.action === 'preview') {
      rows=selected(grant.files,input.ids);
      const names=namesFor(rows.map(r=>r.from),input.options);
      rows=rows.map((row,i)=>({...row,to:names[i]}));
    } else {
      const report=replay(await readRecord(store,grant,input.record),grant);
      const undo=input.action==='undo';
      if (undo && report.mode==='undo') throw Error('撤回记录不能再次反向应用，请重新预演。');
      mode=undo?'undo':report.mode;
      rows=report.rows.filter(r=>undo?r.status==='done':['pending','skipped'].includes(r.status));
      if (!rows.length) throw Error(undo?'没有已核实的成功项。':'没有可重新核对的未完成项。');
      if (undo) rows=rows.reverse().map(r=>({...r,from:r.to,to:r.from}));
    }
    const existing = counts(await entries(grant)), dest = counts(rows.map(r=>r.to)), src = counts(rows.map(r=>r.from));
    await inspectBatch(rows,async row=>{
      const reason = dest.get(key(row.to))!==1 || src.get(key(row.from))!==1
        ? '本批存在重名或等价名称' : await checkCandidate(grant,row,existing);
      row.reason=reason;
      row.status=reason?'blocked':'ready';
    });
    verify(input,ctx);
    plan={id:randomUUID(),mode,rows,expires:Date.now()+10*60*1000};
    return {plan:plan.id,mode,rows:rows.map(view)};
  }
  async function record(id) {
    const data=replay(await readRecord(store,grant,id),grant);
    return {record:id,...data,rows:data.rows.map(view)};
  }
  async function execute(input,ctx) {
    if (grant.notice) throw Error(grant.notice);
    if (!plan || plan.id!==input.plan || plan.expires<Date.now()) throw Error('预演已失效，请重新核对。');
    const rows=selected(plan.rows,input.ids), mode=plan.mode;
    const helper=openNative();
    const root=grant.root, directory=grant.directory;
    let receipt, message='';
    job={done:0,total:rows.length,stopped:false};
    try {
      await assertRoot(grant);
      if (await helper.request({root,directory})!=='ready') throw Error('无法确认目录身份及排他改名能力，请重新选择目录。');
      verify(input,ctx);
      receipt=await beginRecord(store,grant,mode,rows);
      plan=undefined;
      for (const [id,row] of rows.entries()) {
        if (job.stopped || closed) break;
        verify(input,ctx);
        const reason=await checkCandidate(grant,row,counts(await entries(grant,row)));
        if (reason) {
          await receipt.append({id,status:'skipped',reason});
          job.done++;continue;
        }
        await receipt.append({id,status:'intent'});
        if (job.stopped || closed) {
          await receipt.append({id,status:'skipped',reason:'用户已停止'});break;
        }
        await assertRoot(grant);
        verify(input,ctx);
        const reply=await helper.request({root,directory,from:row.from,to:row.to,expected:row.stamp});
        if (reply==='moved') {
          const after=await stat(path.join(root,row.to)).catch(()=>null);
          if (!sameAfterRename(row,after)) {
            await receipt.append({id,status:'uncertain',reason:'操作后无法核对身份，请检查目录。'});
            message='结果无法核实，已停止后续操作。';break;
          }
          await receipt.append({id,status:'done',...identity(after),reason:mode==='undo'?'已恢复原名':'已改名'});
        } else if (Object.hasOwn(clauses,reply)) {
          await receipt.append({id,status:'skipped',reason:clauses[reply]});
          if (['unsupported','directory'].includes(reply)) { message=clauses[reply]+'，已停止。';break; }
        } else {
          await receipt.append({id,status:'uncertain',reason:'未收到系统回执，请检查目录。'});
          message='系统未确认结果，已停止后续操作。';break;
        }
        job.done++;
      }
      if (job.done===job.total) await receipt.append({status:'end'});
      else if (!message) message='操作已停止，未处理项可重新核对。';
    } catch(error) {
      if (!receipt) throw error;
      message='操作中断。已记录的结果保留，未核实的文件请手动核对。';
    } finally {
      helper.close();job=undefined;await receipt?.close();
    }
    verify(input,ctx);
    grant.files=[];
    return {...await record(receipt.id),history:await recent(store,grant),message};
  }
  async function request(action,input={},ctx) {
    if (closed || !ctx?.authorize || (!ctx.dialog && !ctx.remote)) throw Error('仅可通过桌面工作台使用。');
    ctx.authorize();
    if (action==='choose') return choose(ctx,input);
    verify(input,ctx);
    if (action==='refresh') { plan=undefined;return scan(grant); }
    if (action==='release') { grant=undefined;plan=undefined;return true; }
    if (['preview','retry','undo'].includes(action)) return review({...input,action},ctx);
    if (action==='apply') return execute(input,ctx);
    if (action==='record') return record(input.record);
    if (action==='export') {
      let bytes, mode;
      if (input.record) {
        bytes=await readRecord(store,grant,input.record);
        // Even an unreadable legacy receipt remains exportable for manual inspection.
        try { mode=replay(bytes,grant).mode; } catch { mode='unknown'; }
      }
      else {
        if (!plan || plan.id!==input.plan) throw Error('请重新预演。');
        mode=plan.mode;
        bytes=Buffer.from(JSON.stringify({mode:plan.mode,directory:grant.root,preview:true,rows:plan.rows.map(view)},null,2));
      }
      const title=(mode==='undo'?'文件撤回':mode==='rename'?'文件改名':'本机文件')+(input.record?'回执':'预演');
      if (ctx.remote) return { name:title+'-'+today(Date.now())+(input.record?'.jsonl':'.json'), text:bytes.toString('utf8') };
      const save=await ctx.dialog.showSaveDialog({title:'另存'+title+'（仅新文件）',
        defaultPath:title+'-'+today(Date.now())+(input.record?'.jsonl':'.json')});
      if (save.canceled || !save.filePath) return null;
      verify(input,ctx);
      const file=await fs.open(save.filePath,'wx',0o600).catch(()=>{throw Error('请另选未占用且可写入的文件名。');});
      try { await file.writeFile(bytes);await file.sync(); } finally { await file.close(); }
      return save.filePath;
    }
    throw Error('未知操作。');
  }
  return {
    async desktop(action,input,ctx) {
      if (action==='progress' || action==='stop') {
        verify(input,ctx);
        if (action==='stop' && job) job.stopped=true;
        return job?{...job}:null;
      }
      if (busy) throw Error('正在处理本批，请等待完成或停止。');
      busy=request(action,input,ctx);
      try { return await busy; } finally { busy=undefined; }
    },
    async close() { closed=true;if (job) job.stopped=true;await busy?.catch(()=>{});grant=undefined;plan=undefined; },
  };
}
export async function open({directory}) {
  const local = createRename(directory), visitors = new Map();
  return {
    desktop: local.desktop,
    remote(token) {
      if (!visitors.has(token)) visitors.set(token, createRename(directory));
      return visitors.get(token);
    },
    async release(token) {
      const manager = visitors.get(token);
      visitors.delete(token);
      await manager?.close();
    },
    async close() {
      await Promise.all([local, ...visitors.values()].map(manager => manager.close()));
      visitors.clear();
    },
  };
}

export async function guest(manager, {action, section, services, session, token, body, json, ensureCurrentSession}) {
  if (!token || !session.visitor || session.remoteAdmin !== true || services[section]?.edit !== true)
    return json(403, {error:'仅获准改名的完整远程管理员可以操作共享主机文件。'});
  const input = await body();
  ensureCurrentSession();
  const result = await manager.remote(token).desktop(action,input,{owner:token,remote:true,authorize:ensureCurrentSession});
  ensureCurrentSession();
  return json(200, result);
}
export async function desktop(manager,action,input,context) {
  return {data:await manager.desktop(action,input,context)};
}
