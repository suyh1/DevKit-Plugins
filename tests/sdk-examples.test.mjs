import assert from 'node:assert/strict';
import test from 'node:test';
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { buildExamples } from './sdk-examples.mjs';

const run = promisify(execFile);

test('offline SDK builds two same-name tools, a panel and a protocol without host or business sources', async t => {
  const { temp, cwd, env, data } = await buildExamples(t);
  assert.equal(data.plugins.filter(p => p.contributes.tools?.includes('demo-upper')).length, 2);
  const component = path.join(cwd, 'plugins/demo-panel/src/DemoPanel.tsx');
  const files = ['--noEmit','--strict','--skipLibCheck','false','--moduleResolution','Bundler','--module','ESNext','--target','ES2022',
    '--jsx','react-jsx','sdk/host/workspace-v1.d.ts',component,'plugins/demo-upper/tool.ts'];
  const compile = () => run(process.execPath, ['node_modules/typescript/bin/tsc', ...files], { cwd, env });
  await compile();
  const forbidden = [
    "import type { ManagedModule } from 'devkit:v1/connections';",
    "import type { SharingVisitor, ConfigRestorePreview, ProjectStorage } from 'devkit:v1/grants';",
    "import { projectRequest } from 'devkit:v1/operations';",
    "export default function DemoPanel() { return projectRequest('sharing'); }",
  ];
  await writeFile(component, forbidden.join('\n'));
  await assert.rejects(compile(), error => ['ManagedModule','SharingVisitor','ConfigRestorePreview','ProjectStorage','projectRequest'].every(name => error.stdout.includes(name)));
  await assert.rejects(run(process.execPath, ['scripts/build.mjs','--dev-output',path.join(temp,'bad-export'),'demo-panel'], { cwd, env }), /No matching export.*projectRequest/);
  await writeFile(component, "import { projectRequest } from 'devkit:project-api'; export default () => projectRequest('sharing');");
  await assert.rejects(run(process.execPath, ['scripts/build.mjs','--dev-output',path.join(temp,'private'),'demo-panel'], { cwd, env }), /Undeclared workspace binding/);
});
