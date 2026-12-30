import test from 'node:test';
import assert from 'node:assert/strict';
import categories from '../registry/categories.json' with { type: 'json' };
import { developmentTag, libraryUrl, catalogUrl, descriptors, releaseUrl, validateGuide } from '../scripts/descriptors.mjs';
import { batchNotes, guide, packages, readme, releaseNotes } from '../scripts/downloads.mjs';

const repo = 'https://github.com/suyh1/DevKit-Plugins/';
const commit = 'a'.repeat(40);
const source = repo + 'blob/' + commit + '/';
const template = english => '# DevKit\n\n[' + (english ? 'Downloads' : '下载插件') +
  '](' + repo + 'releases/tag/official-plugins)\n\n<!-- downloads -->\nOld list\n<!-- end downloads -->\n\nCopyright\n';

test('the bilingual index links once to each README category without repeating the package list', async () => {
  const specs = await descriptors();
  const notes = releaseNotes(packages(specs), 42, commit);
  assert.throws(() => releaseNotes([], 42, 'main'), /commit SHA/);
  assert.doesNotMatch(notes, /blob\/main\//);
  assert.equal(releaseUrl, repo + 'releases/tag/plugin-catalog-v3');
  assert.equal(catalogUrl, repo + 'releases/download/plugin-catalog-v3/catalog-head.json');
  assert.doesNotMatch(notes, /\.devkit-plugin/);
  for (const english of [true, false]) {
    const suffix = english ? '.md' : '.zh-CN.md';
    const page = readme(template(english), specs, english);
    const doc = guide(specs, english);
    assert.equal(readme(page, specs, english), page);
    assert.ok(page.split('<!-- downloads -->')[0].includes('](' + releaseUrl + ')'));
    assert.ok(page.endsWith('<!-- end downloads -->\n\nCopyright\n'));
    assert.ok(notes.includes(source + 'docs/plugins' + suffix));
    for (const [spec] of Object.values(Object.groupBy(specs, p => p.category))) {
      const category = english ? spec.categoryEn : spec.categoryName;
      const anchor = 'category-' + spec.category;
      const destination = source + 'README' + suffix + '#' + anchor;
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
  const notes = releaseNotes(items, 42, commit);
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
  assert.deepEqual(headings(batchNotes(items, 42, commit)), groups.flatMap(([parent, children]) =>
    ['## ' + pair(parent), ...children.map(id => '### ' + pair(id))]));
  assert.deepEqual(headings(batchNotes([items[0]], 42, commit)), ['## ' + pair('support'), '### ' + pair('support.runtime')]);
});

test('development placeholders remain unpublished and batch notes only list changed files', async () => {
  const real = await descriptors();
  const release = 'plugins-20261212-0123456789ab';
  const pending = { ...real.find(p => p.id === 'excel'), release: undefined, published: false };
  const changed = { ...real.find(p => p.id === 'serial-driver'), release };
  const specs = [pending, changed];
  const [first, ...updates] = packages(specs);
  assert.ok(first.url.endsWith('/' + developmentTag + '/' + first.filename));

  assert.equal(updates.length, 4);
  const notes = batchNotes(updates, 42, commit);
  for (const text of [notes, batchNotes(Array(101).fill(first), 42, commit)]) {
    assert.ok(text.includes(source + 'README.md'));
    assert.ok(text.includes(source + 'README.zh-CN.md'));
    assert.ok(text.includes(libraryUrl(42)));
    assert.doesNotMatch(text, /blob\/main\//);
  }
  assert.ok(!notes.includes(first.filename));
  for (const item of updates) {
    assert.equal(item.url, repo + 'releases/download/' + release + '/' + item.filename);
    assert.equal(notes.split(item.url).length, 2);
    assert.ok(notes.includes(item.name) && notes.includes(item.nameEn + ' (' + item.targetName + ')'));
  }
  for (const english of [true, false]) {
    for (const text of [readme(template(english), specs, english), guide(specs, english)]) {
      assert.ok(!text.includes(first.url));
      for (const item of updates) assert.ok(text.includes('[' + item.filename + '](' + item.url + ')'));
    }
  }
});

test('offline folder instructions remain available in both languages and point to the signed release', () => {
  const notes = releaseNotes([], 42, commit);
  for (const english of [true, false]) {
    const doc = guide([], english, 42);
    const workflow = english ? 'Offline installation → Choose folder' : '离线安装 → 选择文件夹';
    for (const text of [doc, notes, readme(template(english), [], english, 42)]) {
      assert.ok(text.includes(workflow));
      assert.ok(text.includes(libraryUrl(42)));
      assert.ok(!text.includes(catalogUrl));
      assert.match(text, english ? /shared password.*DevKit 4\.2\.1/ : /DevKit 4\.2\.1.*通用口令完整远程管理/);
      assert.match(text, english ? /DevKit 4\.2\.0.*full remote administrator access and permission for the action/ : /DevKit 4\.2\.0.*完整远程管理权限和对应栏目操作权限/);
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
