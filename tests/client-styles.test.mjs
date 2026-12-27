import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { clientStyles } from '../scripts/client-styles.mjs';
import { fileURLToPath } from 'node:url';

test('MyBatis source height is capped only in the normal layout', async () => {
  const css = await clientStyles(fileURLToPath(new URL('../', import.meta.url)), 'sql-analysis');
  const caps = [...css.matchAll(/([^{}]*\.sql-queries[^{}]*\.editor-body)\s*\{[^{}]*max-height:/g)];
  assert.ok(caps.length);
  for (const [, selector] of caps) assert.match(selector, /\[data-expanded=false\]/);
});

test('plugin tool styles bundle only known local shared surfaces', async () => {
  const root = await mkdtemp(join(tmpdir(), 'devkit-tool-styles-'));
  try {
    const folder = join(root, 'plugins', 'fixture', 'client');
    await mkdir(folder, { recursive: true });
    await mkdir(join(root, 'tool-ui'));
    await writeFile(join(root, 'tool-ui', 'FileReports.css'), '.fixture { color: red; }');
    const read = async (text) => {
      await writeFile(join(folder, 'ui.css'), text);
      return clientStyles(root, 'fixture');
    };
    assert.equal(await read('.old {}\r\n'), '.old {}\n');
    assert.equal(
      await read("@import '../../../tool-ui/FileReports.css';\r\n.local {}"),
      '.fixture { color: red; }\n.local {}',
    );
    assert.equal(
      await clientStyles(root, 'fixture', '.workspace {display:grid;}'),
      '.workspace {display:grid;}\n.fixture { color: red; }\n.local {}',
    );
    for (const path of [
      '../../../private.css',
      'https://example.org/a.css',
      '../../../tool-ui/Unknown.css',
      'file:///tmp/test.css',
    ]) {
      await assert.rejects(read('@import "' + path + '";'), /Unsupported tool stylesheet/);
    }
    for (const style of [
      '@import url(https://example.org/a.css);',
      '/* commented */ @IMPORT "https://example.org/a.css";',
      '@import "../../../tool-ui/FileReports.css"; @import "file:///tmp/test.css";',
    ])
      await assert.rejects(read(style), /Unsupported tool stylesheet/);
    const allowed = '@import "../../../tool-ui/FileReports.css";';
    await writeFile(join(root, 'tool-ui', 'FileReports.css'), '@import "./nested.css";');
    await assert.rejects(read(allowed), /Unsupported tool stylesheet/);
    await writeFile(join(root, 'tool-ui', 'FileReports.css'), '.money::before { content:"$&"; }');
    assert.equal(await read(allowed), '.money::before { content:"$&"; }');
    await rm(join(root, 'tool-ui'), { recursive: true });
    await symlink(folder, join(root, 'tool-ui'), 'junction');
    await writeFile(join(folder, 'FileReports.css'), '.other {}');
    await assert.rejects(read(allowed), /Unsupported tool stylesheet/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('client stylesheet entry stays in its plugin when a directory is redirected', async () => {
  const root = await mkdtemp(join(tmpdir(), 'devkit-style-entry-'));
  try {
    const related = join(root, 'plugins', 'other', 'client');
    const fixture = join(root, 'plugins', 'fixture');
    await mkdir(related, { recursive: true });
    await mkdir(fixture);
    await writeFile(join(related, 'ui.css'), '.other {}');
    assert.equal(await clientStyles(root, 'other'), '.other {}');
    await symlink(related, join(fixture, 'client'), 'junction');
    await assert.rejects(clientStyles(root, 'fixture'), /Unsupported tool stylesheet/);
    await assert.rejects(clientStyles(root, 'fixture/../other'), /Unsupported tool stylesheet/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
