import { readFile } from 'node:fs/promises';

export async function buildPlugin() {
  return { 'server/driver.mjs': (await readFile(new URL('driver.mjs', import.meta.url), 'utf8')).replaceAll('\r\n', '\n') };
}
