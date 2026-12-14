// Node 24. Arguments: D43 host, D43 plugins, candidate host, candidate plugins, external output directory.
// Both host roots need a Git index. The candidate repos must contain the D43 commits.
// Use a fresh output directory outside all four trees. The only persistent output is verification.json.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, lstatSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, posix, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const refs = { host: 'e676e578b8a65b25419e8f7a24c1a8d5684f7d56', plugins: '332871185650daf6b5f93b32d70040ad4da7aa44' };
const scanner = 'scripts/check-host-coupling.mjs', debt = 'tests/host-migration-debt.json';
const contract = 'shared/plugin-contract-v2.mjs', sdk = 'sdk/plugin-contract-v2.mjs';
const review = 'docs/evidence/boundary-d43.json';
const digest = data => createHash('sha256').update(data).digest('hex');
const fingerprint = data => digest(JSON.stringify(data));
const read = (root,file) => readFileSync(join(root,file), 'utf8').replaceAll('\r\n','\n');
const json = (root,file) => JSON.parse(read(root,file));
const load = (root,file) => import(pathToFileURL(join(root,file)).href);
const options = { encoding:'utf8', windowsHide:true, maxBuffer:32*1024*1024 };
const git = (cwd,...args) => execFileSync('git', ['--no-optional-locks',...args], {...options,cwd});
const sorted = items => [...new Set(items)].sort();
const tracked = root => git(root,'ls-files','--cached','--others','--exclude-standard','-z').split('\0').filter(Boolean).sort();
const check = (ok, step) => { if (!ok) throw Error('Verification failed at ' + step); };
const same = (a,b,step) => check(isDeepStrictEqual(a,b),step);
const isInside = (root,file) => {
  const part=relative(root,file);
  return !isAbsolute(part) && part!=='..' && !part.startsWith('..'+sep);
};

// Compare every file with the original Git object or staged blob without writing the index.
// Windows checkout bytes may differ from the Git object only by CRLF conversion.
function inventory(root,repo,ref) {
  const rows=git(repo,...(ref ? ['ls-tree','-rz',ref] : ['ls-files','--stage','-z'])).split('\0').filter(Boolean);
  const files=new Map();
  for (const row of rows) {
    const [info,file]=row.split('\t');
    const [mode,token,last]=info.split(' ');
    check(/^100(644|755)$/.test(mode) && (ref ? token==='blob' : last==='0'),'regular files and a clean index');
    const filename=join(root,file);
    check(lstatSync(filename).isFile(),'snapshot file type');
    let bytes=readFileSync(filename);
    const hash=() => createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    const expected=ref ? last : token;
    if(hash()!==expected){
      check(!bytes.includes(0),'binary integrity');
      bytes=Buffer.from(bytes.toString().replaceAll('\r\n','\n'));
      same(hash(),expected,'text integrity');
    }
    files.set(file,{mode,sha256:digest(bytes)});
  }
  return files;
}
function summarize(files) {
  return { files:files.size, sha256OfPathModeAndFileDigests:fingerprint([...files].sort(([a],[b])=>a<b?-1:a>b?1:0)) };
}
function vocabulary(specs) {
  const ids=[],names=[],permissions=[];
  for (const p of specs) {
    ids.push(p.id,p.logicalId,p.capability,...Object.values(p.contributes??{}).flat().map(v=>v.id??v),
      ...(p.targets??[]).map(t=>p.id+'-'+t));
    names.push(...[p,...(p.desktop??[])].flatMap(e=>[e.name,e.nameEn]));
    permissions.push(...(p.permissions??[]).map(q=>q.id));
  }
  return { identifiers:sorted(ids.filter(Boolean)), titles:sorted(names.filter(Boolean)), permissions:sorted(permissions) };
}
function replay(rules,vocab,rows) {
  const probes=[];
  function expect(file,line,expected) {
    const codes=rules(file,line);
    same(codes,expected,'trigger codes');
    probes.push([file,line,codes]);
  }
  for (const row of rows) expect(row.file,row.source,row.codes);
  for (const id of vocab.identifiers) {
    expect('server/probe.mjs',"if (plugin === '"+id+"') run();",['binding:'+id]);
    expect('src/probe.css','.'+id+' { color: inherit; }',['selector']);
  }
  for (const id of vocab.permissions) expect('server/probe.mjs','if (access.'+id+') run();',['permission']);
  expect('src/probe.ts',"import api from '../DevKit-Plugins/plugins/test/index.mjs';",['source-import']);
  return { checked:probes.length, digest:fingerprint(probes) };
}
function scan(host,engine,specs,baseline,expected) {
  const hits=engine.scanHost(host,engine.auditRules(specs)).sort((a,b)=>a.file<b.file?-1:a.file>b.file?1:a.line-b.line);
  same(hits,expected,'exact path, line, codes and fingerprint');
  const fresh=engine.newBindings(hits,baseline.hashes);
  const sdkDeclaration=engine.publicAdapterDeclarations(host,specs);
  const declared=fresh.filter(sdkDeclaration);
  same(fresh.length-declared.length,0,'incremental additions');
  same(declared.length,hits.length ? 4 : 0,'declaration count');
  return { lines:hits.length, files:new Set(hits.map(h=>h.file)).size, fingerprint:fingerprint(hits),
    recognizedPublicDeclarations:declared.length, newBindings:fresh.length-declared.length };
}

