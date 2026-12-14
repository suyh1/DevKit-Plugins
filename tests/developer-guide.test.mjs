import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import MarkdownIt from 'markdown-it';
import { descriptors, readJson, root } from '../scripts/descriptors.mjs';
import { serviceActions, slots } from '../sdk/plugin-contract-v2.mjs';

const md = new MarkdownIt();
const pages = ['development', 'developer/classification', 'developer/interfaces', 'developer/recipes', 'developer/delivery'];
const read = async file => (await readFile(file, 'utf8')).replaceAll('\r\n', '\n');
async function guide(page, language) {
  const file = path.join(root, 'docs', page + language + '.md');
  const text = await read(file);
  const tokens = md.parse(text, {});
  const examples = tokens.filter(t => t.type === 'fence').map(t => [t.info, t.content.trim()]);
  const json = examples.filter(([type]) => type === 'json').map(([, source]) => JSON.parse(source));
  return { file, text, tokens, examples, json };
}

test('developer guide examples agree across languages and local links resolve', async () => {
  for (const page of pages) {
    const en = await guide(page, '');
    const zh = await guide(page, '.zh-CN');
    assert.deepEqual(zh.examples, en.examples, page);
    for (const { file, tokens } of [zh, en]) {
      for (const token of tokens.flatMap(t => t.children ?? [])) {
        if (token.type !== 'link_open') continue;
        const href = decodeURI(token.attrGet('href'));
        if (/^https?:/.test(href)) continue;
        const [relative, anchor] = href.split('#');
        const destination = relative ? path.resolve(path.dirname(file), relative) : file;
        await access(destination);
        if (anchor) {
          const target = await read(destination);
          const headings = [...target.matchAll(/^#+ (.+)$/gm)].map(([, title]) =>
            title.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replaceAll(' ', '-'));
          assert.ok(headings.includes(anchor) || target.includes('<a name="' + anchor + '">'), file + ' → ' + href);
        }
      }
    }
  }
});

test('the tutorial and multi-entry examples match their source files', async () => {
  const main = await guide('development', '');
  const categories = await guide('developer/classification', '');
  for (const [lang, file] of [['ts', 'demo-upper/tool.ts'], ['tsx', 'demo-panel/src/DemoPanel.tsx']]) {
    const source = await read(path.join(root, 'examples', file));
    assert.ok(main.examples.some(([type, text]) => type === lang && text === source.trim()), file);
  }
  for (const [page, id] of [[main, 'mock-data'], [categories, 'image-tools']]) {
    const spec = await readJson(path.join(root, 'plugins', id, 'plugin.json'));
    const excerpt = page.json.find(item => item.primaryEntry === spec.primaryEntry);
    assert.ok(excerpt?.entryOverrides, id);
    assert.partialDeepStrictEqual(spec, excerpt);
  }
});

test('both references cover the active categories, interface types and layout slots', async () => {
  const categories = await readJson(path.join(root, 'registry/categories.json'));
  const kinds = new Set((await descriptors()).map(item => item.kind));
  for (const language of ['', '.zh-CN']) {
    const taxonomy = await guide('developer/classification', language);
    const api = await guide('developer/interfaces', language);
    for (const { id, status } of Object.values(categories)) {
      if (status === 'active') assert.ok(taxonomy.text.includes('`' + id + '`'), taxonomy.file + ' ' + id);
    }
    for (const slot of slots) assert.ok(api.text.includes('`' + slot + '`'), api.file + ' ' + slot);
    const documented = new Set();
    for (const row of api.text.matchAll(/\]\(([^)]+\/plugin\.json)\) \| `([^`]+)` \| `([^`]+)`¹? \| (\d+) \|/g)) {
      const [, manifest, kind, capability, version] = row;
      const spec = await readJson(path.resolve(path.dirname(api.file), manifest));
      assert.partialDeepStrictEqual(spec, { kind, capability, apiVersion: Number(version) });
      documented.add(kind);
    }
    for (const kind of kinds) assert.ok(documented.has(kind), api.file + ' ' + kind);
  }
});

test('the documented service grants and action table work together', async () => {
  for (const language of ['', '.zh-CN']) {
    const api = await guide('developer/interfaces', language);
    const service = api.json.find(item => item.service);
    const policy = api.json.find(item => item['workspaces/notes']);
    const rules = serviceActions({ ...service, id: 'notes', contributes: { workspaces: ['notes'] } }, policy);
    assert.deepEqual(rules.get('workspaces/notes/save').permission, ['review']);
    assert.equal(rules.get('workspaces/notes/save').write, true);
    assert.equal(rules.get('workspaces/notes/read').write, false);
  }
});
