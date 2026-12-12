import path from 'node:path';
import { buildTool, createTool, readTool, runTool } from './index.mjs';

const [action, input, text, ...extra] = process.argv.slice(2);
const help = 'npm run plugin -- create <id> | validate <folder> | dev <folder> "text" | build <folder>';
try {
  if (!action || action === '--help') console.log(help);
  else if (!input || extra.length || (action === 'dev') !== (text !== undefined)) throw new Error(help);
  else if (action === 'create') console.log('Created', await createTool(input));
  else if (action === 'validate') console.log('Valid descriptor:', (await readTool(input)).manifest.id);
  else if (action === 'dev') console.log(await runTool(input, text));
  else if (action === 'build') {
    const { filename, sha256 } = await buildTool(input);
    console.log('Built', path.resolve(input, 'dist', filename), '\nSHA-256', sha256);
  } else throw new Error(help);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
