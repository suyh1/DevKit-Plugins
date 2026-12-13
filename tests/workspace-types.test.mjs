import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import { descriptors, root } from '../scripts/descriptors.mjs';

test('every workspace source and declared component participates in strict type checking', async () => {
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
  const { fileNames, options, errors } = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
  assert.deepEqual(errors, []);
  assert.equal(options.strict, true);
  // Check our own SDK declarations even though tsc skips third-party declaration internals.
  const program = ts.createProgram(fileNames, { ...options, skipLibCheck: false });
  const loaded = new Set(program.getSourceFiles().map(f => path.resolve(f.fileName)));
  const specs = (await descriptors()).filter(spec => spec.components);
  const folders = specs.map(spec => path.join(root, 'plugins', spec.id));
  const sdk = path.join(root, 'sdk/host');
  assert.deepEqual(options.rootDirs.map(dir => path.resolve(dir)), [sdk, ...folders.sort()]);
  for (const spec of specs) {
    assert.ok(Array.isArray(spec.components) && spec.components.length, spec.id);
    assert.equal(new Set(spec.components).size, spec.components.length);
    for (const name of spec.components)
      assert.ok(loaded.has(path.join(root, 'plugins', spec.id, 'src', name + '.tsx')), spec.id + ' missing ' + name);
  }
  for (const file of await readdir(path.join(root, 'plugins'), { recursive: true })) {
    const [id, subdir] = file.split(path.sep);
    if (subdir !== 'src' || !/\.[cm]?tsx?$/.test(file) || file.endsWith('.test.ts')) continue;
    assert.ok(loaded.has(path.join(root, 'plugins', file)), id + ' not typechecked: ' + file);
  }
  for (const file of program.getSourceFiles()) {
    if (!path.resolve(file.fileName).startsWith(sdk + path.sep)) continue;
    for (const diagnostic of [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)])
      assert.fail(file.fileName + ' ' + ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
  }
});
