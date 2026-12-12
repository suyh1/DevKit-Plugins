import test from 'node:test';
import assert from 'node:assert/strict';
import { descriptors, validateGuide } from '../scripts/descriptors.mjs';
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
