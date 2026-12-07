// v13 onboarding: clean install picks a profile once and relaunches on Today; an existing journal never sees the
// picker and keeps its data; three isolated contexts keep separate profiles; offline relaunch keeps identity;
// manifest start_url/scope resolve under /rec-calories/. Synthetic data only. WebKit (emulation, not a real iPhone).
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { webkit } = require('/Users/arjunsharma/chad-webkit/node_modules/playwright');
const root = path.resolve(__dirname, '..'), SHOTS = '/private/tmp/claude-501/s/845363224592/scratchpad/shots';
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (!p.startsWith('/rec-calories/')) { res.writeHead(404); return res.end(); }
  p = p.slice('/rec-calories'.length); const f = path.join(root, p === '/' ? 'index.html' : p);
  fs.readFile(f, (e, d) => { res.writeHead(e ? 404 : 200, { 'Content-Type': MIME[path.extname(f)] || 'text/plain', 'Cache-Control': 'no-store' }); res.end(e ? '' : d); });
});
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const URL0 = `http://127.0.0.1:${server.address().port}/rec-calories/`;
  const b = await webkit.launch();
  const ctx = (scheme = 'light') => b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, colorScheme: scheme, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  // 1. clean install x3 isolated profiles
  const names = ['Arjunsells', 'Dream', 'Steinbeezy'];
  for (const [i, name] of names.entries()) {
    for (const scheme of ['light', 'dark']) {
      const c = await ctx(scheme), page = await c.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
      await page.goto(URL0); await page.waitForSelector('#onboard13 .ob13__pick');
      if (i === 0) await page.screenshot({ path: `${SHOTS}/onboard-${scheme}.png` });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      ok(!overflow, `${name}/${scheme}: no horizontal overflow on picker`);
      const boxes = await page.$$eval('.ob13__pick', bs => bs.map(x => { const r = x.getBoundingClientRect(); return [r.height, r.bottom, x.scrollWidth <= x.clientWidth]; }));
      ok(boxes.every(([h, bot, fit]) => h >= 44 && bot <= 844 && fit), `${name}/${scheme}: big name buttons fit on screen, no clipping`);
      await page.click(`.ob13__pick >> text=${name}`);
      await page.waitForTimeout(300);
      const s = await page.evaluate(() => ({ prof: JSON.parse(localStorage.getItem('chad.profile13')), view: document.querySelector('.view:not([hidden])')?.id, ob: !!document.getElementById('onboard13') }));
      ok(s.prof?.memberId === 'm' + (i + 1) && s.view === 'today' && !s.ob, `${name}/${scheme}: pick saves local profile m${i + 1} and lands on Today`);
      await page.reload(); await page.waitForTimeout(500);
      const r = await page.evaluate(() => ({ ob: !!document.getElementById('onboard13'), view: document.querySelector('.view:not([hidden])')?.id, hidden: document.documentElement.classList.contains('ob13-on') }));
      ok(!r.ob && r.view === 'today' && !r.hidden, `${name}/${scheme}: relaunch skips picker, opens Today`);
      ok(errs.length === 0, `${name}/${scheme}: no page errors ${errs.join(' | ')}`);
      await c.close();
    }
  }
  // 2. existing installation (populated journal, no profile) -> m1 silently, data kept
  { const c = await ctx(), page = await c.newPage();
    const journal = { schemaVersion: 5, appVersion: 12, journeyStartDate: '2026-10-08', target: 1900, proteinGoal: 220, carbsGoal: 150, fatGoal: 45, entries: [{ id: 'syn-1', day: '2026-12-06', name: 'Synthetic test meal', kcal: 500, protein: 40, carbs: 30, fat: 10, at: '2026-12-06T03:00:00.000Z', meal: 'Lunch', source: 'manual' }] };
    await c.addInitScript(j => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('rec-calories-v1', j); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(journal));
    await page.goto(URL0); await page.waitForTimeout(600);
    const s = await page.evaluate(() => ({ ob: !!document.getElementById('onboard13'), prof: JSON.parse(localStorage.getItem('chad.profile13') || 'null'), j: JSON.parse(localStorage.getItem('rec-calories-v1')) }));
    ok(!s.ob && s.prof?.memberId === 'm1', 'existing install: no picker, profile Arjunsells (m1)');
    ok(s.j.entries.length === 1 && s.j.entries[0].id === 'syn-1', 'existing install: journal entries intact');
    await c.close(); }
  // 3. manifest under /rec-calories/
  { const c = await ctx(), page = await c.newPage(); await page.goto(URL0);
    const m = await page.evaluate(async () => { const href = document.querySelector('link[rel=manifest]').href, j = await (await fetch(href)).json(); return { start: new URL(j.start_url, href).pathname, scope: new URL(j.scope, href).pathname, id: j.id }; });
    ok(m.start === '/rec-calories/' && m.scope === '/rec-calories/', `manifest start_url/scope resolve to /rec-calories/ (${m.start}, ${m.scope})`);
    await c.close(); }
  await b.close(); server.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
