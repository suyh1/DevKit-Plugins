import { it, expect } from 'vitest';
import { buildPlugin } from './build.mjs';

it('ships every command once with a Chinese explanation and a shell example', async () => {
  const files = await buildPlugin();
  const { pages } = JSON.parse(files['manual.json']);
  expect(Object.keys(files)).toEqual(['manual.json']);
  expect(pages).toHaveLength(23);
  expect(new Set(pages.map(p => p.id)).size).toBe(pages.length);
  const commands = new Set();
  for (const page of pages) {
    expect(page.id).toMatch(/^linux-[a-z]+$/);
    const sections = page.body.split(/^## /m).slice(1);
    expect(sections.length).toBeGreaterThan(0);
    for (const section of sections) {
      const [command, ...lines] = section.split('\n');
      expect(commands.has(command)).toBe(false);
      commands.add(command);
      expect(lines.join('\n')).toMatch(/[\u4e00-\u9fff]/);
      expect(section).toMatch(/`{3}sh\n[^\n]+\n`{3}/);
    }
  }
  expect(commands.size).toBeGreaterThanOrEqual(424);
});
