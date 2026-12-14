import test from 'node:test';
import assert from 'node:assert/strict';
import categories from '../registry/categories.json' with { type: 'json' };
import { base, catalogUrl, descriptors, releaseUrl, validateGuide } from '../scripts/descriptors.mjs';
import { batchNotes, guide, packages, readme, releaseNotes } from '../scripts/downloads.mjs';

const repo = 'https://github.com/suyh1/DevKit-Plugins/';
const template = english => '# DevKit\n\n[' + (english ? 'Downloads' : '下载插件') +
  '](' + repo + 'releases/tag/official-plugins)\n\n<!-- downloads -->\nOld list\n<!-- end downloads -->\n\nCopyright\n';

test('the bilingual index links once to each README category without repeating the package list', async () => {
  const specs = await descriptors();
  const notes = releaseNotes(packages(specs));
  assert.equal(releaseUrl, repo + 'releases/tag/plugin-catalog-v2');
  assert.equal(catalogUrl, repo + 'releases/download/plugin-catalog-v2/official-plugins.json');
  assert.doesNotMatch(notes, /\.devkit-plugin/);
  for (const english of [true, false]) {
    const suffix = english ? '.md' : '.zh-CN.md';
    const page = readme(template(english), specs, english);
    const doc = guide(specs, english);
    assert.equal(readme(page, specs, english), page);
    assert.ok(page.split('<!-- downloads -->')[0].includes('](' + releaseUrl + ')'));
    assert.ok(page.endsWith('<!-- end downloads -->\n\nCopyright\n'));
    assert.ok(notes.includes(repo + 'blob/main/docs/plugins' + suffix));
    for (const [spec] of Object.values(Object.groupBy(specs, p => p.category))) {
      const category = english ? spec.categoryEn : spec.categoryName;
      const anchor = 'category-' + spec.category;
      const destination = repo + 'blob/main/README' + suffix + '#' + anchor;
      assert.equal(notes.split('[' + category + '](' + destination + ')').length, 2);
      for (const text of [page, doc]) {
        assert.equal(text.split('[' + category + '](#' + anchor + ')').length, 2);
        assert.equal(text.split('<a name="' + anchor + '"></a>').length, 2);
      }
    }
  }
});

