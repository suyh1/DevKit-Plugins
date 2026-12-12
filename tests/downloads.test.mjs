import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseNotes } from '../scripts/downloads.mjs';

test('one bilingual section per category with a download per target', () => {
  const notes = releaseNotes(['Linux x64','Linux ARM64'].map(targetName => ({
    category: 'runtime', categoryName: '运行时与驱动', categoryEn: 'Runtimes and drivers',
    name: '远程托管（' + targetName + '）', nameEn: 'SSH', targetName, filename: 'node.devkit-plugin', url: 'https://example.org/node'
  })));
  assert.equal(notes.match(/### /g).length, 2);
  assert.equal(notes.match(/Linux ARM64/g).length, 2);
  assert.equal(notes.match(/node.devkit-plugin/g).length, 4);
});
