import { isDeepStrictEqual } from 'node:util';
import { developmentTag, packageUrl, targets } from './descriptors.mjs';

const keyOf = item => item.publisher + '/' + item.logicalId;
const identifier = id => typeof id === 'string' && id.length <= 64 &&
  /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id) && !Object.hasOwn(Object.prototype,id) && id !== 'core';
const version = value => typeof value === 'string' && /^[1-9]\d*\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value);
const text = value => typeof value === 'string' && value.trim();
const fields = (value,names) => value && typeof value==='object' && !Array.isArray(value) &&
  Object.keys(value).length === names.length && names.every(name=>Object.hasOwn(value,name));
const byId = (a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

export function groupVersions(plugins) {
  const seen = new Set(), groups = new Map();
  for (const item of plugins) {
    if (!identifier(item?.id) || !identifier(item.logicalId) || !identifier(item.publisher) || !version(item.version))
      throw Error('Invalid package identity or version: ' + item?.id);
    if (seen.has(item.id)) throw Error('Duplicate plugin: ' + item.id);
    seen.add(item.id);
    const key = keyOf(item);
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    if (group.length && group[0].version !== item.version) throw Error('Mixed platform versions: ' + key);
    group.push(item);
  }
  return groups;
}

// Decimal components can have more digits than a safe JS integer.
export function compareVersions(left,right) {
  if (!version(left) || !version(right)) throw Error('Invalid package version');
  const a=left.split('.'), b=right.split('.');
  for (let i=0;i<a.length;i++) if (a[i]!==b[i])
    return a[i].length-b[i].length || (a[i]<b[i] ? -1 : 1);
  return 0;
}

export function validateRequests(requests, recorded=false) {
  const names=['action','publisher','logicalId','reason','dependencies'];
  if (recorded) names.push('packages');
  if (!Array.isArray(requests)) throw Error('Expected a list of catalog actions');
  const actions=new Map();
  for (const request of requests) {
    if (!fields(request,names) || !['withdraw','relist'].includes(request.action) ||
        !identifier(request.publisher) || !identifier(request.logicalId) ||
        !text(request.reason) || !text(request.dependencies))
      throw Error('Specify action, publisher, logicalId, reason and dependencies for each catalog change');
    const key=keyOf(request);
    if (actions.has(key)) throw Error('Duplicate catalog action: '+key);
    actions.set(key,request);
  }
  return actions;
}

function snapshot(items) {
  return items.map(({id,version,sha256,url,platforms})=>({
    id,version,sha256,url,platforms:[...platforms].sort()
  })).sort(byId);
}

// Packages remain bound to their original logical owner and target set even
// during periods when the public catalog contains no trace of that owner.
function remember(owners,key,items,recorded=false) {
  const claimed=new Set();
  let release;
  for (const item of items) {
    const {id,platforms}=item;
    if (recorded) {
      const tag=typeof item.url==='string' && item.url.split('/').at(-2);
      if (!fields(item,['id','version','sha256','url','platforms']) || !identifier(id) ||
          !version(item.version) || item.version!==items[0].version ||
          typeof item.sha256!=='string' || !/^[a-f0-9]{64}$/.test(item.sha256) ||
          !tag || tag===developmentTag || (release && release!==tag) ||
          item.url!==packageUrl(tag,id+'-'+item.version+'.devkit-plugin'))
        throw Error('Invalid catalog package record: '+key);
      release=tag;
    }
    if (recorded || platforms!==undefined) {
      if (!Array.isArray(platforms) || !platforms.length) throw Error('Missing platforms: '+id);
      for (const platform of platforms) {
        if (typeof platform!=='string' || (platform!=='all' && !Object.hasOwn(targets,platform)) ||
            claimed.has(platform) || claimed.has('all') || (platform==='all' && claimed.size))
          throw Error('Invalid or duplicate platform: '+key);
        claimed.add(platform);
      }
    }
    const binding={key,platforms:platforms?.slice().sort()};
    if (owners.has(id) && !isDeepStrictEqual(owners.get(id),binding))
      throw Error('Package identity or platforms changed: '+id);
    owners.set(id,binding);
  }
}

// Active groups may add targets when all variants advance together. A relist
// first restores the exact retired group at a strictly higher version.
function successor(key,previous,next,relist=false) {
  const current=new Map(next.map(item=>[item.id,item]));
  const delta=compareVersions(next[0].version,previous[0].version);
  if (delta<0 || (relist && delta===0)) throw Error('Older version or no version bump on relist: '+key);
  if (previous.length!==next.length && (relist || !delta))
    throw Error('Expected all platform variants at a new version: '+key);
  for (const old of previous) {
    const item=current.get(old.id);
    if (!item) throw Error('Missing platform variant: '+old.id);
    if (!delta && (old.sha256!==item.sha256 || old.url!==item.url))
      throw Error('Published package changed: '+old.id);
  }
}

function replay(states,owners,key,action) {
  const previous=states.get(key);
  const relist=action.action==='relist';
  if (relist !== (previous?.action==='withdraw')) throw Error('Unexpected '+action.action+': '+key);
  if (!Array.isArray(action.packages) || !action.packages.length ||
      new Set(action.packages.map(p=>p?.id)).size!==action.packages.length)
    throw Error('Missing or duplicate packages: '+key);
  remember(owners,key,action.packages,true);
  if (previous) successor(key,previous.packages,action.packages,relist);
  states.set(key,action);
}

export function checkHistory(history,sequence,previous,plugins) {
  if (!Array.isArray(history) || !Number.isSafeInteger(sequence) || sequence<1)
    throw Error('Invalid catalog history or sequence');
  const states=new Map(), owners=new Map();
  let current=new Map(), last=1;
  for (const row of history) {
    if (!fields(row,['sequence','actions']) || !Number.isSafeInteger(row.sequence) ||
        row.sequence<=last || row.sequence>sequence || !row.actions?.length)
      throw Error('Invalid or unordered catalog history');
    last=row.sequence;
    const actions=validateRequests(row.actions,true);
    if (last===sequence) current=actions;
    else for (const [key,action] of actions) replay(states,owners,key,action);
  }

  const before=groupVersions(previous), after=groupVersions(plugins);
  for (const groups of [before,after]) for (const [key,items] of groups) remember(owners,key,items);
  // A history row is sparse. Ordinary upgrades may have happened between
  // rows, but the authenticated predecessor must still respect every floor.
  for (const [key,record] of states) {
    const active=before.get(key);
    if (Boolean(active)!==(record.action==='relist')) throw Error('History disagrees with predecessor: '+key);
    if (active) successor(key,record.packages,active);
  }
  function consume(kind,key,items) {
    const action=current.get(key);
    if (action?.action!==kind)
      throw Error((kind==='withdraw' ? 'Unreviewed plugin removal: ' : 'Unreviewed plugin relist: ')+key);
    replay(states,owners,key,action);
    if (!isDeepStrictEqual(action.packages,snapshot(items))) throw Error('Incomplete or altered '+kind+' records: '+key);
    current.delete(key);
  }
  for (const [key,items] of before) {
    if (after.has(key)) successor(key,items,after.get(key));
    else consume('withdraw',key,items);
  }
  for (const [key,items] of after)
    if (!before.has(key) && states.has(key)) consume('relist',key,items);
  if (current.size) throw Error('Catalog action does not match the release: '+current.keys().next().value);
  orderCatalogPlugins(plugins);
}

export function prepareHistory(history,sequence,previous,plugins,requests=[]) {
  if (!Array.isArray(history) || history.at(-1)?.sequence>=sequence)
    throw Error('Expected the published history before this sequence');
  const indexed=validateRequests(requests);
  const before=groupVersions(previous), after=groupVersions(plugins);
  const actions=[...indexed.keys()].sort().map(key=>{
    const request=indexed.get(key);
    const items=(request.action==='withdraw' ? before : after).get(key);
    if (!items) throw Error('Unknown '+request.action+' target: '+key);
    return {...request,packages:snapshot(items)};
  });
  const next=actions.length ? [...history,{sequence,actions}] : history;
  checkHistory(next,sequence,previous,plugins);
  return next;
}

// Resolve each required capability on every platform where its consumer runs.
// A selected development build may rely on providers outside that selection.
export function orderCatalogPlugins(plugins, { partial = false } = {}) {
  const platforms = Object.keys(targets);
  const providers = new Map();
  for (const plugin of plugins) for (const offer of plugin.provides ?? []) {
    if (!providers.has(offer.id)) providers.set(offer.id, []);
    providers.get(offer.id).push({ plugin, version: offer.version });
  }

  // Keep unrelated packages in catalog order. An explicit stack also handles
  // a dependency chain as long as the entire catalog.
  const ordered = new Set(), visiting = new Set(), pending = [...plugins].reverse();
  while (pending.length) {
    const item = pending.at(-1);
    if (ordered.has(item)) { pending.pop(); continue; }
    if (visiting.delete(item)) {
      ordered.add(pending.pop());
      continue;
    }
    visiting.add(item);
    const dependencies = new Set();
    for (const rule of item.requires ?? []) {
      if (rule.optional) continue;
      const candidates = providers.get(rule.id) ?? [];
      for (const platform of item.platforms.includes('all') ? platforms : item.platforms) {
        const matches = candidates.filter(({ plugin, version }) => version >= rule.min && version <= rule.max &&
          (plugin.platforms.includes('all') || plugin.platforms.includes(platform)));
        if (!matches.length && partial) continue;
        if (matches.length !== 1) {
          const reason = matches.length ? 'ambiguous' : 'missing';
          throw Error(`${item.id}: ${reason} dependency ${rule.id} v${rule.min}–${rule.max} on ${platform}`);
        }
        const { plugin } = matches[0];
        if (visiting.has(plugin)) throw Error(`Circular plugin dependency: ${item.id} requires ${rule.id} from ${plugin.id} on ${platform}`);
        if (!ordered.has(plugin)) dependencies.add(plugin);
      }
    }
    pending.push(...[...dependencies].reverse());
  }
  return [...ordered];
}
