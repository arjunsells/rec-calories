// Storage full: with the populated synthetic journal loaded, localStorage is filled to quota with filler keys, then a
// food is logged (through CHADApp.change, and by tapping a go-to row when one is on screen). Asserts: change returns
// false, the app shows the storage-full message, the saved journal is byte-identical, the on-screen state is not ahead
// of storage, no page error; after freeing space a log saves normally. Mac WebKit 390x844, synthetic data only.
const assert = require('node:assert/strict');
const H = require('./harness13.cjs');
(async () => {
  const port = await H.freePort(), server = await H.serve(port), browser = await H.launch();
  try {
    const ctx = await H.context(browser);
    await H.seed(ctx, H.fixture());
    const page = await ctx.newPage(), errors = H.watch(page);
    await H.fakeTime(page, H.NOW);
    await page.goto('http://127.0.0.1:' + port + '/'); await page.waitForFunction(() => window.CHADApp && document.getElementById('remaining'));
    await page.waitForTimeout(400);
    // Meal logging + Undo with room to spare: tap the first go-to row (UI), the entry saves, Undo on the toast restores.
    let undoNote = 'no go-to row on screen: UI log + Undo not tested';
    const first = page.locator('#goto12 [data-goto]').first();
    if (await first.count() && await first.isVisible()) {
      const j0 = await page.evaluate(() => localStorage.getItem('rec-calories-v1'));
      await first.scrollIntoViewIfNeeded(); await first.tap(); await page.waitForTimeout(250);
      const j1 = await page.evaluate(() => localStorage.getItem('rec-calories-v1'));
      assert.notEqual(j1, j0, 'tapping a go-to saves a change');
      const undo = page.locator('#undo-toast .ch-toast__action');
      await undo.waitFor({ state: 'visible', timeout: 3000 }); await page.waitForTimeout(450); await H.shot(page, 'undo-toast'); await undo.tap(); await page.waitForTimeout(300);
      assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('rec-calories-v1'))).entries, JSON.parse(j0).entries, 'Undo restores the entries');
      undoNote = 'go-to tap logged ' + (JSON.parse(j1).entries.length - JSON.parse(j0).entries.length) + ' entry change, Undo restored';
      await page.waitForTimeout(500);
    }
    // Open once with room so any first-open writes happen, then fill.
    const filled = await page.evaluate(() => {
      let n = 0;
      for (let size = 1 << 20; size >= 16; size >>= 1) { const chunk = 'x'.repeat(size); for (;;) { try { localStorage.setItem('qa-filler-' + n, chunk); n++; } catch { break; } } }
      return n;
    });
    const before = await page.evaluate(() => localStorage.getItem('rec-calories-v1')), count = JSON.parse(before).entries.length;
    const ok = await page.evaluate(() => { const A = window.CHADApp, e = { id: A.newId(), day: A.selectedKey(), name: 'Synthetic quota snack', kcal: 300, protein: 25, carbs: 30, fat: 8, at: new Date().toISOString(), meal: A.defaultMeal(), source: 'manual' }; return A.change({ label: 'Logged', kind: 'on', forward: s => ({ ...s, entries: [...s.entries, e] }), backward: s => ({ ...s, entries: s.entries.filter(x => x.id !== e.id) }) }); });
    await page.waitForTimeout(300);
    const text = await page.evaluate(() => document.body.innerText);
    assert.equal(ok, false, 'change() reports the failed save');
    assert.match(text, /Storage may be full|Could not save/i, 'storage-full message shown');
    assert.equal(await page.evaluate(() => localStorage.getItem('rec-calories-v1')), before, 'saved journal unchanged');
    assert.equal(await page.evaluate(() => CHADApp.state().entries.length), count, 'in-memory state not ahead of storage');
    let tapped = false;
    const row = page.locator('#goto12 [data-goto]').first();
    if (await row.count() && await row.isVisible()) { await row.tap(); tapped = true; await page.waitForTimeout(300); assert.equal(await page.evaluate(() => localStorage.getItem('rec-calories-v1')), before, 'go-to tap while full: journal unchanged'); }
    await H.shot(page, 'storage-full-message');
    // Free space: logging works again.
    await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('qa-filler-')).forEach(k => localStorage.removeItem(k)));
    const ok2 = await page.evaluate(() => { const A = window.CHADApp, e = { id: A.newId(), day: A.selectedKey(), name: 'Synthetic after-quota snack', kcal: 200, protein: 20, carbs: 10, fat: 5, at: new Date().toISOString(), meal: A.defaultMeal(), source: 'manual' }; return A.change({ label: 'Logged', kind: 'on', forward: s => ({ ...s, entries: [...s.entries, e] }), backward: s => ({ ...s, entries: s.entries.filter(x => x.id !== e.id) }) }); });
    assert.notEqual(ok2, false, 'saves again once space is free');
    assert.equal((await H.journal(page)).entries.length, count + 1);
    assert.deepEqual(errors, [], 'no page errors');
    console.log(`PASS v13 storage (${ctx.mode}): ${filled} filler keys to quota; log refused with the storage-full message, journal byte-identical (${count} entries), state not ahead${tapped ? ', go-to tap also refused' : ''}; saves again after space freed. Undo: ${undoNote}.`);
    await ctx.close();
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error('FAIL v13 storage:', e.message); process.exit(1); });
