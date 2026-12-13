import { entries, validateDeclaration } from '../sdk/plugin-contract-v2.mjs';

export function checkVocabulary(records, hierarchy=false) {
  const visited = new Set(), active = new Set();
  function visit(key) {
    if (visited.has(key)) return;
    const row = records[key];
    if (!Object.hasOwn(records,key) || row.id !== key || !['zh','en','definition','boundary'].every(k => row[k]?.trim()) ||
        !Number.isInteger(row.order) || !['active','deprecated'].includes(row.status))
      throw Error('Invalid vocabulary record: ' + key);
    if (active.has(key)) throw Error('Cyclic replacement: ' + key);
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
  validateDeclaration(spec);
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
  for (const tag of spec.tags ?? []) requireId('tags',tag);
  for (const group of Object.keys(spec.contributes)) requireId('entry-groups',group);
  return translations;
}

export function declaration(spec) {
  const fields = ['format','publisher','logicalId','taxonomyVersion','domains','tags','primaryEntry','outcome',
    'entryOverrides','translations','permissions','actions','provides','requires'];
  return Object.fromEntries(fields.filter(k=>spec[k] !== undefined).map(k=>[k,spec[k]]));
}
