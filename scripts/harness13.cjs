// v13 QA plumbing for Mac WebKit (Playwright outside the repo, at /Users/arjunsharma/chad-webkit). Static server that can
// swap the served tree (working tree, or any Git commit read with `git show`), an iPhone 390x844 context, error watcher,
// storage seeding before load, and fake time. Synthetic data only.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), { execFileSync } = require('node:child_process');
const PW = process.env.PLAYWRIGHT_MODULE || '/Users/arjunsharma/chad-webkit/node_modules/playwright';
const { webkit } = require(PW);
const root = path.resolve(__dirname, '..');
const OUT = process.env.QA_OUT || '/private/tmp/claude-501/s/845363224592/scratchpad/v13-qa';
const V12I = 'a67e8ad';
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.md': 'text/markdown', '.txt': 'text/plain', '.json': 'application/json' };
const gitCache = new Map();
function gitFile(commit, file) {
  const k = commit + ':' + file;
  if (!gitCache.has(k)) { try { gitCache.set(k, execFileSync('git', ['show', k], { cwd: root, maxBuffer: 16 << 20, stdio: ['ignore', 'pipe', 'ignore'] })); } catch { gitCache.set(k, null); } }
  return gitCache.get(k);
}
// serve(port): returns server with .source = 'tree' | '<commit>' (switch at runtime to swap the served app).
function serve(port, source = 'tree') {
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname), file = pathname === '/' ? 'index.html' : pathname.slice(1);
    let data = null;
    if (server.source === 'tree') { const abs = path.join(root, file); if (abs.startsWith(root)) try { data = fs.readFileSync(abs); } catch { } }
    else data = gitFile(server.source, file);
    if (data && server.transform) data = server.transform(file, data) || data;
    res.writeHead(data ? 200 : 404, { 'Content-Type': MIME[path.extname(file)] || 'text/plain', 'Cache-Control': 'no-store' });
    res.end(data || 'missing');
  });
  server.source = source;
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve(server)));
}
const freePort = () => new Promise(r => { const s = http.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const launch = () => webkit.launch({ headless: true });
const IPHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' };
// WebKit on macOS may reject isMobile: fall back to the same viewport without it (records which mode was used).
async function context(browser, { colorScheme = 'light', reducedMotion = 'reduce', serviceWorkers = 'block', ...rest } = {}) {
  try { const c = await browser.newContext({ ...IPHONE, colorScheme, reducedMotion, serviceWorkers, ...rest }); c.mode = 'webkit-emulated-iphone'; return c; }
  catch { const { isMobile, ...plain } = IPHONE; const c = await browser.newContext({ ...plain, colorScheme, reducedMotion, serviceWorkers, ...rest }); c.mode = 'webkit-viewport-no-isMobile'; return c; }
}
function watch(page, ignore = t => /Failed to load resource|net::ERR|WebSocket|favicon/.test(t)) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !ignore(m.text())) errors.push(m.text()); });
  return errors;
}
// Seed localStorage once per context (sessionStorage guard keeps reloads from re-seeding).
const seed = (ctx, kv) => ctx.addInitScript(kv => { if (!sessionStorage.getItem('qa-seeded')) { sessionStorage.setItem('qa-seeded', '1'); for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, v); } }, kv);
// Fake time: page.clock (Playwright >= 1.45) else a Date override.
async function fakeTime(target, iso) {
  if (target.clock?.install) { await target.clock.install({ time: new Date(iso) }); return 'clock'; }
  await target.addInitScript(t => { const R = Date, off = t - R.now(); globalThis.Date = class extends R { constructor(...a) { super(...(a.length ? a : [R.now() + off])); } static now() { return R.now() + off; } }; }, Date.parse(iso));
  return 'date-override';
}
const fixture = () => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures13/populated-v12i.json'), 'utf8'));
const storage = page => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])));
const journal = page => page.evaluate(() => JSON.parse(localStorage.getItem('rec-calories-v1')));
const dayTotals = j => { const t = {}; for (const e of j.entries) { const d = t[e.day] ||= { kcal: 0, protein: 0, carbs: 0, fat: 0, n: 0 }; d.kcal += e.kcal; d.protein += e.protein; d.carbs += e.carbs || 0; d.fat += e.fat || 0; d.n++; } return t; };
const cacheName = src => (String(src).match(/const CACHE = '([^']+)'/) || [])[1];
const shot = (page, name) => { fs.mkdirSync(OUT, { recursive: true }); return page.screenshot({ path: path.join(OUT, name + '.png') }); };
// v13h ships no starter go-tos (a food log starts with what you add). Suites that need a go-to list seed this synthetic
// personal one: the same shape and numbers as the retired v12i list, under new ids, so gotoItems keeps every item.
const GOTO = { items: [
  { id: 'qa-lunch', name: '½ roast chicken + steam-veg bag', when: 'Lunch · 12–1 pm', meal: 'Lunch', kcal: 650, p: 75, c: 15, f: 32 },
  { id: 'qa-pregym', name: 'Banana + protein milk', when: 'Pre-gym · 2:30 pm', meal: 'Snacks', kcal: 305, p: 31, c: 50, f: 3 },
  { id: 'qa-steak', name: 'Rump steak 400 g', when: 'Dinner · 7:30 pm', meal: 'Dinner', kcal: 480, p: 88, c: 2, f: 12, group: 'dinner' },
  { id: 'qa-chicken', name: '½ roast chicken', when: 'Dinner · 7:30 pm', meal: 'Dinner', kcal: 600, p: 70, c: 0, f: 34, group: 'dinner' },
  { id: 'qa-tuna', name: '2 tuna cans (95 g) + microwave rice 125 g', when: 'Dinner · 7:30 pm', meal: 'Dinner', kcal: 420, p: 46, c: 42, f: 6, group: 'dinner' },
  { id: 'qa-dessert', name: '2 YoPRO + ½ punnet raspberries', when: 'Dessert · 8:30–9 pm', meal: 'Snacks', kcal: 215, p: 31, c: 19, f: 2 },
  { id: 'qa-bed', name: 'Protein milk', when: 'Bed', meal: 'Snacks', kcal: 200, p: 30, c: 15, f: 3, under: 220 }
] };
module.exports = { GOTO, root, OUT, V12I, MIME, serve, freePort, launch, context, watch, seed, fakeTime, fixture, storage, journal, dayTotals, cacheName, gitFile, shot, NOW: '2026-12-07T12:00:00+09:30' };
