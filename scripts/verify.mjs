import { verify } from './catalog.mjs';
const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== '--development')) throw Error('Unexpected verification mode');
await verify({ development: args[0] === '--development' });
