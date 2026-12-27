import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { articleLayout, locateCommand, manualCommands } from './knowledge-markdown';

it('keeps every packaged heading, anchor and example in its original section', () => {
  const root = new URL('../../linux-manual/chapters/', import.meta.url);
  const files = readdirSync(root).filter(file => file.endsWith('.md'));
  expect(files).toHaveLength(23);
  for (const file of files) {
    const body = readFileSync(new URL(file, root), 'utf8');
    const original = articleLayout(body);
    const sections = manualCommands(body);
    expect(sections.map(({ key }) => key)).toEqual(original.headings.map(({ key }) => key));
    expect(sections.map(s => s.html).join('')).toEqual(original.html);
    if (file !== 'search.md') continue;
    expect(sections).toHaveLength(14);
    expect(sections.slice(0,5).map(s=>s.title)).toEqual(['find','fd','locate','which','whereis']);
    expect(sections[0].html.match(/<pre>/g)).toHaveLength(5);
    expect(sections[3].html.match(/<pre>/g)).toHaveLength(2);
    expect(locateCommand(sections, undefined, sections[4].line-1)).toBe(3);
    expect(locateCommand(sections, sections[0].key, sections[4].line)).toBe(0);
  }
});

it('ignores lookalike headings inside fenced examples, including a duplicate title and unsafe markup', () => {
  const sections=manualCommands('## echo\n\n```sh\n## echo\n<img src=x>\n```\n\n## echo\n');
  expect(sections).toHaveLength(2);
  expect(sections[0].key).not.toBe(sections[1].key);
  expect(sections[0].html).not.toContain('<img');
  expect(locateCommand(sections, sections[1].key)).toBe(1);
  expect(locateCommand(sections, 'removed')).toBe(0);
});
