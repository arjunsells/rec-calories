// Real v12i -> v13 service-worker upgrade in Chrome, on one origin: the path the owner's installed v12i phone takes.
// v12i (commit a67e8ad, read from Git) is served first and its worker installed; the synthetic populated v12i journal
// (scripts/fixtures13) is seeded; then the same port serves the working tree (v13) and the update is triggered.
// Asserts: the v13 worker activates and controls the page; 'rec-calories-shell-v13j' holds exactly the v13 SHELL with
// the v13 bytes and the v12i cache is gone; the page that opened during the deploy is wholly v12i and reloads itself once
// into a wholly v13 page (never old and new scripts together); journal entries and day totals unchanged, every
// pre-existing storage key kept with an identical value, journal fields only added, never changed or removed; no
// first-run picker (existing journal -> m1 silently); offline reload still shows Today with the data; no page errors.
// Usage: node scripts/v13-upgrade-check.cjs   (PLAYWRIGHT_MODULE, BROWSER_EXECUTABLE as for the other Chrome suites)
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), assert = require('node:assert/strict');
// Defaults so scripts/v13-run.cjs can run it on the Mac like the other v13 suites (harness13's Playwright, local Chrome).
process.env.PLAYWRIGHT_MODULE ||= '/Users/arjunsharma/chad-webkit/node_modules/playwright';
if (!process.env.BROWSER_EXECUTABLE && fs.existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')) process.env.BROWSER_EXECUTABLE = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { serve, launch, watch, shellFiles, root, MIME, CACHE } = require('./harness.cjs');
const { V12I, gitFile, fixture, dayTotals } = require('./harness13.cjs');
const OLD = 'rec-calories-shell-v12i', NOW = '2026-12-06T13:00:00+09:30';   // the fixture's last day, so Today has food
const oldCache = (String(gitFile(V12I, 'sw.js')).match(/const CACHE = '([^']+)'/) || [])[1];
assert.equal(oldCache, OLD, 'commit ' + V12I + ' is the shipped v12i worker');
assert.equal(CACHE, 'rec-calories-shell-v13j');

// One origin, one port; `source` decides which release answers (the deploy is the switch).
let source = 'v12i';
const handler = (pathname, res) => {
  const file = pathname === '/' ? 'index.html' : pathname.slice(1);
  let data = null;
  if (source === 'v12i') data = gitFile(V12I, file);
  else { const abs = path.join(root, file); if (abs.startsWith(root + path.sep)) try { data = fs.readFileSync(abs); } catch { /* 404 */ } }
  res.writeHead(data ? 200 : 404, { 'Content-Type': MIME[path.extname(file)] || (file.endsWith('.woff2') ? 'font/woff2' : 'text/plain'), 'Cache-Control': 'no-store' });
  res.end(data || 'missing');
  return true;
};
const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');

(async () => {
  const browser = await launch(), server = await serve(0, { handler });
  const PORT = server.address().port, ORIGIN = 'http://127.0.0.1:' + PORT + '/';
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    // Every document load notes which app it is, so the load sequence can be checked after the fact.
    await context.addInitScript(() => addEventListener('load', () => {
      const loads = JSON.parse(sessionStorage.getItem('qa-loads') || '[]');
      loads.push({ v13: typeof window.CHADApp === 'object', today13: !!document.getElementById('today13'), scan12: typeof window.CHADScan12, scripts: [...document.scripts].map(s => s.getAttribute('src')).filter(Boolean) });
      sessionStorage.setItem('qa-loads', JSON.stringify(loads));
    }));
    const page = await context.newPage(), errors = watch(page);
    await page.clock.install({ time: new Date(NOW) });
    const loads = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('qa-loads') || '[]'));

    // 1. The installed v12i app: worker controls the page, its shell is cached, the synthetic journal is in place.
    await page.goto(ORIGIN); await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForFunction(() => navigator.serviceWorker.controller);
    assert.equal(await page.evaluate(c => caches.has(c), OLD), true, 'v12i cached its shell');
    const fx = fixture();
    await page.evaluate(kv => { for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v); }, fx);
    await page.reload(); await page.waitForFunction(() => window.CHADUX && document.getElementById('remaining') && navigator.serviceWorker.controller);
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => typeof window.CHADApp), 'undefined', 'this really is v12i');
    const store = () => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])));
    const s0 = await store(), j0 = JSON.parse(s0['rec-calories-v1']);
    assert.equal(j0.entries.length, JSON.parse(fx['rec-calories-v1']).entries.length, 'v12i kept every fixture entry');
    assert.equal(s0['chad.profile13'], undefined, 'v12i has no profile yet');

    // 2. The deploy lands. The next launch is still the whole v12i app from the v12i cache; the v13 worker installs in the
    //    background, takes over, and that freshly opened page reloads itself once into v13.
    source = 'v13';
    await page.evaluate(() => sessionStorage.setItem('qa-loads', '[]'));
    const navs = []; page.on('framenavigated', f => { if (f === page.mainFrame()) navs.push(f.url()); });
    await page.reload();
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
    await page.waitForFunction(() => window.CHADApp && document.getElementById('today13') && document.getElementById('remaining'), null, { timeout: 30000 });
    await page.waitForFunction(async ([v13, v12i]) => (await caches.has(v13)) && !(await caches.has(v12i)), [CACHE, OLD]);
    await page.waitForTimeout(1500);                                     // room for any second reload to show itself
    const seq = await loads();
    assert.equal(navs.length, 2, 'one manual reload, then exactly one automatic reload: ' + navs.join(' '));
    assert.equal(seq.length, 2, 'two page loads after the deploy: ' + JSON.stringify(seq.map(l => l.v13)));
    assert.deepEqual([seq[0].v13, seq[0].today13], [false, false], 'the launch during the deploy is wholly v12i');
    assert.deepEqual([seq[1].v13, seq[1].today13], [true, true], 'the automatic reload is wholly v13');
    const html13 = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), scripts13 = [...html13.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]);
    const scripts12 = [...String(gitFile(V12I, 'index.html')).matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => m[1]);
    assert.deepEqual(seq[0].scripts, scripts12, 'the v12i page ran the v12i script list');
    assert.deepEqual(seq[1].scripts, scripts13, 'the v13 page ran the v13 script list');

    // 3. The v13 worker controls the page and its cache is exactly the v13 shell, byte for byte; v12i's cache is gone.
    assert.equal(await page.evaluate(() => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = e => r(e.data); navigator.serviceWorker.controller.postMessage('version', [c.port2]); })), CACHE, 'the v13 worker controls the page');
    assert.deepEqual(await page.evaluate(async () => (await caches.keys()).filter(k => k.startsWith('rec-calories-shell-'))), [CACHE], 'only the v13 shell cache is left');
    const shell = shellFiles(), cached = await page.evaluate(async c => {
      const cache = await caches.open(c), out = {};
      for (const req of await cache.keys()) { const buf = await (await cache.match(req)).arrayBuffer(); out[new URL(req.url).pathname] = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join(''); }
      return out;
    }, CACHE);
    assert.deepEqual(Object.keys(cached).sort(), shell.map(u => u.slice(1)).sort(), 'the v13 cache holds exactly the v13 SHELL (' + shell.length + ' files)');
    for (const url of shell) assert.equal(cached[url.slice(1)], sha(fs.readFileSync(path.join(root, url === './' ? 'index.html' : url))), url + ' cached with the v13 bytes');
    assert.match(await page.evaluate(() => document.querySelector('.ch-version')?.textContent || ''), /^CHAD v13\b/, 'the v13 version text');
    for (const script of scripts13) assert.equal(sha(Buffer.from(await page.evaluate(async u => [...new Uint8Array(await (await fetch(u)).arrayBuffer())], script))), sha(fs.readFileSync(path.join(root, script))), script + ' served to the page is the v13 file');

    // 4. Data: nothing lost or altered; v13 only adds. No first-run picker: the existing journal is m1, silently.
    const s1 = await store(), j1 = JSON.parse(s1['rec-calories-v1']);
    assert.equal(j1.entries.length, j0.entries.length, 'entry count unchanged');
    assert.deepEqual(j1.entries.map(e => e.id).sort(), j0.entries.map(e => e.id).sort(), 'every entry id kept');
    assert.deepEqual(dayTotals(j1), dayTotals(j0), 'day totals unchanged');
    for (const k of Object.keys(j0)) assert.deepEqual(j1[k], j0[k], 'journal field ' + k + ' unchanged');
    const journalAdded = Object.keys(j1).filter(k => !(k in j0));
    for (const k of Object.keys(s0)) if (k !== 'rec-calories-v1') assert.equal(s1[k], s0[k], k + ' kept with an identical value');
    const added = Object.keys(s1).filter(k => !(k in s0));
    assert.deepEqual(added.filter(k => !/^chad\.(profile13|crew13\.)/.test(k)), [], 'v13 adds only its documented keys: ' + added.join(', '));
    assert.equal(JSON.parse(s1['chad.profile13'] || 'null')?.memberId, 'm1', 'existing journal -> Arjunsells (m1) silently');
    assert.equal(await page.locator('#onboard13').isVisible().catch(() => false), false, 'no first-run picker on upgrade');
    assert.equal(await page.locator('#today13').isVisible(), true, 'Today shows');

    // 5. Offline: the v13 shell alone opens Today with the data.
    await context.setOffline(true); await page.reload();
    await page.waitForFunction(() => window.CHADApp && document.getElementById('today13')?.children.length && navigator.serviceWorker.controller);
    assert.equal(await page.locator('#onboard13').isVisible().catch(() => false), false, 'no picker offline either');
    assert.match(await page.locator('#today13 .t13__kcal').innerText(), /\d\s+kcal (left|over)/, 'the focal card counts today offline');
    const [today, target] = await page.evaluate(() => [CHADApp.dayKey(), CHADApp.goals(CHADApp.dayKey()).target]), t = dayTotals(j0)[today] || { kcal: 0 };
    assert.match(await page.locator('#today13 .t13__kcal').innerText(), new RegExp('^' + Math.abs(target - t.kcal).toLocaleString('en-AU') + '\\s+kcal'), 'with the v12i day total for ' + today + ' against its goal ' + target);
    assert.ok(t.n > 0, 'the fixture has food on ' + today);
    const recent = await page.locator('#recent12 [data-entry]').evaluateAll(n => n.map(b => b.dataset.entry));
    assert.ok(recent.length > 0 && recent.every(id => j0.entries.some(e => e.id === id && e.day === today)), 'Recently eaten lists the v12i food for today offline: ' + recent.join(' '));
    const s2 = await store();
    for (const k of Object.keys(s1)) assert.equal(s2[k], s1[k], k + ' unchanged by the offline open');
    for (const file of shell.filter(f => f !== './')) assert.equal(await page.evaluate(async f => (await fetch(f)).status, file), 200, file + ' offline');
    await page.locator('#daily-more summary').click(); await page.locator('[data-view=history]').click(); await page.waitForTimeout(300);
    assert.equal(await page.locator('#history').isVisible(), true, 'Progress opens offline');
    await context.setOffline(false);
    assert.deepEqual(errors, [], 'no page errors through the upgrade');
    console.log(`PASS v12i to v13 upgrade (Chrome, port ${PORT}): v12i worker + cache ${OLD} installed, ${j0.entries.length} synthetic entries seeded; deploy -> launch wholly v12i, then the v13 worker took over and the page reloaded itself exactly once into wholly v13 (script lists match each release, no mix); ${CACHE} = exact ${shell.length}-file SHELL with v13 bytes, v12i cache deleted; entries, day totals, every journal field and pre-existing key unchanged (journal added [${journalAdded.join(', ')}], storage added [${added.join(', ')}]); profile m1 silently, no picker; offline reload shows Today with the v12i totals, every shell file 200, Progress opens; no page errors.`);
    await context.close();
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error('FAIL v13 upgrade:', e.message); process.exitCode = 1; });
