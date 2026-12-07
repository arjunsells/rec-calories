// Offline + service-worker upgrade, Mac WebKit 390x844, synthetic data. Sub-checks (each reported, all must pass):
//  upgrade  v12i (Git a67e8ad, cache rec-calories-shell-v12i) installs and is populated with the fixture; the served tree
//           switches to v13; after reload the v13 worker's CACHE (read from the served sw.js) exists, the old one is
//           deleted, and every entry id survives.
//  shell    every local file index.html references (src/href) is in the v13 cache (missing = offline breakage).
//  offline  context offline, reload: Today renders from the cache and a food log saves offline (and Undo-able change).
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const H = require('./harness13.cjs');
// Every local file the page needs offline: index.html src/href (./...) plus url(./...) inside the linked local CSS.
function localRefs() {
  const html = fs.readFileSync(path.join(H.root, 'index.html'), 'utf8'), refs = [...html.matchAll(/(?:src|href)="(\.\/[^"#?]+)"/g)].map(m => m[1]);
  for (const css of refs.filter(r => r.endsWith('.css'))) { let t = ''; try { t = fs.readFileSync(path.join(H.root, css), 'utf8'); } catch { } for (const m of t.matchAll(/url\(["']?(\.\/[^"')#?]+)/g)) refs.push(m[1]); }
  return [...new Set(refs)];
}
(async () => {
  const port = await H.freePort(), server = await H.serve(port, H.V12I), browser = await H.launch(), ORIGIN = 'http://127.0.0.1:' + port + '/';
  const results = [], check = async (name, fn) => { try { const note = await fn(); results.push(['PASS', name, note || '']); } catch (e) { results.push(['FAIL', name, e.message]); } };
  try {
    const ctx = await H.context(browser, { serviceWorkers: 'allow' }), fx = H.fixture();
    await H.seed(ctx, fx);
    const page = await ctx.newPage(), errors = H.watch(page);
    // V13_SIMULATE_SW=1: serve the tree's sw.js with CACHE bumped and SHELL extended by index.html's local refs, to
    // validate this suite (and preview the integration change) before sw.js is bumped for real.
    let swText = fs.readFileSync(path.join(H.root, 'sw.js'), 'utf8');
    if (process.env.V13_SIMULATE_SW) {
      const refs = localRefs();
      swText = swText.replace(/const CACHE = '[^']+'/, "const CACHE = 'rec-calories-shell-v13-sim'").replace(/^const SHELL = \[(.+)\];$/m, (all, list) => { const have = [...list.matchAll(/'([^']+)'/g)].map(m => m[1]); return 'const SHELL = ' + JSON.stringify([...have, ...refs.filter(r => !have.includes(r))]).replace(/"/g, "'") + ';'; });
      server.transform = (file, data) => (server.source === 'tree' && file === 'sw.js' ? Buffer.from(swText) : data);
    }
    const OLD = H.cacheName(H.gitFile(H.V12I, 'sw.js')), NEW = H.cacheName(swText);
    const ready = () => page.evaluate(async () => { await navigator.serviceWorker.ready; return !!navigator.serviceWorker.controller; });
    const ids0 = JSON.parse(fx['rec-calories-v1']).entries.map(e => e.id).sort();
    await check('v12i worker installs', async () => {
      await page.goto(ORIGIN); await page.waitForFunction(() => window.CHADUX && document.getElementById('remaining'));
      if (!(await ready())) { await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }); }
      const keys = await page.evaluate(() => caches.keys()); assert(keys.includes(OLD), OLD + ' present (have ' + keys + ')'); return OLD;
    });
    server.source = 'tree';
    await check('upgrade to v13 cache', async () => {
      assert.notEqual(NEW, OLD, 'sw.js CACHE must be bumped (still ' + OLD + ')');
      await page.reload();
      await page.waitForFunction(([n, o]) => caches.keys().then(k => k.includes(n) && !k.includes(o)), [NEW, OLD], { timeout: 20000, polling: 250 }).catch(() => {});
      await page.reload(); await page.waitForFunction(() => window.CHADApp && document.getElementById('remaining'), null, { timeout: 20000 });
      const keys = await page.evaluate(() => caches.keys());
      assert(keys.includes(NEW), NEW + ' present (have ' + keys + ')'); assert(!keys.includes(OLD), OLD + ' deleted (have ' + keys + ')');
      assert.deepEqual((await H.journal(page)).entries.map(e => e.id).sort(), ids0, 'data intact after upgrade');
      return OLD + ' -> ' + NEW + ', ' + ids0.length + ' entries intact';
    });
    await check('shell covers index.html assets', async () => {
      const refs = localRefs().map(r => '/' + r.slice(2));
      const cached = await page.evaluate(async n => (await (await caches.open(n)).keys()).map(r => new URL(r.url).pathname), NEW);
      const missing = [...new Set(refs)].filter(f => !cached.includes(f));
      assert.deepEqual(missing, [], 'missing from ' + NEW + ' SHELL: ' + missing.join(', '));
      return refs.length + ' refs cached';
    });
    await check('offline reload + log', async () => {
      await ctx.setOffline(true);
      await page.reload(); await page.waitForFunction(() => window.CHADApp && document.getElementById('remaining'), null, { timeout: 15000 });
      assert(await page.evaluate(() => !document.getElementById('today').hidden), 'Today visible offline');
      const n = (await H.journal(page)).entries.length;
      const ok = await page.evaluate(() => { const A = CHADApp, e = { id: A.newId(), day: A.selectedKey(), name: 'Synthetic offline snack', kcal: 210, protein: 18, carbs: 20, fat: 6, at: new Date().toISOString(), meal: A.defaultMeal(), source: 'manual' }; return A.change({ label: 'Logged', kind: 'on', forward: s => ({ ...s, entries: [...s.entries, e] }), backward: s => ({ ...s, entries: s.entries.filter(x => x.id !== e.id) }) }); });
      assert.notEqual(ok, false, 'log saved offline'); assert.equal((await H.journal(page)).entries.length, n + 1);
      await H.shot(page, 'offline-today'); await ctx.setOffline(false);
      return 'Today rendered from cache; entries ' + n + ' -> ' + (n + 1);
    });
    if (errors.length) results.push(['WARN', 'page errors', errors.slice(0, 3).join(' | ')]);
    await ctx.close();
  } finally { await browser.close(); server.close(); }
  for (const r of results) console.log(r.join('  '));
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log((failed ? 'FAIL' : 'PASS') + ' v13 offline: ' + (results.length - failed) + '/' + results.length + ' sub-checks');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('FAIL v13 offline:', e.message); process.exit(1); });
