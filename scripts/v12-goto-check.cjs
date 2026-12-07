// Go-tos (v12i): the day's tick-off list, first in the meal area. Synthetic journal; browser suites run sequentially.
const assert = require('node:assert/strict');
const { serve, launch, watch, saved, IPHONE, NOON, openMore } = require('./harness.cjs');
const key = '2026-11-24', PORT = 8117, URL = 'http://127.0.0.1:' + PORT + '/';
const SAFE = ':root{--ch-sat:59px;--ch-sab:34px;--ch-sal:6px;--ch-sar:6px}';
// v13: a blank phone first asks who it belongs to (#onboard13, the app hidden behind it). These suites are about the app,
// so the phone is already set up as m1 (a synthetic local profile; grants nothing).
// v13h ships no starter list (a blank phone hides Go-tos): the member's own list, synthetic, in v12i's shape.
const SEED = { items: [
  { id: 'my-lunch', name: '½ Coles roast chicken + steam-veg bag', when: 'Lunch · 12–1 pm', meal: 'Lunch', kcal: 650, p: 75, c: 15, f: 32 },
  { id: 'my-pregym', name: 'Banana + protein milk', when: 'Pre-gym · 2:30 pm', meal: 'Snacks', kcal: 305, p: 31, c: 50, f: 3 },
  { id: 'my-steak', name: 'Rump steak 400 g', when: 'Dinner · 7:30 pm', meal: 'Dinner', kcal: 480, p: 88, c: 2, f: 12, group: 'dinner' },
  { id: 'my-chicken', name: '½ roast chicken', when: 'Dinner · 7:30 pm', meal: 'Dinner', kcal: 600, p: 70, c: 0, f: 34, group: 'dinner' },
  { id: 'my-tuna', name: '2 tuna cans (95 g) + microwave rice 125 g', when: 'Dinner · 7:30 pm', meal: 'Dinner', kcal: 420, p: 46, c: 42, f: 6, group: 'dinner' },
  { id: 'my-dessert', name: '2 YoPRO + ½ punnet raspberries', when: 'Dessert · 8:30–9 pm', meal: 'Snacks', kcal: 215, p: 31, c: 19, f: 2 },
  { id: 'my-bed', name: 'Protein milk', when: 'Bed', meal: 'Snacks', kcal: 200, p: 30, c: 15, f: 3, under: 220 }] };
