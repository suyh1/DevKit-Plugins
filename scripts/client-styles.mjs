import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';

// Only these repository-owned styles are packaged. Do not resolve arbitrary
// paths or URLs from a client stylesheet.
const includes = new Map([
  ['../../../tool-ui/TaskSurface.css', 'TaskSurface.css'],
  ['../../../tool-ui/FileReports.css', 'FileReports.css'],
  ['../../../tool-ui/TextReports.css', 'TextReports.css'],
]);

export async function clientStyles(root, id, workspace = '') {
  const base = await realpath(root);
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error('Unsupported tool stylesheet in ' + id);
  // Check both the client entry and shared files before including their bytes.
  const readStyle = async file => {
    if ((await realpath(file)) !== file) throw new Error('Unsupported tool stylesheet in ' + id);
    return readFile(file, 'utf8');
  };
  const body = await readStyle(join(base, 'plugins', id, 'client/ui.css'));
  let css = body;
  for (const match of body.matchAll(/^[ \t]*@import\s+(['"])([^'"]+)\1\s*;/gm)) {
    const name = includes.get(match[2]);
    if (!name) throw new Error('Unsupported tool stylesheet in ' + id);
    const shared = await readStyle(join(base, 'tool-ui', name));
    css = css.replace(match[0], () => shared);
  }
  if (/@import\b/i.test(css)) throw new Error('Unsupported tool stylesheet in ' + id);
  // A tool may also expose a workspace. Both clients share one ui.css
  // asset in the signed package. Retain the workspace bundle verbatim.
  return (workspace ? workspace + '\n' : '') + css.replaceAll('\r\n', '\n');
}
