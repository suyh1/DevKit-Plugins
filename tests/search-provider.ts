import {readFile} from 'node:fs/promises';
import JSZip from 'jszip';
import catalog from '../dist/catalog-candidate.json';
import {createPluginRegistry} from '@host/shared/workspace-plugins.mjs';
import {syncDesktopEntries} from '@host/src/desktop-entries';
import {searchBindings} from '@host/src/search-bindings';
import {setSearchProvider} from '@host/src/task-discovery';

const registry=createPluginRegistry(catalog.plugins);
const entries=catalog.plugins.flatMap(p=>(p.desktop??[]).map(e=>({...e,name:e.name||p.name,description:e.description||p.description,provider:p.id,declared:true})));
syncDesktopEntries(entries,registry,catalog.plugins);
const provider=catalog.plugins.find(p=>p.id===registry.features['task-search-v1']);
if(!provider)throw Error('Search provider missing from the development build');
const zip=await JSZip.loadAsync(await readFile(new URL('../dist/'+provider.filename,import.meta.url)),{checkCRC32:true});
const module=await import(/* @vite-ignore */ 'data:text/javascript;base64,'+await zip.file('client.js')!.async('base64'));
setSearchProvider(module.register(searchBindings));
