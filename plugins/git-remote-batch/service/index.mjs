import { atomicFile, configGroup } from 'devkit:service';
import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  field,
  fail,
  replace,
  allowed,
  ruleOf,
  prefix,
  remoteName,
  parse,
  targetName,
  selectionProblem,
} from './rules.mjs';
import {
  scan,
  inspect,
  checkRoot,
  checkRenames,
  maxRows,
  writeRemotes,
  gitReady,
  reason,
} from './repositories.mjs';

export const reads = ['get', 'scan', 'preview', 'history', 'undo-preview', 'retry-preview', 'status'];
const deny = () => fail('当前访问未获授权。', 403);
const publicRow = ({ repo, hash, ...row }) => row;
const remoteKey = (relative, remote) => JSON.stringify([relative, remote]);
const summary = ({ owner, rows, ...batch }) => ({
  ...batch,
  total: rows.length,
  done: rows.filter((r) => r.state === 'done').length,
  pending: rows.filter((r) => r.state === 'pending' || r.state === 'uncertain').length,
});
const visible = ({ rows, ...batch }) => ({
  ...summary({ ...batch, rows }),
  rows: rows.map(publicRow),
});

export async function desktop(manager, action, input, { dialog, authorize }) {
  if (action === 'choose') {
    const result = await dialog.showOpenDialog({
      title: '选择 Git 批量扫描目录',
      properties: ['openDirectory'],
    });
    return { data: result.canceled ? '' : result.filePaths[0] || '' };
  }
  return {
    data: await manager.request(action, input, {
      admin: true,
      actor: '桌面端',
      owner: 'desktop',
      authorize,
    }),
  };
}
export async function shared(manager, action, input, { session, token, access }) {
  const actor = session.visitor || '共享访客';
  if (!token && !session.visitor) deny();
  const remoteAdmin = session.remoteAdmin === true && !!token && access.modify === true;
  const owner = session.visitor
    ? 'visitor:' + actor
    : 'session:' + createHash('sha256').update(token).digest('hex');
  // Saved selections follow the host's credential. A preview or active job
  // belongs to the login that started it, even with the same shared password.
  const passwordOwner = remoteAdmin && !session.visitor && typeof session.passwordAdminId === 'string' &&
    /^[a-f0-9]{64}$/.test(session.passwordAdminId);
  return manager.request(action, input, {
    owner: passwordOwner ? 'admin:password:' + session.passwordAdminId : remoteAdmin ? 'admin:' + owner : owner,
    ...(passwordOwner && { sessionOwner: 'admin:' + owner }),
    remoteAdmin,
    actor,
    modify: access.modify,
    undo: access.undo,
    authorize: access.authorize,
  });
}

