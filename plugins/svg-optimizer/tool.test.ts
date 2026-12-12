import { expect, it } from 'vitest';
import { optimizeSvg } from './tool';
it('retains SVG metadata and rejects non-SVG input', async () => {
  const svg = await optimizeSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><title>示例</title><!-- note --><circle id="dot" cx="10" cy="10" r="8" fill="#ff0000"/></svg>');
  for (const token of ['id="dot"', 'viewBox', '<title>']) expect(svg).toContain(token);
  expect(svg).not.toContain('note');
  await expect(optimizeSvg('<div></div>')).rejects.toThrow();
});