const SEEDED = list => { if (!localStorage.getItem('rec-calories-v1')) localStorage.setItem('rec-calories-v1', JSON.stringify({ schemaVersion: 5, target: 1900, proteinGoal: 220, carbsGoal: 150, fatGoal: 45, entries: [], questsV5: {}, goto12: list })); };
const PROFILE = () => { if (!localStorage.getItem('chad.profile13')) localStorage.setItem('chad.profile13', JSON.stringify({ memberId: 'm1', at: '2026-12-01T00:00:00.000Z' })); };
(async () => {
  const server = await serve(PORT), browser = await launch();
  try {
    // Layout matrix: renders first in the meal area, every row fully visible and tappable, no sideways scroll.
    for (const [width, height] of [[393, 852], [430, 932], [375, 667]]) for (const theme of ['light', 'dark']) for (const safe of [false, true]) {
      const name = `${width}x${height} ${theme}${safe ? ' safe' : ''}`;
      const context = await browser.newContext({ viewport: { width, height }, ...IPHONE, colorScheme: theme, reducedMotion: 'reduce', serviceWorkers: 'block' });
      await openMore(context); const page = await context.newPage(), errors = watch(page); await page.addInitScript(PROFILE);
      if (safe) await page.addInitScript(css => { const add = () => { const s = document.createElement('style'); s.textContent = css; document.documentElement.append(s); }; if (document.documentElement) add(); else new MutationObserver((m, o) => { if (document.documentElement) { o.disconnect(); add(); } }).observe(document, { childList: true }); }, SAFE);
      await page.addInitScript(SEEDED, SEED);
      await page.clock.install({ time: new Date(NOON) });
      await page.goto(URL);
      const order = await page.evaluate(() => ['#goto12', '#planned12', '#now', '#after-now'].map(q => document.querySelector(q)).map((e, i, a) => i === 0 || !!(a[0].compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)));
      assert.deepEqual(order, [true, true, true, true], name + ' go-tos come before Planned, Now, Later today and Quick log');
      assert.equal(await page.locator('#goto12-list [data-goto]').count(), 7, name + ' seven rows (dinner offers three)');
      assert.match(await page.locator('#goto12-sum').innerText(), /^0 of 5 done · 0 kcal · 0 g P$/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, name + ' no sideways scroll');
      const bad = await page.evaluate(({ sab }) => {
        const dock = document.querySelector('.ch-tabbar')?.getBoundingClientRect().top ?? innerHeight - sab, out = [];
        for (const b of document.querySelectorAll('#goto12-list [data-goto]')) {
          b.scrollIntoView({ block: 'center' });
          const r = b.getBoundingClientRect(), tick = b.querySelector('.ch-goto__tick').getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (r.height < 44 || r.left < 0 || r.right > innerWidth || tick.width < 44 || r.bottom > dock || !b.contains(hit)) out.push([b.dataset.goto, Math.round(r.height), Math.round(r.left), Math.round(r.right), Math.round(tick.width)]);
          const text = b.querySelector('b'); if (text.scrollWidth > text.clientWidth + 1) out.push([b.dataset.goto, 'clipped']);
        }
        scrollTo(0, 0); return out;
      }, { sab: safe ? 34 : 0 });
      assert.deepEqual(bad, [], name + ' every row at least 44 px, on screen, its own hit target');
      // WCAG AA for the row text against the card.
      const contrast = await page.evaluate(() => {
        const rgb = c => c.match(/[\d.]+/g).slice(0, 3).map(Number), lum = c => { const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
        const bg = getComputedStyle(document.getElementById('goto12')).backgroundColor, ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
        return ['#goto12-list b', '#goto12-list small', '#goto12-sum'].map(q => ratio(getComputedStyle(document.querySelector(q)).color, bg));
      });
      assert.ok(contrast.every(r => r >= 4.5), name + ' text contrast ' + contrast.map(r => r.toFixed(2)));
      assert.deepEqual(errors, []); await context.close();
      console.log('PASS go-to layout ' + name);
    }

    // Behaviour: tick logs, Undo, tap again un-ticks, pick-one dinner, bed hint, persistence, day change, migration.
    const context = await browser.newContext({ viewport: { width: 393, height: 852 }, ...IPHONE, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await openMore(context); const page = await context.newPage(), errors = watch(page); await page.addInitScript(PROFILE);
    await page.clock.install({ time: new Date(NOON) });
    await page.goto(URL);
    // A blank phone: no starter list, so the Go-tos section is hidden (v13h).
    assert.equal(await page.locator('#goto12').isVisible(), false, 'no go-tos until the member has a list');
    const old = { schemaVersion: 5, appVersion: 12, target: 1900, proteinGoal: 220, entries: [{ id: 'old-food', day: '2026-11-23', name: 'Vegetable soup', kcal: 200, protein: 12 }], questsV5: { '2026-11-23': { water: 2 } }, goto12: SEED, planned12: { '2026-11-22': [{ id: 'stale', name: 'Old plan', kcal: 300, p: 20, c: 0, f: 0, at: '2026-11-22T01:00:00.000Z' }] }, syntheticBookmark: { keep: true } };
    await page.evaluate(s => localStorage.setItem('rec-calories-v1', JSON.stringify(s)), old);
    await page.reload();
    assert.equal(await page.locator('#planned12').isVisible(), false, 'a past day\'s plan is not offered today');
    assert.deepEqual((await saved(page)).planned12, old.planned12, 'and it stays stored');
    const tap = async s => { const e = page.locator(s); await e.scrollIntoViewIfNeeded(); await e.tap(); };
    const again = () => page.waitForTimeout(450);
    const undo = async () => { await again(); await tap('#undo-toast button'); await again(); };
    const today = async () => (await saved(page)).entries.filter(e => e.day === key);
    const row = id => `#goto12 [data-goto="${id}"]`;
    // Tick lunch: one entry with the go-to's macros, filed under Lunch, in Recently eaten, counted in the hero.
    await tap(row('my-lunch'));
    let list = await today(); assert.equal(list.length, 1);
    assert.deepEqual([list[0].name, list[0].kcal, list[0].protein, list[0].carbs, list[0].fat, list[0].meal, list[0].goto], ['½ Coles roast chicken + steam-veg bag', 650, 75, 15, 32, 'Lunch', 'my-lunch']);
    assert.equal(await page.locator('#remaining').innerText(), '1,250'); assert.equal(await page.locator('#protein-left').innerText(), '145');
    // v13: the focal card (#today13) above the hero shows the same count.
    assert.equal(await page.locator('#today13').isVisible(), true); assert.match(await page.locator('#today13 .t13__kcal').innerText(), /^1,250\s+kcal left$/, 'the focal card counts the go-to');
    assert.match(await page.locator('#today13 .t13__focus').innerText(), /Protein left\s+145\s*g/i, 'and its protein');
    assert.match(await page.locator('#recent12').innerText(), /roast chicken \+ steam-veg/);
    assert.equal(await page.locator(row('my-lunch')).getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('#goto12-sum').innerText(), /^1 of 5 done · 650 kcal · 75 g P$/);
    assert.deepEqual((await saved(page)).entries.filter(e => e.day !== key), old.entries, 'history kept');
    // Undo removes it and un-ticks; Redo is the toast's next action, left alone here.
    await undo(); assert.equal((await today()).length, 0); assert.equal(await page.locator(row('my-lunch')).getAttribute('aria-pressed'), 'false');
    // A fast double tap logs once (the second tap is a slip).
    await page.locator(row('my-lunch')).tap(); await page.locator(row('my-lunch')).tap();
    assert.equal((await today()).length, 1, 'double tap logs once');
    // Tap again (later) un-ticks it, with Undo bringing it back.
    await again(); await tap(row('my-lunch')); assert.equal((await today()).length, 0);
    await undo(); assert.equal((await today()).length, 1); assert.equal(await page.locator(row('my-lunch')).getAttribute('aria-pressed'), 'true');
    // Pre-gym files under Snacks.
    await tap(row('my-pregym')); assert.equal((await today()).find(e => e.goto === 'my-pregym').meal, 'Snacks');
    // Dinner: pick one. The other two collapse; un-ticking brings them back; only one is ever logged.
    await again(); await tap(row('my-steak'));
    assert.equal(await page.locator(row('my-chicken')).count(), 0); assert.equal(await page.locator(row('my-tuna')).count(), 0);
    assert.equal((await today()).filter(e => ['my-steak', 'my-chicken', 'my-tuna'].includes(e.goto)).length, 1);
    assert.equal((await today()).find(e => e.goto === 'my-steak').meal, 'Dinner');
    await undo(); assert.equal(await page.locator(row('my-tuna')).count(), 1, 'undo restores the choice');
    await tap(row('my-tuna')); assert.deepEqual((await today()).filter(e => e.goto?.startsWith('my-') && e.meal === 'Dinner').map(e => e.goto), ['my-tuna']);
    await again(); await tap(row('my-tuna')); await again(); await tap(row('my-steak'));
    assert.deepEqual((await today()).filter(e => e.meal === 'Dinner').map(e => e.goto), ['my-steak']);
    // Bed hint follows today's protein against 220 g: lunch 75 + pre-gym 31 + steak 88 = 194 g.
    assert.equal(await page.locator('[data-goto-hint]').getAttribute('data-goto-hint'), 'have');
    assert.match(await page.locator('.ch-goto__hint').innerText(), /You’re at 194 g — have it/);
    await again(); await tap(row('my-dessert'));   // +31 = 225 g
    assert.equal(await page.locator('[data-goto-hint]').getAttribute('data-goto-hint'), 'skip');
    assert.match(await page.locator('.ch-goto__hint').innerText(), /Skip — you’re at 225 g/);
    await again(); await tap(row('my-bed'));
    assert.match(await page.locator('.ch-goto__hint').innerText(), /225 g/, 'the hint leaves out the bed milk itself');
    assert.match(await page.locator('#goto12-sum').innerText(), /^5 of 5 done · 1,850 kcal · 255 g P$/);
    // Persists across reload.
    await page.reload(); assert.match(await page.locator('#goto12-sum').innerText(), /^5 of 5 done/);
    // Edit (hold): change the bed milk's kcal; Undo puts the default back. Logged food is never changed by an edit.
    const hold = async id => { await again(); const b = page.locator(row(id)); await b.scrollIntoViewIfNeeded(); const box = await b.boundingBox(); await page.mouse.move(box.x + 30, box.y + 20); await page.mouse.down(); await page.clock.runFor(650); await page.mouse.up(); await page.locator('#goto-edit-name').waitFor(); };
    await hold('my-pregym');
    await page.locator('#goto-edit-kcal').fill('320'); await page.locator('#goto-edit-name').fill('Banana + protein shake');
    await tap('#goto-edit-save');
    let s = await saved(page); assert.equal(s.goto12.items.find(i => i.id === 'my-pregym').kcal, 320);
    assert.equal(s.entries.find(e => e.goto === 'my-pregym').kcal, 305, 'already-logged food keeps its numbers');
    assert.match(await page.locator(row('my-pregym')).innerText(), /protein shake/);
    await undo(); assert.deepEqual((await saved(page)).goto12, SEED, 'undo returns to the list as it was');
    // Move up and remove, then reset.
    await hold('my-dessert'); await tap('#goto-edit-up');
    assert.deepEqual((await saved(page)).goto12.items.map(i => i.id).slice(4, 6), ['my-dessert', 'my-tuna']);
    await hold('my-bed'); await tap('#goto-edit-remove');
    assert.equal(await page.locator(row('my-bed')).count(), 0); assert.ok((await today()).some(e => e.goto === 'my-bed'), 'removing a go-to keeps what was eaten');
    await hold('my-lunch'); await tap('#goto-edit-reset'); assert.equal((await saved(page)).goto12, undefined);
    assert.equal(await page.locator('#goto12').isVisible(), false, 'a cleared list hides the section (no starter list comes back)');
    // The member sets the list up again (synthetic).
    await page.evaluate(list => { const j = JSON.parse(localStorage.getItem('rec-calories-v1')); j.goto12 = list; localStorage.setItem('rec-calories-v1', JSON.stringify(j)); }, SEED); await page.reload();
    // Edited template goes to export and comes back through import.
    await hold('my-lunch'); await page.locator('#goto-edit-kcal').fill('640'); await tap('#goto-edit-save');
    await page.evaluate(() => CHADUX.showView('settings')); await page.locator('#data-settings').evaluate(e => { e.open = true; });
    const download = page.waitForEvent('download'); await tap('#export-backup');
    const payload = JSON.parse(require('node:fs').readFileSync(await (await download).path(), 'utf8'));
    assert.equal(payload.journal.goto12.items[0].kcal, 640);
    await page.evaluate(() => CHADUX.showView('today'));
    await hold('my-lunch'); await tap('#goto-edit-reset'); await again(); assert.equal(await page.locator('#goto12').isVisible(), false);
    await page.locator('#import-backup-file').setInputFiles({ name: 'synthetic.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(payload)) });
    await page.waitForFunction(() => CHADUX.journal().goto12?.items?.[0]?.kcal === 640);
    // A broken template is refused (nothing changed).
    const bad = { journal: { ...payload.journal, goto12: { items: [{ id: 'x', name: '', kcal: 0, p: 0 }] } } }, before = await saved(page);
    await page.locator('#import-backup-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(bad)) });
    await page.waitForTimeout(300); assert.deepEqual(await saved(page), before);
    // Next day: same list, nothing ticked; yesterday's ticks stay in history.
    await page.clock.setSystemTime(new Date('2026-11-25T12:00:00+09:30')); await page.reload();
    assert.match(await page.locator('#goto12-sum').innerText(), /^0 of 5 done · 0 kcal · 0 g P$/);
    assert.equal(await page.locator('#goto12 [aria-pressed="true"]').count(), 0);
    assert.equal((await today()).length, 5, 'yesterday keeps its five go-tos');
    assert.deepEqual((await saved(page)).syntheticBookmark, old.syntheticBookmark, 'unknown fields kept');
    assert.deepEqual(errors, []); await context.close();
    console.log('PASS go-to behaviour: tick/Undo/un-tick, slip shield, pick-one dinner, bed hint at 220 g, reload, edit/move/remove/reset, export/import, day change, migration');
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
