import { collectBaseline } from './fleet-baseline.mjs';

const input = JSON.parse(Buffer.from(process.argv[2], 'base64url').toString('utf8'));
console.log(JSON.stringify(await collectBaseline(input)));