// Retain original text, line order and every ID. Restore only link markup and compare with Git.
function verifyHistory(host,oldHost,oldFiles,current,rows) {
  const prefix='https://github.com/suyh1/DevKit/blob/';
  const targets=new Map();
  const records=[],removed=[],kept=[];
  for(const file of oldFiles.keys()){
    if(!/^(?:docs\/design\/|\.planning\/2026-12-07-audit-and-expansion\/).*\.md$/.test(file))continue;
    const old=read(oldHost,file), count=rows.filter(h=>h.file===file).length;
    if(!current.has(file)){removed.push({file,hits:count,original:digest(old)}); continue;}
    let anchors=0;
    const text=read(host,file);
    const restored=text.replace(/\[([a-z0-9-]+)\]\((https:\/\/github.com\/suyh1\/DevKit\/blob\/[a-f0-9]{40}\/[^)]+)\?plain=1#L(\d+)\)/g,(_,id,url,n)=>{
      const ref=url.slice(prefix.length,prefix.length+40), path=url.slice(prefix.length+41);
      if(!targets.has(url))targets.set(url,git(host,'show',ref+':'+path).split(/\r?\n/));
      check(targets.get(url)[Number(n)-1]?.includes('`'+id+'`'),'archived ID and line');
      anchors++;
      return '`'+id+'`';
    }).replace(/\]\(([^)]+)\)/g,(s,url)=>{
      if(!url.startsWith(prefix))return s;
      const ref=url.slice(prefix.length,prefix.length+40), [path,fragment]=url.slice(prefix.length+41).split('#');
      if(!targets.has(ref))targets.set(ref,new Set(git(host,'ls-tree','-rz','--name-only',ref).split('\0')));
      check(targets.get(ref).has(path),'pinned document or source target');
      return ']('+posix.relative(posix.dirname(file),path)+(fragment?'#'+fragment:'')+')';
    });
    same(restored,old,'restored historical text');
    if(anchors) records.push({ file, hits:count, anchors, lines:old.trimEnd().split('\n').length,
      original:digest(old), restored:digest(restored), current:digest(text) });
    kept.push(file);
  }
  same(removed.length,5,'retired document count');
  same(removed.reduce((n,r)=>n+r.hits,0),73,'retired historical hits');
  same(records.map(r=>r.anchors),[6,108],'historical ID links');
  same(records.reduce((n,r)=>n+r.hits,0),26,'retained historical hits');
  return { removed, records, unchangedBodies:kept.length };
}

