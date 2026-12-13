// Integration-only adapter. No business package imports from the host at build time.
import path from 'node:path';
import {existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const root=path.resolve(import.meta.dirname,'../..');
const candidates=[process.env.DEVKIT_HOST_REPO,...['../DevKit','../toolkit','.devkit-host'].map(dir=>path.resolve(root,dir))];
const host=candidates.find(folder=>folder && existsSync(path.join(folder,'server','plugin-catalog.mjs')));
if(!host)throw Error('Set DEVKIT_HOST_REPO to a prepared DevKit checkout for integration tests.');
process.env.DEVKIT_PLUGINS_REPO=root;
process.env.DEVKIT_TEST_PLUGINS='1';
export const fromHost=source=>import(pathToFileURL(path.resolve(host,source)));
export const hostDependency=createRequire(path.join(host,'package.json'));
export const hostDirectory=folder=>path.resolve(host,folder);
