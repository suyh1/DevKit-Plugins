import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const files = readdirSync('tests').filter(name=>name.endsWith('.test.mjs')).sort();
if (!files.length) throw Error('No Node test files found');
function run(names, options = []) {
  if (names.length) execFileSync(process.execPath, ['--test', ...options, ...names.map(name=>'tests/'+name)], {stdio:'inherit'});
}

// Windows starts a real PowerShell job to exercise scheduled commands. Keep
// process-heavy suites apart, with the same assertions and runtime timeouts.
if (process.platform === 'win32') {
  const timer = 'cron-persistence.test.mjs';
  run(files.filter(name=>name===timer));
  run(files.filter(name=>name!==timer), ['--test-concurrency=2']);
} else run(files);
