import test from 'node:test';
import assert from 'node:assert/strict';
import { base, descriptors, validateGuide } from '../scripts/descriptors.mjs';
import { guide, packages, releaseNotes } from '../scripts/downloads.mjs';

test('one bilingual section per category with a download per target', () => {
  const notes = releaseNotes(['Linux x64','Linux ARM64'].map(targetName => ({
    category: 'runtime', categoryName: '运行时与驱动', categoryEn: 'Runtimes and drivers',
    name: '远程托管（' + targetName + '）', nameEn: 'SSH', description:'便携环境', descriptionEn:'Portable runtime', targetName, filename: 'node.devkit-plugin', url: 'https://example.org/node'
  })));
  assert.equal(notes.match(/### /g).length, 2);
  assert.equal(notes.match(/Linux ARM64/g).length, 2);
  assert.equal(notes.match(/node.devkit-plugin/g).length, 4);
});

test('offline folder instructions remain available in both languages and point to the signed release', () => {
  const notes = releaseNotes([]);
  for (const english of [true, false]) {
    const doc = guide([], english);
    const workflow = english ? 'Offline installation → Choose folder' : '离线安装 → 选择文件夹';
    for (const text of [doc, notes]) {
      assert.ok(text.includes(workflow));
      assert.ok(text.includes(base + 'official-plugins.json'));
      assert.match(text, english ? /3\.5\.0.*Offline import/i : /3\.5\.0.*离线导入/);
    }
    assert.ok(doc.includes('/releases/tag/official-plugins'));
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
    for (const spec of specs) {
      for (const key of ['name','description','entry','input','output']) {
        const field = key + (english ? 'En' : '');
        assert.ok(doc.includes(spec[field]));
        assert.throws(() => validateGuide({...spec, [field]:''}), /guide field/);
      }
      for (const p of packages([spec])) assert.ok(doc.includes('devkit plugin install ' + p.id) && doc.includes(p.filename));
    }
  }
});
