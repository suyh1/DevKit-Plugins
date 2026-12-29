import { limits } from '../sdk/plugin-catalog-v3.mjs';
import { developmentTag } from './descriptors.mjs';
import { batchLimit } from './release-plan.mjs';

const bytes = value => Buffer.byteLength(JSON.stringify(value));
const owner = p => p.publisher+'/'+p.logicalId;
const budgets = { ...limits, offline:limits.total, batch:batchLimit };
const units = new Set(['head','index','page','receipt','total','offline']);

// Attribute each field's compact UTF-8 JSON to the whole logical plugin.
// Exclude the surrounding object delimiters and the separators between fields.
function largestField(plugins) {
  const fields = new Map();
  for (const plugin of plugins) for (const [key,value] of Object.entries(plugin))
    fields.set(key,(fields.get(key) ?? 0) + bytes({[key]:value})-2);
  const [field,size] = [...fields].sort((a,b)=>b[1]-a[1])[0];
  return {field,bytes:size};
}

// Check the two indivisible inputs before the SDK's generic overflow error.
// Ed25519 has a fixed 64-byte signature. Its base64 encoding needs no JSON
// escaping, so this counts the exact signed envelope without using a key.
export function checkCatalogCapacity(plugins) {
  if (plugins.length>limits.count)
    throw Error('Catalog package count '+plugins.length+'/'+limits.count+
      '. Every platform variant counts. Reduce the active inventory through reviewed withdrawals or upgrade readers before raising the limit. Splitting batches cannot reduce the count.');
  let offline = bytes({schema:3,type:'library',receipts:[]});
  const groups=Map.groupBy(plugins,owner);
  const signature=Buffer.alloc(64).toString('base64');
  for (const [group,items] of groups) {
    const size=bytes({schema:3,type:'receipt',plugins:items,signature});
    if (size>limits.receipt) {
      const {field,bytes}=largestField(items);
      const excess=size-limits.receipt;
      throw Error('Catalog receipt '+group+' ('+items.length+' packages) '+size+'/'+limits.receipt+
        ' bytes. Largest field '+field+' uses '+bytes+' bytes. Reduce signed metadata across these variants by at least '+
        excess+(excess===1 ? ' byte.' : ' bytes.')+' All variants share one receipt and cannot be split between pages.');
    }
    offline+=size;
  }
  offline+=Math.max(0,groups.size-1);
  if (offline>limits.total)
    throw Error('Offline catalog '+offline+'/'+limits.total+' bytes. Reduce signed metadata or withdraw unused groups through review. Allow extra space for the online index.');
}

// Only inspect an SDK-verified snapshot. The root page is at depth zero.
// Reused nodes count in full even when this release uploads no new objects.
export function catalogCapacity(snapshot,library) {
  const {head,objects}=snapshot;
  const metrics={
    count:head.count,offline:bytes(library),total:bytes(snapshot),objects:Object.keys(objects).length,
    head:bytes(head),page:0,index:0,depth:0,children:0,receipt:0,batch:0,
    groups:library.receipts.length,batches:0,pending:0,
  };
  function visit(ref,depth) {
    metrics.depth=Math.max(metrics.depth,depth);
    metrics[ref.type]=Math.max(metrics[ref.type],ref.size);
    if (ref.type==='index') {
      const {children}=objects[ref.sha256];
      metrics.children=Math.max(metrics.children,children.length);
      for (const child of children) visit(child,depth+1);
    }
  }
  visit(head.root,0);

  const batches=new Map();
  let largest;
  for (const receipt of library.receipts) {
    const size=bytes(receipt);
    const group=owner(receipt.plugins[0]);
    // Preview traverses hash order. Official libraries use dependency order.
    // Select the same group on a tie in either representation.
    if (size>metrics.receipt || (size===metrics.receipt && group<owner(largest[0]))) {
      metrics.receipt=size;
      largest=receipt.plugins;
    }
    let contributions=0;
    for (const plugin of receipt.plugins) {
      if (plugin.contributes) contributions+=bytes(plugin.contributes);
      const tag=plugin.url?.split('/').at(-2);
      if (!tag || tag===developmentTag) { metrics.pending++; continue; }
      batches.set(tag,(batches.get(tag) ?? 0)+1);
    }
    if (contributions>(metrics.contributes?.bytes ?? 0) ||
        (contributions===metrics.contributes?.bytes && group<metrics.contributes.group))
      metrics.contributes={group,bytes:contributions};
  }
  metrics.largest={group:owner(largest[0]),variants:largest.length,
    offlinePercent:Number((100*metrics.receipt/metrics.offline).toFixed(2)),...largestField(largest)};
  metrics.batches=batches.size;
  for (const [tag,count] of batches) if (count>metrics.batch || (count===metrics.batch && tag<metrics.batchTag)) {
    metrics.batch=count;
    metrics.batchTag=tag;
  }
  return metrics;
}

export function capacityReport(metrics) {
  const warnings=[], usage=[];
  for (const [name,limit] of Object.entries(budgets)) {
    const value=metrics[name];
    const line=name+' '+value+'/'+limit+(units.has(name) ? ' bytes' : '');
    usage.push(line);
    if (value*10>=limit*7) warnings.push('Catalog capacity '+line+' (at least 70%)');
  }
  const {group,variants,field,bytes,offlinePercent}=metrics.largest;
  const details=[
    usage.join(' | '),
    'Logical groups '+metrics.groups+'. Largest receipt '+group+' (variants '+variants+', '+offlinePercent+
      '% of offline library). Largest field '+field+' '+bytes+' bytes.',
    'Referenced package batches '+metrics.batches+'. '+
      (metrics.batchTag ? 'Largest active batch '+metrics.batchTag+'. ' : '')+
      'Packages awaiting assignment '+metrics.pending+'.',
  ];
  if (metrics.contributes)
    details.push('Largest contributes metadata '+metrics.contributes.group+' '+metrics.contributes.bytes+' bytes.');
  return {summary:details.join('\n'),warnings};
}
