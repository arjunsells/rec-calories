// Runs every scripts/v13-*-check.cjs suite (only *-check: tools such as v13-shell.cjs rewrite files and must not run here) one after another, each with its own timeout, and prints a
// PASS/FAIL table. Usage: node scripts/v13-run.cjs [filter]   env: V13_SUITE_TIMEOUT ms (default 180000).
const fs = require('node:fs'), path = require('node:path'), { spawn } = require('node:child_process');
const LIMIT = +process.env.V13_SUITE_TIMEOUT || 180000, filter = process.argv[2] || '';
const suites = fs.readdirSync(__dirname).filter(f => /^v13-.+-check\.cjs$/.test(f) && f.includes(filter)).sort();
const run = file => new Promise(resolve => {
  const started = Date.now(), child = spawn(process.execPath, [path.join(__dirname, file)], { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; child.stdout.on('data', d => out += d); child.stderr.on('data', d => out += d);
  const timer = setTimeout(() => { out += '\nTIMEOUT after ' + LIMIT + ' ms'; child.kill('SIGKILL'); }, LIMIT);
  child.on('close', code => { clearTimeout(timer); resolve({ file, ok: code === 0, secs: ((Date.now() - started) / 1000).toFixed(1), out: out.trim() }); });
});
(async () => {
  const rows = [];
  for (const f of suites) { const r = await run(f); rows.push(r); console.log(`\n== ${f} (${r.secs}s) ==\n${r.out}`); }
  console.log('\nRESULT  SECS   SUITE');
  for (const r of rows) console.log(`${r.ok ? 'PASS  ' : 'FAIL  '}  ${r.secs.padStart(5)}  ${r.file}  ${(r.out.split('\n').filter(l => /PASS|FAIL/.test(l)).pop() || '').slice(0, 160)}`);
  const failed = rows.filter(r => !r.ok).length;
  console.log(`\n${rows.length - failed}/${rows.length} suites passed`);
  process.exit(failed ? 1 : 0);
})();
