import { readFile, writeFile } from 'node:fs/promises';
import { sign, verify } from 'node:crypto';

const key = process.env.DEVKIT_CATALOG_SIGNING_KEY;
if (!key) throw new Error('Missing catalog signing key');
const { publicKey } = JSON.parse(await readFile('registry/catalog-key.json'));
const filename = 'dist/official-plugins.json';
const { schema, plugins } = JSON.parse(await readFile(filename));
const data = Buffer.from(JSON.stringify({ schema, plugins }));
const signature = sign(null, data, key);
if (!verify(null, data, publicKey, signature)) throw new Error('Unexpected catalog signing key');
await writeFile(filename, JSON.stringify({ schema, plugins, signature: signature.toString('base64') }, null, 2) + '\n');
