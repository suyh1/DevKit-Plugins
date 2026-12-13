// Cross-repository audit only. Never imported into the host or its build.
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, lstatSync } from 'node:fs';
import { descriptors, root } from './descriptors.mjs';

export function auditRules(plugins) {
  const names = new Set(), permissions = new Set();
  for (const p of plugins) {
    for (const key of [p.id, p.logicalId, p.capability, ...Object.values(p.contributes ?? {}).flat().map(v => v?.id ?? v),
      ...(p.targets ?? []).map(t => p.id + '-' + t)]) {
      if (typeof key === 'string' && key) names.add(key);
    }
    for (const perm of p.permissions ?? []) permissions.add(perm.id);
  }
  const pattern = keys => [...keys].sort((a,b)=>b.length-a.length).map(k=>k.replace(/[.*+?^$()|[\]\\]/g,'\\$&')).join('|') || '(?!)';
  const literal = new RegExp('(?:^|[^a-zA-Z0-9_-])(' + pattern(names) + ')(?![a-zA-Z0-9_-])','g');
  const grant = new RegExp('(?:permissions?|grants?|allows?|access|services)\\b.*?[.\\x60"\\x27](' + pattern(permissions) + ')(?![\\w-])','i');
  const selector = new RegExp('[.#](?:' + pattern(names) + ')(?:-|\\b)');
  return (file, line) => {
    const result = new Set();
    if (/(?:\bfrom\s*|\b(?:require|import)\s*\(?\s*|\b(?:readFile|readFileSync)\s*\(\s*|file:)[^\n]*?(?:devkit-plugins[\\/]|[.][.][\\/]plugins[\\/])/i.test(line))
      result.add('source-import');
    if (/\.css$/.test(file) && selector.test(line)) result.add('selector');
    if (grant.test(line)) result.add('permission');
    for (const match of line.matchAll(literal)) {
      const key = match[1];
      const prefix = line.slice(0,match.index + match[0].length-key.length);
      const suffix = line.slice(prefix.length+key.length);
      const quoted = /["'\x60]$/.test(prefix) && suffix.startsWith(prefix.at(-1));
      const map = /^['"\x60]?\s*:/.test(suffix) && /(?:^|[{,])\s*["'\x60]?$/.test(prefix);
      const branch = /(?:===?|!==?|case\s+|\.get\(|\.has\(|\.includes\(|\.is\(|\b(?:id|tool|workspace|plugin|protocol|capability)\s*[:=])\s*['"\x60]?$/.test(prefix)
        || /^["'\x60]?\s*(?:===?|!==?)/.test(suffix);
      if (map || (branch && quoted) || (quoted && key.includes('-')) ||
          /(?:permissions?|services?|providers?|plugins?|protocols?|grants?)\s*[.[]["'\x60]?$/.test(prefix))
        result.add('binding:' + key);
    }
    return [...result].sort();
  };
}

export function scanHost(host, rules) {
  const files = execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{cwd:host,encoding:'utf8'}).split('\0');
  if (!files.includes('server/plugin-catalog.mjs')) throw Error('Cannot identify host repository');
  const findings = [];
  for (const f of new Set(files)) {
    if (!/\.(?:[cm]?[jt]sx?|css|html|py|json|ya?ml|md|sh|ps1)$/.test(f) ||
        /^(?:docs\/releases\/|artifacts\/|node_modules\/)|package-lock\.json$/.test(f)) continue;
    const full = path.join(host,f);
    if (!lstatSync(full,{throwIfNoEntry:false})?.isFile()) continue;
    const lines = readFileSync(full,'utf8').split(/\r?\n/);
    for (const [i,raw] of lines.entries()) {
      const line = raw.trim();
      if (!line) continue;
      const codes = rules(f,line);
      if (codes.length) findings.push({file:f,line:i+1,codes,hash:createHash('sha256').update(JSON.stringify([f,line,codes])).digest('hex')});
    }
  }
  return findings;
}

export function newBindings(findings, baseline) {
  const remaining = new Map();
  for(const hash of baseline) remaining.set(hash,(remaining.get(hash)??0)+1);
  return findings.filter(({hash})=>{
    if(!remaining.get(hash)) return true;
    remaining.set(hash,remaining.get(hash)-1);
    return false;
  });
}

if (import.meta.main) {
  const host = path.resolve(process.env.DEVKIT_HOST_REPO || path.join(root,'../DevKit'));
  const findings = scanHost(host, auditRules(await descriptors()));
  const baseline = JSON.parse(readFileSync(new URL('../tests/host-migration-debt.json',import.meta.url)));
  const added = newBindings(findings,baseline.hashes);
  console.log('Host scan:',findings.length,'candidate lines in',new Set(findings.map(x=>x.file)).size,'files,',added.length,'new relative to',baseline.host);
  for (const {file,line,codes} of added.slice(0,40)) console.error(file+':'+line,codes.join(', '));
  if (added.length || (process.argv.includes('--strict') && findings.length)) process.exitCode=1;
}