test('downloads, guides and release notes group populated categories in registry order', async () => {
  const all = await descriptors();
  const specs = ['support.runtime', 'task.create', 'experience.layout', 'task.lookup']
    .map(id => all.find(p => p.category === id));
  const items = packages(specs);
  const groups = [
    ['task', ['task.lookup', 'task.create']],
    ['experience', ['experience.layout']],
    ['support', ['support.runtime']],
  ];
  const headings = text => text.split('\n').filter(line => /^#{2,4} /.test(line));
  const links = text => [...text.matchAll(/#category-([\w.-]+)\)/g)].map(m => m[1]);
  const notes = releaseNotes(items);
  for (const english of [true, false]) {
    const label = id => categories[id][english ? 'en' : 'zh'];
    const page = readme(template(english), specs, english), doc = guide(specs, english);
    const chapter = notes.split(english ? '## English' : '## 简体中文')[1].split('\n## ')[0];
    assert.deepEqual(headings(chapter), groups.map(([parent]) => '### ' + label(parent)));
    const detail = groups.flatMap(([parent, children]) => ['### ' + label(parent), ...children.map(id => '#### ' + label(id))]);
    assert.deepEqual(headings(page).filter(line => line.startsWith('###')), detail);
    assert.deepEqual(headings(doc).slice(-(detail.length + specs.length)), groups.flatMap(([parent, children]) => [
      '## ' + label(parent), ...children.flatMap(id => {
        const p = specs.find(s => s.category === id);
        return ['### ' + label(id), '#### ' + (english ? p.nameEn : p.name) + ' · v' + p.version];
      }),
    ]));
    for (const [parent, children] of groups) {
      assert.deepEqual(links(chapter.split('### ' + label(parent))[1].split('\n### ')[0]), children);
      for (const text of [page, doc]) {
        const row = text.split('\n').find(line => line.startsWith('- **' + label(parent) + '**'));
        assert.deepEqual(links(row ?? ''), children);
      }
    }
  }
  const pair = id => categories[id].en + ' / ' + categories[id].zh;
  assert.deepEqual(headings(batchNotes(items)), groups.flatMap(([parent, children]) =>
    ['## ' + pair(parent), ...children.map(id => '### ' + pair(id))]));
  assert.deepEqual(headings(batchNotes([items[0]])), ['## ' + pair('support'), '### ' + pair('support.runtime')]);
});

test('legacy and batch downloads retain their own URLs, and batch notes only list changed files', async () => {
  const real = await descriptors();
  const release = 'plugins-20261212-0123456789ab';
  const legacy = { ...real.find(p => p.id === 'excel'), release: undefined };
  const changed = { ...real.find(p => p.id === 'serial-driver'), release };
  const specs = [legacy, changed];
  const [first, ...updates] = packages(specs);
  assert.equal(first.url, base + first.filename);
  assert.equal(packages([{ ...legacy, release: 'official-plugins' }])[0].url, first.url);
  assert.equal(updates.length, 4);
  const notes = batchNotes(updates);
  assert.ok(notes.includes(releaseUrl));
  assert.ok(!notes.includes(first.filename));
  for (const item of updates) {
    assert.equal(item.url, repo + 'releases/download/' + release + '/' + item.filename);
    assert.equal(notes.split(item.url).length, 2);
    assert.ok(notes.includes(item.name) && notes.includes(item.nameEn + ' (' + item.targetName + ')'));
  }
  for (const english of [true, false]) {
    for (const text of [readme(template(english), specs, english), guide(specs, english)]) {
      for (const item of [first, ...updates]) assert.ok(text.includes('[' + item.filename + '](' + item.url + ')'));
    }
  }
});

test('offline folder instructions remain available in both languages and point to the signed release', () => {
  const notes = releaseNotes([]);
  for (const english of [true, false]) {
    const doc = guide([], english);
    const workflow = english ? 'Offline installation → Choose folder' : '离线安装 → 选择文件夹';
    for (const text of [doc, notes, readme(template(english), [], english)]) {
      assert.ok(text.includes(workflow));
      assert.ok(text.includes(catalogUrl));
      assert.ok(!text.includes(base + 'official-plugins.json'));
      assert.match(text, english ? /Install and enable.*display/i : /安装并启用.*显示/);
    }
    assert.ok(doc.includes(releaseUrl));
    assert.match(doc, english ? /Disabling or uninstalling.*hides/ : /停用或卸载.*隐藏/);
    assert.match(doc, english ? /install together.*Rescan/ : /一起安装.*重新扫描/);
    assert.match(doc, english ? /Online installation.*official online catalog.*Offline installation.*only verified plugins/ : /在线安装.*官方在线库.*离线安装.*只显示.*通过校验/);
    assert.match(doc, english ? /subfolders at any depth.*highest compatible version/ : /任意层级.*最高可用版本/);
    for (const text of [doc, notes]) {
      assert.ok(text.includes(english ? 'Download all plugins' : '下载全部插件'));
      assert.ok(text.includes('DevKit-Plugins'));
    }
    assert.ok(doc.includes('plugin.json'));
    for (const command of ['folder "./plugins"', 'offline', 'offline --json', 'install excel --offline', 'folder --clear'])
      assert.ok(doc.includes('`devkit plugin ' + command + '`'));
  }
});

test('every plugin has a bilingual guide, current platform downloads and commands', async () => {
  const specs = await descriptors();
  for (const english of [true, false]) {
    const doc = guide(specs, english);
    const page = readme(template(english), specs, english);
    for (const spec of specs) {
      for (const key of ['name','description','entry','input','output']) {
        const field = key + (english ? 'En' : '');
        assert.ok(doc.includes(spec[field]));
        assert.throws(() => validateGuide({...spec, [field]:''}), /guide field/);
      }
      for (const p of packages([spec])) {
        if (!p.published) {
          assert.ok(!doc.includes('devkit plugin install ' + p.id));
          for (const text of [doc,page]) {
            assert.ok(!text.includes(p.filename));
            assert.ok(text.includes(english ? 'not yet published' : '尚未发布'));
          }
          continue;
        }
        assert.ok(doc.includes('devkit plugin install ' + p.id));
        for (const text of [doc, page]) assert.ok(text.includes('[' + p.filename + '](' + p.url + ')'));
      }
    }
  }
});
