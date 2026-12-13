import { readFile } from 'node:fs/promises';

export async function mermaidFiles() {
  const root = new URL('../../node_modules/mermaid/', import.meta.url);
  const load = name => readFile(new URL(name, root));
  const { version } = JSON.parse(await load('package.json'));
  return { version, files: { 'mermaid.min.js': await load('dist/mermaid.min.js'), LICENSE: await load('LICENSE') } };
}

export async function buildPlugin() { return (await mermaidFiles()).files; }

export const requiredFiles = () => ['mermaid.min.js','LICENSE'];