function controls(out,host,scanners,rows,baseline) {
  const work=mkdtempSync(join(out,'audit-tests-'));
  const restored=rows.find(r=>r.file==='server/managed-workspace.mjs' && r.line===21);
  check(restored && baseline.hashes.includes(restored.hash),'known debt fingerprint');
  const results=[];
  function run(caseName,expected) {
    for (const [label,plugins] of Object.entries(scanners)) {
      const result={case:caseName,scanner:label};
      for (const strict of [false,true]) {
        const proc=spawnSync(process.execPath,[join(plugins,scanner),...(strict?['--strict']:[])],{
          ...options, cwd:work, env:{...process.env,DEVKIT_HOST_REPO:work}
        });
        const found=proc.stdout?.match(/Host scan: (\d+) candidate lines in (\d+) files, (\d+) new relative to ([a-f0-9]{40})/);
        check(found && found[4]===baseline.host && !proc.signal,'complete CLI summary');
        same(found.slice(1,4).map(Number),expected,'negative case counts');
        same(proc.status,Number(strict ? expected[0]>0 : expected[2]>0),'negative case exit status');
        if(caseName==='untrackedBinding')check(proc.stderr.includes('binding:tool-worker-v1'),'trigger code emitted by CLI');
        result.lines=Number(found[1]); result.newBindings=Number(found[3]);
        result[strict?'strictExit':'incrementalExit']=proc.status;
      }
      results.push(result);
    }
  }
  try {
    git(work,'init','-q');
    for(const file of ['server/plugin-catalog.mjs',contract]){
      mkdirSync(dirname(join(work,file)),{recursive:true});
      writeFileSync(join(work,file),read(host,file));
    }
    git(work,'add','--force','--','server/plugin-catalog.mjs',contract);
    run('clean',[0,0,0]);
    const file=join(work,restored.file);
    writeFileSync(file,'function probe(access) {\n'+restored.source+'\n}\n');
    git(work,'add','--force','--',restored.file);
    run('restoredFingerprint',[1,1,0]);
    writeFileSync(file,'export const probe = () => true;\n');
    writeFileSync(join(work,'server/fixture.mjs'),"export function select(capability) { if (capability === 'tool-worker-v1') return true; }\n");
    run('untrackedBinding',[1,1,1]);
  } finally {
    check(dirname(work)===out && basename(work).startsWith('audit-tests-') && realpathSync(work)===work,'owned temporary directory');
    rmSync(work,{recursive:true,force:true,maxRetries:4});
  }
  return { restoredFingerprint:restored.hash,results };
}

