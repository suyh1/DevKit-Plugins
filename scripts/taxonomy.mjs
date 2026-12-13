import { entries, validateDeclaration } from '../sdk/plugin-contract-v2.mjs';

export function checkVocabulary(records, hierarchy=false, section='vocabulary') {
  const visited = new Set(), active = new Set();
  function visit(key) {
    if (visited.has(key)) return;
    const row = records[key];
    if (!Object.hasOwn(records,key) || row.id !== key || !['zh','en','definition','boundary'].every(k => row[k]?.trim()) ||
        !Number.isInteger(row.order) || !['active','deprecated'].includes(row.status))
      throw Error('Invalid vocabulary record: ' + key);
    if (active.has(key)) throw Error('Cyclic replacement: ' + section + '.' + [...active, key].join('.replacements -> '));
    active.add(key);
    if (hierarchy && (row.parent !== (key.includes('.') ? key.split('.')[0] : null) ||
        row.parent && !Object.hasOwn(records,row.parent))) throw Error('Invalid parent: '+key);
    for (const next of row.replacements ?? []) visit(next);
    active.delete(key);
    visited.add(key);
  }
  Object.keys(records).forEach(visit);
}

export function classify(spec, vocabulary) {
  try { validateDeclaration(spec); }
  catch (error) {
    if (error.message.endsWith(': invalid primaryEntry'))
      throw Error(spec.id + ': invalid primaryEntry: ' + String(spec.primaryEntry), {cause:error});
    throw error;
  }
  const translations = {};
  const requireId = (section,key) => {
    const table = vocabulary[section];
    const r = table[key];
    if (!Object.hasOwn(table,key) || r.status !== 'active' || section === 'categories' && !r.parent)
      throw Error(spec.id + ': unregistered ' + section + '.' + key);
    (translations[section] ??= {})[key] = [r.zh,r.en];
  };
  for (const entry of entries(spec)) {
    requireId('categories',entry.category);
    entry.domains.forEach(d=>requireId('domains',d));
  }
  // Publish only the predecessor keys that resolve to this package's
  // current entries. A split can resolve to several different leaves.
  const seen = new Set();
  function follow(previous, key) {
    if (seen.has(key)) return;
    seen.add(key);
    const record = vocabulary.categories[key];
    if (!record) throw Error('Unknown replacement: '+key);
    if (record.status === 'active') {
      if (Object.hasOwn(translations.categories ?? {}, key))
        ((translations.categoryAliases ??= {})[key] ??= []).push(previous);
      return;
    }
    for (const next of record.replacements ?? []) follow(previous,next);
  }
  for (const row of Object.values(vocabulary.categories)) if (row.status==='deprecated' && row.parent) {
    seen.clear();
    follow(row.id,row.id);
  }
  for (const tag of spec.tags ?? []) requireId('tags',tag);
  for (const group of Object.keys(spec.contributes)) requireId('entry-groups',group);
  return translations;
}

export function declaration(spec) {
  const fields = ['format','publisher','logicalId','taxonomyVersion','domains','tags','primaryEntry','outcome',
    'entryOverrides','translations','permissions','actions','provides','requires','portalAccess','sessionProfiles','featureViews','configGuide'];
  return Object.fromEntries(fields.filter(k=>spec[k] !== undefined).map(k=>[k,spec[k]]));
}
