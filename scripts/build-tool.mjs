import { build } from 'vite';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

export async function buildTool(root, spec) {
  const { output } = await build({
    root, configFile:false, publicDir:false, logLevel:'error',
    build: { target:'es2022', write:false, rolldownOptions: {
      input:path.join(root,'plugins',spec.id,'tool.ts'), preserveEntrySignatures:'strict', output:{codeSplitting:false,format:'es'},
    } },
  });
  const [entry] = output;
  if (output.length !== 1 || entry.type !== 'chunk' || entry.imports.length || entry.dynamicImports.length)
    throw new Error('Expected a self-contained module for ' + spec.id);
  const files = { 'tool.js':entry.code };
  for (const name of spec.libraries || []) {
    const dir = path.join(root,'node_modules',name);
    const entries = await readdir(dir);
    const license = entries.find(file => /^license(\.(txt|md|markdown))?$/i.test(file));
    if (!license) throw new Error('Missing license for ' + name);
    files['licenses/' + name + '.txt'] = (await readFile(path.join(dir,license),'utf8')).replaceAll('\r\n','\n');
    const notices = 'THIRD-PARTY-NOTICES.md';
    if (entries.includes(notices)) {
      files['licenses/' + name + '-' + notices] = (await readFile(path.join(dir, notices), 'utf8')).replaceAll('\r\n', '\n');
    }
  }
  return files;
}
