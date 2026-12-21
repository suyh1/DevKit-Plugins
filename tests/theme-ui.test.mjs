import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

function luminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i);
  const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
    const v = parseInt(pair, 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a, b) {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const root = new URL('../plugins/', import.meta.url);
for (const id of readdirSync(root).filter(name => name.startsWith('theme-'))) {
  for (const mode of ['light', 'dark']) {
    test(id + ' ' + mode + ' focus, chart, disabled and selected text', () => {
      const p = JSON.parse(readFileSync(new URL(id + '/tokens/' + mode + '.json', root)));
      for (const surface of ['bg', 'surface', 'surface-raised', 'soft']) {
        for (const [key, min] of [['focus', 4.5], ['chart', 4.5], ['disabled', 3.5]]) {
          assert.ok(contrast(p[key], p[surface]) >= min, key + ' on ' + surface);
        }
      }
      assert.ok(contrast(p.text, p.selection) >= 4.5);
      assert.notEqual(p.selection, p.tint);
    });
  }
}
