import { readFile } from 'node:fs/promises';
import { buildTool } from '../../scripts/build-tool.mjs';
import { root, readJson } from '../../scripts/descriptors.mjs';

export async function buildPlugin() {
  const spec = await readJson(new URL('plugin.json', import.meta.url));
  const buf = '@bufbuild/protobuf';
  const files = await buildTool(root, { ...spec, libraries: spec.libraries.filter(name => name !== buf) });
  // The 2.17.0 npm tarball omits the Apache license. Use the tagged upstream
  // LICENSE and retain the BSD notice from the bundled varint implementation.
  const license = await readFile(new URL('LICENSE.bufbuild.txt', import.meta.url), 'utf8');
  const varint = await readFile(new URL('../../node_modules/@bufbuild/protobuf/dist/esm/wire/varint.js', import.meta.url), 'utf8');
  const notice = varint.match(/^(?:\/\/[^\n]*\n)+/)?.[0];
  if (!notice?.includes('Redistribution and use')) throw Error('Missing Protobuf-ES BSD notice');
  files['licenses/@bufbuild/protobuf.txt'] = [
    'Protobuf-ES · Copyright 2021-2026 Buf Technologies, Inc.',
    'https://github.com/bufbuild/protobuf-es/blob/v2.17.0/LICENSE',
    license, notice.replace(/^\/\/ ?/gm, ''),
  ].join('\n').replaceAll('\r\n', '\n');
  return files;
}