async function main() {
  const paths=process.argv.slice(2);
  check(paths.length===5,'arguments');
  const [oldHost,oldPlugins,host,plugins,out]=paths.map(v=>realpathSync(v));
  check([oldHost,oldPlugins,host,plugins].every(dir=>!isInside(dir,out)),'external output directory');
  check(!lstatSync(join(out,'verification.json'),{throwIfNoEntry:false}),'new report path');
  const oldHostFiles=inventory(oldHost,host,refs.host), oldPluginFiles=inventory(oldPlugins,plugins,refs.plugins);
  const candidate=inventory(host,host);
  same(tracked(oldHost),[...oldHostFiles.keys()].sort(),'D43 host file inventory');
  same(tracked(host),[...candidate.keys()].sort(),'current host file inventory');
  const original=json(oldPlugins,review);
  const rows=original.findings.filter(r=>r.line!==null);
  same(rows.length,180,'D43 rows');
  same(new Set(rows.map(r=>r.file)).size,42,'D43 files');
  const oldHits=rows.map(({file,line,codes,hash,source})=>{
    same(read(oldHost,file).split('\n')[line-1].trim(),source,'original source line');
    same(fingerprint([file,source,codes]),hash,'original hash');
    return {file,line,codes,hash};
  });
  const definitionFiles=[scanner,debt,'scripts/descriptors.mjs','scripts/taxonomy.mjs',
    ...[...oldPluginFiles.keys()].filter(f=>/^registry\/.*\.json$|^plugins\/[^/]+\/plugin\.json$/.test(f))].sort();
  const signatures=Object.fromEntries(definitionFiles.map(file=>{
    const expected=oldPluginFiles.get(file).sha256;
    same(digest(read(plugins,file)),expected,'scanner, baseline, vocabulary or descriptor file');
    return [file,expected];
  }));
  const baseline=json(oldPlugins,debt);
  same(baseline.host,original.snapshot.baseline,'baseline revision');
  same(read(oldHost,contract),read(oldPlugins,sdk),'D43 SDK mirror');
  same(read(host,contract),read(plugins,sdk),'candidate SDK mirror');
  const oldSdk=await load(oldPlugins,sdk), newSdk=await load(plugins,sdk);
  same(newSdk.adapterTypes,oldSdk.adapterTypes,'public adapter protocol IDs');
  const oldSpecs=await (await load(oldPlugins,'scripts/descriptors.mjs')).descriptors();
  const newSpecs=await (await load(plugins,'scripts/descriptors.mjs')).descriptors();
  same(fingerprint(oldSpecs),fingerprint(newSpecs),'complete descriptor declarations');
  const words=vocabulary(oldSpecs);
  for (const [key,values] of Object.entries(words))same(values,original.snapshot[key],'D43 '+key);
  const protocols={};
  for (const item of newSpecs){
    const name=Object.keys(oldSdk.adapterTypes).find(k=>oldSdk.adapterTypes[k]===item.capability);
    if(!name)continue;
    for(const key of Object.keys(oldSdk.adapterTypes))same(newSdk.matchesAdapter(item,key),key===name,'adapter pairing');
    protocols[name]=(protocols[name]??0)+1;
  }
  const engines={D43:oldPlugins,candidate:plugins};
  const matrix={},probes={};
  for (const [name,root] of Object.entries(engines)) {
    const engine=await load(root,scanner), specs=name==='D43'?oldSpecs:newSpecs;
    probes[name]=replay(engine.auditRules(specs),words,rows);
    matrix[name]={ D43:scan(oldHost,engine,specs,baseline,oldHits), candidate:scan(host,engine,specs,baseline,[]) };
  }
  same(probes.D43,probes.candidate,'old and new rule behavior');
  same(matrix.D43,matrix.candidate,'scanner cross-check');
  const history=verifyHistory(host,oldHost,oldHostFiles,candidate,rows);
  const cli=controls(out,host,engines,rows,baseline);
  same(tracked(host),[...candidate.keys()].sort(),'final host inventory');
  same(summarize(inventory(host,host)),summarize(candidate),'stable host snapshot');
  const report={
    references:refs, inventory:{D43Host:summarize(oldHostFiles),D43Plugins:summarize(oldPluginFiles),candidateHost:summarize(candidate)},
    unchanged:{ scanner:signatures[scanner], baseline:signatures[debt], baselineHost:baseline.host,
      baselineRows:baseline.hashes.length, sourceFiles:definitionFiles.length, sourceFilesDigest:fingerprint(signatures),
      descriptors:oldSpecs.length, descriptorDigest:fingerprint(oldSpecs),
      vocabulary:Object.fromEntries(Object.entries(words).map(([key,values])=>[key,{count:values.length,sha256:fingerprint(values)}])),
      permissions:words.permissions, adapters:oldSdk.adapterTypes },
    protocols, replay:{originalRows:rows.length, bindingProbes:words.identifiers.length, selectorProbes:words.identifiers.length,
      permissionProbes:words.permissions.length, sourceImportProbes:1, probes },
    matrix,history,cli
  };
  writeFileSync(join(out,'verification.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log('Verified both scanners, all D43 findings, unchanged rule inputs, history and isolated CLI controls.');
}
main().catch(error=>{
  console.error(error.message.startsWith('Verification failed at ')?error.message:'Verification failed. Check the Git snapshots, external output path and Node version.');
  process.exitCode=1;
});
