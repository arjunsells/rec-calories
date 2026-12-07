// CHAD v13 Mirror check (WebKit, iPhone 390x844, light and dark). Synthetic canvas images only.
// Asserts: bright sharp > dark blurry, same photo same score, replace recalculates, withdraw removes,
// fewer than two entries shows "Waiting for a challenger", ties are joint, and no image ever leaves the page.
// Run: node scripts/v13-mirror-check.cjs   (PLAYWRIGHT_MODULE may point at another playwright install)
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const { webkit } = require(process.env.PLAYWRIGHT_MODULE || '/Users/arjunsharma/chad-webkit/node_modules/playwright');
const root = path.resolve(__dirname, '..');
const SHOTS = process.env.MIRROR_SHOTS || '/private/tmp/claude-501/s/845363224592/scratchpad/shots';
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };

function serve() {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname), file = path.join(root, p === '/' ? 'index.html' : p);
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (e, d) => { res.writeHead(e ? 404 : 200, { 'Content-Type': MIME[path.extname(file)] || 'text/plain', 'Cache-Control': 'no-store' }); res.end(e ? 'missing' : d); });
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)));
}

// A fake crew backend. It keeps only what putPhoto receives, so the test sees exactly what would sync.
const FAKE_CREW = () => {
  try { localStorage.setItem('chad.profile13', JSON.stringify({ memberId: 'm1', at: '2026-12-01T00:00:00Z' })); } catch (e) {}
  const photos = [], puts = [];
  const api = {
    me: () => 'm1',
    board: () => ({ me: 'm1', members: [{ id: 'm1', name: 'Arjunsells' }, { id: 'm2', name: 'Dream' }, { id: 'm3', name: 'Steinbeezy' }], photos }),
    putPhoto: (day, p) => { puts.push({ day, p: JSON.parse(JSON.stringify(p)) }); }
  };
  window.__mirror = { photos, puts };
  Object.defineProperty(window, 'CHADCrew13', { configurable: true, get: () => api, set: () => {} });
  try { navigator.serviceWorker && Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: undefined }); } catch (e) {}
};

