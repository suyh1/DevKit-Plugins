// For manual review only. The existing audit determines the gate's exit code.
// Usage: DEVKIT_HOST_REPO=... node scripts/review-host-boundary.mjs > report.json
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, lstatSync } from 'node:fs';
import path from 'node:path';
import { descriptors, root } from './descriptors.mjs';
import { auditRules, scanHost, newBindings, publicAdapterDeclarations } from './check-host-coupling.mjs';

const host = path.resolve(process.env.DEVKIT_HOST_REPO || path.join(root,'../DevKit'));
const git = (...args) => execFileSync('git',args,{cwd:host,encoding:'utf8',windowsHide:true,maxBuffer:32*1024*1024});
const hash = data => createHash('sha256').update(data).digest('hex');
const plugins = await descriptors();
const rules = auditRules(plugins);
const previous = readFileSync(path.join(root,'docs/evidence/boundary-review.md'),'utf8');
const oldSources = new Map();
const old = [];
for (const [, commit, file, line] of previous.matchAll(/github\.com\/suyh1\/DevKit\/blob\/([a-f0-9]{40})\/([^#]+)#L(\d+)/g)) {
  if (!oldSources.has(file)) oldSources.set(file,git('show',commit+':'+file).split(/\r?\n/));
  const source = oldSources.get(file)[Number(line)-1].trim();
  const codes = rules(file,source);
  old.push({file,line:Number(line),codes,hash:hash(JSON.stringify([file,source,codes])),source});
}
if (old.length !== 183 || oldSources.size !== 45) throw Error('Unexpected historical evidence');
const baseline = JSON.parse(readFileSync(path.join(root,'tests/host-migration-debt.json')));
const declarations = publicAdapterDeclarations(host,plugins);
const current = scanHost(host,rules).sort((a,b) => a.file<b.file ? -1 : a.file>b.file ? 1 : a.line-b.line);
const added = new Set(newBindings(current,baseline.hashes));
const remaining = [...old];
for (const item of current) {
  item.source = readFileSync(path.join(host,item.file),'utf8').split(/\r?\n/)[item.line-1].trim();
  const match = remaining.findIndex(row=>row.hash===item.hash);
  item.previousLine = match<0 ? null : remaining.splice(match,1)[0].line;
  item.incremental = added.has(item) ? declarations(item) ? 'public declaration' : 'new' : 'existing';
}

// Supplement the exact, case-sensitive detector with literal and compound
// names, including title case, camel case, environment keys, and translations.
// These are review prompts only, never an allow-list.
const terms = new Set(), labels = new Set(), grants = new Set(), audit = new Set();
for (const p of plugins) {
  for (const value of [p.id,p.logicalId,p.capability,...Object.values(p.contributes ?? {}).flat().map(v=>v.id??v),
    ...(p.targets??[]).map(t=>p.id+'-'+t)]) if (value) terms.add(value);
  for (const e of [p,...p.desktop??[]]) {
    for (const word of [e.name,e.nameEn]) if (word) labels.add(word);
    for (const op of Object.keys(e.auditLabels??{})) audit.add(op);
  }
  for (const permission of p.permissions??[]) grants.add(permission.id);
}
const escape = text => text.replace(/[.*+?^$()|[\]\\]/g,'\\$&');
const alternatives = words => [...words].map(escape).sort((a,b)=>b.length-a.length).join('|') || '(?!)';
const compounds = new Set([...terms].filter(t=>t.includes('-')).flatMap(t=>[t.replaceAll('-',''),t.replaceAll('-','_')]));
const tests = {
  term: new RegExp('(?<![A-Za-z0-9])(?:'+alternatives(terms)+')(?![A-Za-z0-9])','gi'),
  compound: new RegExp(alternatives(compounds),'gi'),
  title: new RegExp(alternatives(labels),'g'),
  permission: new RegExp('(?:access|services|grant|allow|permission|can)[^\\n]{0,100}?(?:\\b|can)('+alternatives(grants)+')\\b','gi'),
  audit: new RegExp('["\\x27]('+alternatives(audit)+')["\\x27]','gi'),
  checkout: /DevKit[-_]Plugins|[.][.][\\/]plugins[\\/]/gi,
  operation: /\b(?:canSync|remoteDesktop|todoDraft|serialPort|novnc|guacamole|3389|5900|workspaceResources|zipBindings|collectBaseline|readSshBaseline|officialPlugins\.file|DEVKIT_TEST_[A-Z_]+_ONLY)\b|\.kb-|\.todo-|\.git-workspace\b/gi,
};
function group(file) {
  if (/^(\.planning\/|(?:progress|findings|task_plan)\.md$|docs\/(design|releases)\/|docs\/(home-feature-inventory|user-perspective-audit-progress|tool-interaction-audit-2026-10-24)\.md)/.test(file)) return 'history';
  if (/^\.github\//.test(file)) return 'workflow';
  if (file.endsWith('.md')) return 'docs';
  if (/\.(check|test)\.|smoke|^tests?\//.test(file)) return 'test';
  if (/\.css$/.test(file)) return 'style';
  if (/^(scripts|build)\//.test(file)) return 'build';
  if (/^(electron|src|server|shared)\//.test(file)) return 'code';
  return 'other';
}
const files = git('ls-files','--cached','--others','--exclude-standard','-z').split('\0').filter(Boolean);
const reviewed = [], binary = [], supplemental = [];
for (const file of [...new Set(files)].sort()) {
  const absolute = path.join(host,file);
  if (!lstatSync(absolute,{throwIfNoEntry:false})?.isFile()) continue;
  const data = readFileSync(absolute);
  if (data.includes(0)) { binary.push(file); continue; }
  const text = data.toString('utf8').replaceAll('\r\n','\n');
  const area = group(file);
  reviewed.push({file,area,hash:hash(text)});
  const lines = text.split('\n');
  for (const [i,source] of lines.entries()) {
    const hits = {};
    for (const [tag,rule] of Object.entries(tests)) {
      const values = [...new Set(Array.from(source.matchAll(rule), m=>m[1]??m[0]))];
      if (values.length) hits[tag] = values;
    }
    if (Object.keys(hits).length) supplemental.push({file,line:i+1,area,hits});
  }
}
console.log(JSON.stringify({
  hostHead:git('rev-parse','HEAD').trim(),baseline:baseline.host,
  reviewed, binary, identifiers:[...terms].sort(), titles:[...labels].sort(), permissions:[...grants].sort(),
  previous:old.length,current,removed:remaining,supplemental,
},null,2));