export async function open({ directory }) {
  const file = path.join(await configGroup(directory, 'sharing'), 'git-remote-batch.json');
  let data = { roots: [], targets: [], rules: [], history: [] };
  try {
    data = JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  // Older batches stored a single remote name on the batch.
  for (const batch of data.history) for (const row of batch.rows) row.remote ??= batch.remote;
  // Keep the previous destination of saved HTTP-to-SSH conversions.
  for (const rule of data.rules)
    if (rule.mode === 'protocol' && rule.to === 'ssh' && rule.from !== 'ssh') rule.sshUser ??= 'git';
  // Keep private selections out of the grant list, including after a downgrade.
  data.privateRoots ??= [];
  const plans = new Map();
  const scanning = new Set();
  let job,
    writing = false;
  function savePlan(plan) {
    const id = randomUUID();
    for (const [key, value] of plans)
      if (value.expires <= Date.now() || value.owner === plan.owner) plans.delete(key);
    if (plans.size >= 64) fail('预览过多，请稍后重试。');
    const expires = Date.now() + 600000;
    plans.set(id, { ...plan, expires });
    return {
      id,
      expires,
      rows: plan.rows.map(publicRow),
      remote: plan.remote,
      root: plan.root,
      undo: plan.undo,
      retry: plan.retry,
    };
  }
  function getPlan(id, owner) {
    const plan = plans.get(id);
    if (!plan || plan.owner !== owner || plan.expires <= Date.now()) fail('预览已失效，请重新生成。', 409);
    return plan;
  }
  function check(row, admin) {
    if (!row.reason) {
      try {
        if (!row.next) row.reason = '旧地址不匹配';
        else if (row.old === row.next && !row.nextRemote) row.reason = '无需修改';
        else allowed(row.next, data.targets, admin);
      } catch (e) {
        row.reason = reason(e);
      }
    }
    return row;
  }
  async function persist(next, authorize) {
    await atomicFile(file, JSON.stringify(next), 0o600, {
      beforeReplace: authorize,
    });
    data = next;
  }
  // A crash can leave the last repository between the journal write and the
  // post-rename verification. Recheck it on demand, without resuming writes.
  async function recover(batch, authorize, findRoot) {
    if (job?.id === batch.id || !batch.rows.some((row) => row.state === 'pending')) return batch;
    const root = findRoot(batch.root);
    if (!root) return batch;
    const rows = [];
    for (const item of batch.rows) {
      if (item.state !== 'pending') {
        rows.push(item);
        continue;
      }
      authorize();
      let state = 'uncertain';
      try {
        await gitReady();
        const now = await inspect(root, item.relative, item.remote, item.nextRemote);
        if (!now.reason && now.repo === item.repo) {
          if (now.remote === (item.nextRemote ?? item.remote) && now.old === item.next) state = 'done';
          else if (now.remote === item.remote && now.old === item.old && now.hash === item.hash)
            state = 'waiting';
        }
      } catch {
        // Unavailable repositories must remain in manual review.
      }
      rows.push({ ...item, state });
    }
    authorize();
    if (!findRoot(root.id)) deny();
    return { ...batch, rows };
  }
  async function request(action, input = {}, ctx) {
    const { admin, owner, sessionOwner = owner, actor, authorize } = ctx;
    const personal = !admin && ctx.remoteAdmin === true && ctx.modify === true;
    const direct = admin || personal;
    authorize();
    if (!admin) {
      if (action === 'targets' || (!personal && ['add-root', 'remove-root'].includes(action))) deny();
      if (['apply', 'save-rule', 'delete-rule'].includes(action) && !ctx.modify) deny();
      if (action === 'undo' && !ctx.undo) deny();
    }
    const roots = () => personal
      ? data.roots.concat(data.privateRoots.filter((r) => r.owner === owner))
      : data.roots;
    const findRoot = (id) => roots().find((r) => r.id === id);
    const rootFor = (id) => findRoot(id) ?? fail('授权目录已失效，请重新选择。', 409);
    // The durable journal is written before Git runs. Do not expose that
    // pending record to another login through the shared history.
    const own = (batch) => admin || (batch.owner === owner &&
      (job?.id !== batch.id || job.owner === sessionOwner));
    const history = (id) =>
      data.history.find((b) => b.id === id && own(b) && (admin || findRoot(b.root))) ??
      deny();
    if (action === 'get') {
      return {
        roots: roots().map((r) => ({
          id: r.id,
          name: direct ? r.path : path.basename(r.path),
          ...(r.owner && { personal: true }),
        })),
        targets: data.targets,
        rules: data.rules
          .filter((r) => r.owner === owner && findRoot(r.root))
          .map(({ owner, ...rule }) => rule),
        history: data.history
          .filter((b) => own(b) && (admin || findRoot(b.root)))
          .map(summary),
      };
    }
    if (action === 'history') return visible(await recover(history(input.id), authorize, findRoot));
    if (action === 'stop' || action === 'status') {
      if (!job || job.owner !== sessionOwner) return null;
      if (action === 'stop') {
        if (!admin && !(job.undo ? ctx.undo : ctx.modify)) deny();
        job.stop = true;
      }
      return { total: job.total, finished: job.finished, stop: job.stop };
    }
    if (action === 'scan' || action === 'preview') {
      const root = rootFor(input.root);
      const rule =
        action === 'preview'
          ? ruleOf(input)
          : {
              remote: remoteName(input.remote),
              recursive: input.recursive === true,
            };
      if (scanning.has(owner) || scanning.size >= 4) fail('正在扫描，请稍后重试。', 409);
      scanning.add(owner);
      let scanned;
      try {
        scanned = await scan(root, rule, authorize);
      } finally {
        scanning.delete(owner);
      }
      const { rows, ignored, skipped, remotes } = scanned;
      authorize();
      rootFor(root.id);
      if (action === 'scan') return { rows: rows.map(publicRow), ignored, skipped, remotes };
      const overrides = new Map();
      if (input.overrides !== undefined) {
        if (!Array.isArray(input.overrides) || input.overrides.length > maxRows) fail('逐项设置无效。');
        for (const entry of input.overrides) {
          const remote = remoteName(entry.remote ?? rule.remote);
          if (!remote || (rule.remote && remote !== rule.remote)) fail('请指定要单独设置的远端。');
          field(entry.relative, 4096);
          if (rule.mode === 'rename' && entry.next) fail('仅改名时不能指定目标地址。');
          const next = entry.next === undefined ? undefined : parse(field(entry.next)).full;
          const nextRemote = targetName(entry.nextRemote);
          if (!next && !nextRemote) fail('请指定目标地址或新远端名称。');
          overrides.set(remoteKey(entry.relative, remote), { next, nextRemote });
        }
      }
      for (const row of rows) {
        if (!row.reason) {
          try {
            const override = overrides.get(remoteKey(row.relative, row.remote));
            row.next = override?.next ?? replace(row.old, rule);
            const name = override?.nextRemote || rule.nextRemote;
            if (row.next && name && name !== row.remote) row.nextRemote = name;
          } catch (e) {
            row.reason = reason(e);
          }
          check(row, direct);
        }
      }
      await checkRenames(root, rows, authorize);
      return {
        ...savePlan({
          owner: sessionOwner,
          root: root.id,
          remote: rule.remote,
          rows,
          undo: false,
        }),
        ignored,
        skipped,
        remotes,
      };
    }
    if (action === 'undo-preview' || action === 'retry-preview') {
      const retry = action === 'retry-preview';
      const batch = await recover(history(input.id), authorize, findRoot),
        root = rootFor(batch.root);
      if (batch.undo || job?.id === batch.id) fail('无法撤销此批次。');
      await gitReady();
      const rows = [];
      for (const item of batch.rows) {
        if (!(retry ? ['waiting', 'failed'] : ['done', 'pending', 'uncertain']).includes(item.state))
          continue;
        authorize();
        const row = {
          relative: item.relative,
          repo: item.repo,
          remote: retry ? item.remote : (item.nextRemote ?? item.remote),
          nextRemote: item.nextRemote ? (retry ? item.nextRemote : item.remote) : undefined,
          old: retry ? item.old : item.next,
          next: retry ? item.next : item.old,
        };
        try {
          const now = await inspect(root, row.relative, row.remote);
          row.hash = now.hash;
          // A crash may have interrupted the operation after Git renamed
          // the remote but before the URL change was committed.
          if (!retry && item.state === 'uncertain' && row.nextRemote && now.old === item.old)
            row.old = now.old;
          if (now.repo !== item.repo || now.reason || now.old !== row.old) row.reason = '地址已变更或已恢复';
        } catch (e) {
          row.reason = reason(e);
        }
        rows.push(check(row, direct));
      }
      await checkRenames(root, rows, authorize);
      return savePlan({
        owner: sessionOwner,
        root: root.id,
        remote: batch.remote,
        rows,
        undo: !retry,
        retry,
      });
    }
    if (writing) fail('主机正在处理另一项修改，请稍后重试。', 409);
    writing = true;
    try {
      const bucket = personal ? 'privateRoots' : 'roots';
      if (action === 'add-root') {
        const selected = await checkRoot(field(input.path, 4096));
        const existing = data[bucket].find((r) => (!personal || r.owner === owner) && r.path === selected.path);
        if (existing && selected.identity !== existing.identity)
          fail('目录已被替换，请移除旧授权后重新选择。');
        if (existing) return existing.id;
        const root = { ...selected, id: randomUUID(), ...(personal && { owner }) };
        await persist({ ...data, [bucket]: [...data[bucket], root] }, authorize);
        return root.id;
      }
      if (action === 'remove-root') {
        const root = rootFor(input.id);
        if (personal && root.owner !== owner) deny();
        await persist(
          {
            ...data,
            [bucket]: data[bucket].filter((r) => r.id !== input.id),
            rules: data.rules.filter((r) => r.root !== input.id),
          },
          authorize,
        );
        return;
      }
      if (action === 'targets') {
        if (!Array.isArray(input.targets) || input.targets.length > 100) fail('最多允许 100 个目标前缀。');
        await persist({ ...data, targets: [...new Set(input.targets.map(prefix))] }, authorize);
        return;
      }
      if (action === 'save-rule' || action === 'delete-rule') {
        const name = field(input.name, 64);
        const rules = data.rules.filter((r) => r.owner !== owner || r.name !== name);
        if (action === 'save-rule') {
          if (rules.filter((r) => r.owner === owner).length >= 50) fail('最多保存 50 条规则。');
          const rule = ruleOf(input);
          if (rule.mode === 'rename' && !rule.nextRemote) fail('保存改名规则前请填写新远端名称。');
          rules.push({
            ...rule,
            owner,
            name,
            root: rootFor(input.root).id,
          });
        }
        await persist({ ...data, rules }, authorize);
        return;
      }
      if (action !== 'apply' && action !== 'undo') fail('操作无效。');
      const plan = getPlan(input.id, sessionOwner),
        root = rootFor(plan.root);
      if (plan.undo !== (action === 'undo')) deny();
      if (!Array.isArray(input.selected) || !input.selected.length || input.selected.length > maxRows)
        fail('请勾选远端。');
      const selected = new Set(input.selected);
      const rows = plan.rows
        // Indices refer to the immutable preview. Path-only requests are
        // unambiguous only for legacy single-name plans.
        .filter((r, index) => !r.reason && (selected.has(index) || (plan.remote && selected.has(r.relative))))
        .map((r) => ({ ...r, state: 'waiting' }));
      if (rows.length !== selected.size) fail('项目不在预览范围内。');
      const conflict = selectionProblem(rows);
      if (conflict) fail(conflict);
      for (const row of rows) allowed(row.next, data.targets, direct);
      plans.delete(input.id);
      const batch = {
        id: randomUUID(),
        root: root.id,
        actor,
        owner,
        time: Date.now(),
        remote: plan.remote,
        undo: plan.undo,
        rows,
      };
      job = {
        id: batch.id,
        owner: sessionOwner,
        undo: plan.undo,
        total: rows.length,
        finished: 0,
        stop: false,
      };
      const prior = data.history.slice(0, 29);
      const record = () => persist({
        ...data, history: [{ ...batch, rows: rows.map(row => ({ ...row })) }, ...prior],
      });
      // Keep one journal entry per remote, but execute and stop at repository boundaries.
      for (const group of Map.groupBy(rows, (row) => row.relative).values()) {
        if (job.stop) break;
        try {
          authorize();
        } catch (error) {
          if (job.finished) await record();
          throw error;
        }
        // The same atomic write confirms the previous repository and records the next intent.
        // A crash before it is handled by recover() using the previous pending entries.
        for (const row of group) row.state = 'pending';
        await record();
        try {
          await writeRemotes(root, group, authorize);
          for (const row of group) row.state = 'done';
        } catch (e) {
          for (const row of group) {
            row.state = e.replaced ? 'uncertain' : 'failed';
            row.reason = reason(e);
          }
          if (e.status === 403) job.stop = true;
        }
        job.finished += group.length;
      }
      await record();
      return visible(batch);
    } finally {
      job = undefined;
      writing = false;
    }
  }
  return {
    async request(action, input, ctx) {
      try {
        return await request(action, input ?? {}, ctx);
      } catch (error) {
        if (error.display || error.status === 403 || error.status === 401) throw error;
        fail('无法处理请求，请检查目录、配置文件及主机权限。', 400);
      }
    },
  };
}