const IMAGES = () => {
  const make = bright => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d');
    if (bright) {
      g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, 640, 480);
      const cols = ['#f2c14e', '#2d9cdb', '#eb5757', '#27ae60', '#ffffff', '#222222'];
      for (let y = 0; y < 480; y += 20) for (let x = 0; x < 640; x += 20) { g.fillStyle = cols[((x / 20) + (y / 20) * 3) % cols.length]; g.fillRect(x, y, 20, 20); }
    } else {
      g.fillStyle = '#121212'; g.fillRect(0, 0, 640, 480); g.filter = 'blur(24px)';
      g.fillStyle = '#262626'; g.beginPath(); g.arc(320, 240, 120, 0, 7); g.fill();
    }
    return c.toDataURL('image/png').split(',')[1];
  };
  return { bright: make(true), dark: make(false) };
};

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await serve(), base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await webkit.launch();
  const results = [];
  const ok = (name, fn) => { try { fn(); results.push('PASS ' + name); } catch (e) { results.push('FAIL ' + name + ': ' + e.message); } };
  try {
    for (const theme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: theme, reducedMotion: 'reduce' });
      const page = await context.newPage(), pageErrors = [], leaks = [];
      page.on('pageerror', e => pageErrors.push(e.message));
      await context.route('**/*', route => {
        const req = route.request(), body = req.postDataBuffer();
        const isImg = body && (body.length > 4096 || body.includes(Buffer.from([0x89, 0x50, 0x4e, 0x47])) || /data:image|base64/i.test(body.toString('latin1')));
        if (req.method() !== 'GET' || isImg) leaks.push(req.method() + ' ' + req.url() + ' ' + (body ? body.length : 0));
        if (!req.url().startsWith(base) && !/^(blob|data):/.test(req.url())) return route.abort();
        route.continue();
      });
      await page.addInitScript(FAKE_CREW);
      await page.goto(base); await page.waitForFunction(() => window.CHADMirror13);
      await page.evaluate(() => { const v = document.getElementById('crew'); if (window.CHADApp && CHADApp.showView) CHADApp.showView('crew'); else { document.querySelectorAll('.view').forEach(s => s.hidden = true); v.hidden = false; } return CHADMirror13.refresh(); });
      await page.waitForSelector('#mirror13 [data-mirror-act="take"]');
      const imgs = await page.evaluate(IMAGES);
      const buf = { bright: Buffer.from(imgs.bright, 'base64'), dark: Buffer.from(imgs.dark, 'base64') };
      const day = await page.evaluate(() => CHADMirror13.day());
      const score = k => page.evaluate(async b64 => { const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); return CHADMirror13.scoreFile(new File([bin], 'x.png', { type: 'image/png' })); }, imgs[k]);
      const line = () => page.locator('#mirror13 .mr13__line').innerText();

      const b1 = await score('bright'), b2 = await score('bright'), d1 = await score('dark');
      ok(theme + ' bright scores above dark (' + b1.score + ' > ' + d1.score + ')', () => assert.ok(b1.score > d1.score));
      ok(theme + ' same photo same score', () => assert.deepEqual(b1, b2));
      ok(theme + ' score in 0-100 and parts 0-25', () => { for (const s of [b1, d1]) { assert.ok(s.score >= 0 && s.score <= 100); for (const v of Object.values(s.parts)) assert.ok(v >= 0 && v <= 25); assert.equal(s.method, 'craft-1'); } });
      const before = await line();
      ok(theme + ' waiting before any entry', () => assert.match(before, /Waiting for a challenger/));

      // Enter the bright shot alone: still waiting (fewer than two entries).
      await page.setInputFiles('#mirror13-file', { name: 'mirror.png', mimeType: 'image/png', buffer: buf.bright });
      await page.waitForSelector('#mirror13 [data-mirror-act="replace"]');
      const alone = await line();
      ok(theme + ' one entry still waiting', () => assert.match(alone, /Waiting for a challenger/));
      let puts = await page.evaluate(() => window.__mirror.puts);
      ok(theme + ' sync sends score only', () => { const last = puts.at(-1); assert.equal(last.day, day); assert.equal(last.p.status, 'entered'); assert.equal(last.p.score, b1.score); assert.deepEqual(Object.keys(last.p).sort(), ['category', 'method', 'score', 'status']); });
      const stored = await page.evaluate(d => new Promise(r => { const q = indexedDB.open('chad-mirror13'); q.onsuccess = () => { const g = q.result.transaction('photos').objectStore('photos').get(d); g.onsuccess = () => r(g.result ? { score: g.result.score, blob: g.result.bytes instanceof ArrayBuffer && g.result.bytes.byteLength > 0 } : null); }; }), day);
      ok(theme + ' IndexedDB holds the photo and score', () => { assert.equal(stored.score, b1.score); assert.equal(stored.blob, true); });

      // A challenger with a lower score: Arjunsells wins with a caption naming him.
      await page.evaluate(([d, s]) => { window.__mirror.photos.push({ memberId: 'm3', day: d, status: 'entered', score: s, method: 'craft-1', category: 'contrast' }); CHADMirror13.render(); }, [day, b1.score - 5]);
      const win1 = await line();
      ok(theme + ' winner caption uses display name', () => assert.match(win1, /Arjunsells/));
      const thumbOk = await page.evaluate(() => { const i = document.querySelector('#mirror13 .mr13__thumb'); return !!i && i.complete && i.naturalWidth > 0; });
      ok(theme + ' own thumbnail shows from this phone', () => assert.equal(thumbOk, true));
      await page.screenshot({ path: path.join(SHOTS, 'mirror-' + theme + '-winner.png') });
      await page.locator('#mirror13').screenshot({ path: path.join(SHOTS, 'mirror-' + theme + '-strip.png') });

      // Replace with the dark shot: score drops, Steinbeezy now wins.
      await page.setInputFiles('#mirror13-file', { name: 'mirror2.png', mimeType: 'image/png', buffer: buf.dark });
      await page.waitForFunction(s => /Your shot (\d+)/.test(document.querySelector('#mirror13 .mr13__mine')?.textContent || '') && document.querySelector('#mirror13 .mr13__mine').textContent.includes(String(s)), d1.score);
      const win2 = await line();
      ok(theme + ' replace recalculates winner', () => assert.match(win2, /Steinbeezy/));
      puts = await page.evaluate(() => window.__mirror.puts);
      ok(theme + ' replace syncs new score', () => assert.equal(puts.at(-1).p.score, d1.score));

      // Tie: joint winners.
      await page.evaluate(s => { window.__mirror.photos[0].score = s; CHADMirror13.render(); }, d1.score);
      const tie = await line();
      ok(theme + ' ties are joint winners', () => assert.match(tie, /Joint winners: .*Steinbeezy.*Arjunsells|Joint winners: .*Arjunsells.*Steinbeezy/));

      // Withdraw: entry and photo removed, back to waiting.
      await page.click('#mirror13 [data-mirror-act="withdraw"]');
      await page.waitForSelector('#mirror13 [data-mirror-act="take"]');
      const after = await line();
      ok(theme + ' withdraw returns to waiting', () => assert.match(after, /Waiting for a challenger/));
      const gone = await page.evaluate(d => new Promise(r => { const q = indexedDB.open('chad-mirror13'); q.onsuccess = () => { const g = q.result.transaction('photos').objectStore('photos').get(d); g.onsuccess = () => r(g.result == null); }; }), day);
      puts = await page.evaluate(() => window.__mirror.puts);
      ok(theme + ' withdraw deletes photo and syncs withdrawn', () => { assert.equal(gone, true); assert.equal(puts.at(-1).p.status, 'withdrawn'); });
      await page.screenshot({ path: path.join(SHOTS, 'mirror-' + theme + '-waiting.png') });

      // Design: no sideways scroll, targets >= 44 px, never labelled AI.
      const design = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > innerWidth,
        small: [...document.querySelectorAll('#mirror13 button')].filter(b => { const r = b.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map(b => b.textContent),
        text: document.getElementById('mirror13').innerText
      }));
      ok(theme + ' no sideways scroll', () => assert.equal(design.overflow, false));
      ok(theme + ' tap targets 44px+', () => assert.deepEqual(design.small, []));
      ok(theme + ' never says AI', () => assert.doesNotMatch(design.text, /\bAI\b/));
      ok(theme + ' Shot score label', () => assert.match(design.text, /Shot score · light, sharpness, colour\. Measured on your phone\./));
      ok(theme + ' no image or non-GET request left the page', () => assert.deepEqual(leaks, []));
      ok(theme + ' no mirror13 page errors', () => assert.deepEqual(pageErrors.filter(e => /mirror/i.test(e)), []));
      await context.close();
    }
    // Smoke: the real crew13.js (no backend, not joined) still lets you enter locally and shows waiting.
    {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
      const page = await context.newPage(), pageErrors = [];
      page.on('pageerror', e => pageErrors.push(e.message));
      await page.addInitScript(() => localStorage.setItem('chad.profile13', JSON.stringify({ memberId: 'm1', at: '2026-12-01T00:00:00Z' })));
      await page.goto(base); await page.waitForFunction(() => window.CHADMirror13 && window.CHADApp);
      await page.evaluate(() => CHADApp.showView('crew'));
      await page.waitForSelector('#mirror13 [data-mirror-act="take"]');
      const png = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, 32, 64); return c.toDataURL().split(',')[1]; });
      await page.setInputFiles('#mirror13-file', { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
      await page.waitForSelector('#mirror13 [data-mirror-act="replace"]');
      const t = await page.locator('#mirror13 .mr13__line').innerText();
      ok('real crew13 local entry waits for a challenger', () => assert.match(t, /Waiting for a challenger/));
      ok('real crew13 no mirror errors', () => assert.deepEqual(pageErrors.filter(e => /mirror/i.test(e)), []));
      await context.close();
    }
  } finally { await browser.close(); server.close(); }
  console.log(results.join('\n'));
  const fails = results.filter(r => r.startsWith('FAIL'));
  console.log(fails.length ? fails.length + ' FAILED' : 'ALL PASS (' + results.length + ')');
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
