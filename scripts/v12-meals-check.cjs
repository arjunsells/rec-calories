// Meals and the add-food sheet in a real browser (v12; v13h: Today has no meal cards, so sections 1-2 assert their absence
// and the sheet opens from Add food). Originally: the three-meal day (no breakfast, no pre-gym meal): the lunch
// go-tos one tap each with exact macros, dinner's three options with the best fit once lunch is in, Same as yesterday (a
// tag on yesterday's card; a button for a custom meal). Then the one add-food sheet, end to end: search and entry methods,
// then recent foods and favourites (this meal's saved meals, the Quick log favourites, the foods here); search (the foods here and
// Open Food Facts, stubbed), and the three other ways, each through the nutrition card (#nutrition12, "Add to meal") and
// back: Ask AI (v12: the full-screen camera #camera12 with a synthetic canvas stream, a photo -> Analysing… -> the card;
// its Saved, Describe it and Search food; the built-in proxy address answered inside the browser; closed without a choice
// it goes straight back to the meal, and from Today it leaves no sheet open), a barcode (the scan sheet's digits,
// stubbed) and Type it (an empty card). ½ · 1 · 2 and grams − / +, remove, the running total, Undo/Redo in the
// sheet, Save as my meal (a one-tap favourite on that meal), Log (the meal, Undo in the toast), the draft across a
// reload, + Food for other food, and no AI on the device. Synthetic data only, disposable storage.
const assert = require('node:assert/strict');
const { serve, launch, watch, saved, IPHONE, openMore } = require('./harness.cjs');
const scan = require('../scan9.js');
const TOKEN = 'synthetic-token-for-tests', APP = 'http://127.0.0.1:8104', key = '2026-11-24';
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const server = await serve(8104), browser = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: 393, height: 852 }, ...IPHONE, reducedMotion: 'reduce', serviceWorkers: 'block' });
    // The "camera": a 1280 x 960 canvas stream (synthetic), so the camera's shutter takes a real frame. No device camera.
    await context.addInitScript(() => {
      const c = document.createElement('canvas'); c.width = 1280; c.height = 960; const g = c.getContext('2d');
      const draw = () => { g.fillStyle = '#6b5a48'; g.fillRect(0, 0, 1280, 960); g.fillStyle = '#f4f1ea'; g.beginPath(); g.arc(640, 480, 380, 0, 7); g.fill(); g.fillStyle = '#c98b3c'; g.fillRect(480, 360, 260, 160); };
      draw(); setInterval(draw, 100);
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => c.captureStream(15) } });
    });
    // The built-in proxy address is answered here; Open Food Facts too. Nothing leaves the machine.
    const asked = [], off = [];
    await context.route(url => url.href.startsWith(scan.DEFAULT_PROXY), async route => {
      const req = route.request(), cors = { 'Access-Control-Allow-Origin': APP, 'Access-Control-Allow-Headers': 'Content-Type, X-Chad-Token', 'Access-Control-Allow-Methods': 'GET, POST' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const json = (status, data) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(data) });
      if (req.url().endsWith('/health')) return json(200, { ok: true });
      asked.push({ token: req.headers()['x-chad-token'], body: JSON.parse(req.postData() || '{}') });
      if (req.headers()['x-chad-token'] !== TOKEN) return json(401, { error: 'unauthorized' });
      await wait(600);                                                   // long enough to see "Analysing…" in Recently eaten
      return json(200, { name: 'Synthetic steak sandwich', grams: 300, kcal: 620, protein_g: 48, carbs_g: 52, fat_g: 22, confidence: 0.8, items: [] });
    });
    const product = { code: '93000001', product_name: 'Synthetic protein yoghurt', brands: 'Synthetic Co', serving_size: '170 g', serving_quantity: 170, nutriments: { 'energy-kcal_100g': 60, proteins_100g: 9, carbohydrates_100g: 5, fat_100g: 0.5 } };
    await context.route('https://*.openfoodfacts.org/**', route => { off.push(route.request().url()); const one = route.request().url().includes('/product/'); return route.fulfill({ status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify(one ? { status: 1, product } : { products: [product] }) }); });
    await openMore(context); const page = await context.newPage(), errors = watch(page, text => /status of 401/.test(text));
    await page.clock.install({ time: new Date(key + 'T12:00:00+09:30') });
    await page.goto(APP + '/');
    // Yesterday: the go-to lunch (a card today), and a custom dinner (not a card).
    await page.evaluate(token => {
      const s = { schemaVersion: 5, journeyStartDate: '2026-10-08', target: 1900, proteinGoal: 220, carbsGoal: 150, fatGoal: 45, entries: [], questsV5: { '2026-11-23': { picks: { L: 'S', D: 'C' }, water: 4.5 } } };
      s.entries.push({ id: 'plan-2026-11-23-L', day: '2026-11-23', name: "Nando's ½ PERi chicken", kcal: 715, protein: 108, carbs: 1.1, fat: 30.8, meal: 'Lunch', source: 'plan', planSlot: 'L' });
      s.entries.push({ id: 'plan-2026-11-23-D', day: '2026-11-23', name: 'Synthetic chook bowl', kcal: 640, protein: 52, carbs: 60, fat: 18, meal: 'Dinner', source: 'custom', planSlot: 'D', parts: [{ name: 'Roast chook, skin off', amount: '200 g', kcal: 330, protein: 56, carbs: 1, fat: 11, food: 'chook' }] });
      // v13h ships no built-in favourites: one bookmarked food (synthetic) is what the camera's Saved lists.
      s.savedFoods12 = [{ id: 'sf-yopro', name: 'YoPRO Perform pouch', kcal: 120, protein: 20.1, carbs: 6.8, fat: 1.2 }];
      localStorage.setItem('rec-calories-v1', JSON.stringify(s)); localStorage.setItem('chad.aiProxyToken', token);
    }, TOKEN);
    await page.reload();
    const tap = async locator => { await locator.scrollIntoViewIfNeeded(); await locator.tap(); };
    const again = async locator => { await page.waitForTimeout(450); await tap(locator); };
    const undo = () => tap(page.locator('#undo-toast button'));
    const inSheet = () => tap(page.locator('#builder-undo .ch-toast__action'));                    // the sheet's own Undo / Redo
    const day = async (k = key) => (await saved(page)).questsV5?.[k] || {};
    const total = () => page.locator('#builder-total .ch-bld__kcal b').innerText();
    const items = () => page.locator('#builder-items [data-item]').evaluateAll(n => n.map(li => li.dataset.item));
    const taps = async act => { await page.evaluate(() => { if (!window.qaCounting) { window.qaCounting = true; document.addEventListener('click', () => window.qaTaps++, true); } window.qaTaps = 0; }); await act(); return page.evaluate(() => window.qaTaps); };
    // v12: the nutrition card (photo, words, barcode, typed in) and the camera.
    const card = (state = 'ready') => page.waitForFunction(s => { const d = document.getElementById('nutrition12'); return d.open && d.dataset.state === s && (s !== 'ready' || !!document.getElementById('n12-kcal')); }, state, { timeout: 15000 });
    const camera = async () => { await tap(page.locator('#builder-ask-go')); await page.waitForFunction(() => document.getElementById('camera12').open && document.getElementById('camera12-video').videoWidth > 0); };
    const addToMeal = async () => { assert.match(await page.locator('#n12-done').innerText(), /^Add to meal$/i, 'the card adds to the meal being built'); await tap(page.locator('#n12-done')); await page.locator('#builder-sheet').waitFor({ state: 'visible' }); assert.equal(await page.locator('#nutrition12').isVisible(), false, 'back in the sheet'); };

    // 1-2. v13e+/h: Today has no meal cards, Same as yesterday, Later today or Custom meal buttons (the go-to list and
    //      Add food replace them). The plan keeps its three meals, empty; nothing names breakfast or pre-gym.
    assert.deepEqual(await page.evaluate(() => CHADPlan.map(s => s.name)), ['Lunch', 'Dinner', 'Snack']);
    assert.doesNotMatch(await page.locator('#today').evaluate(e => { const c = e.cloneNode(true); c.querySelector('#goto12')?.remove(); return c.textContent; }), /breakfast|pre-gym/i);
    assert.equal(await page.locator('#now').isVisible(), false, 'no Now card');
    assert.equal(await page.locator('[data-again], [data-custom], #later-toggle, #now .ch-opt').count(), 0, 'no meal cards, Same as yesterday or Custom buttons');
    let j, e;
    await page.clock.setFixedTime(new Date(key + 'T19:00:00+09:30')); await page.reload();

    // 3. Add food (v13: the one way into the sheet), recent first.
    await again(page.locator('#daily-add-food'));
    assert.equal(await page.locator('#builder-sheet').isVisible(), true); assert.equal(await page.locator('#builder-title').innerText(), 'Add food');
    assert.equal(await page.locator('#builder-slots, #builder-name, #builder-ask').count(), 0, 'fewer steps: no meal switch, no name field, no AI text box in the sheet');
    assert.equal(await total(), '0'); assert.equal(await page.locator('#builder-log').isDisabled(), true); assert.equal(await page.locator('#builder-save').isDisabled(), true);
    const order = await page.evaluate(() => [...document.querySelectorAll('#builder-body > h3')].map(h => h.textContent));
    assert.deepEqual(order, ['Search', 'More ways', 'Recent', 'Favourites'], 'search and entry methods visible above the growing food lists');
    assert.deepEqual(await page.locator('#builder-recent [data-food]').evaluateAll(n => n.map(b => b.dataset.food)), ['chook'], 'the roast chook from yesterday’s custom dinner is recent');
    assert.deepEqual((await page.locator('#builder-chips [data-food]').evaluateAll(n => n.map(b => b.dataset.food))).slice(0, 2), ['yopro-pouch', 'gochi-noodle'], 'favourites: the Quick log two first');
    assert.equal(await page.locator('#builder-chips [data-food=chook]').count(), 0, 'never the same food twice');
    // Grams: a tap adds 200 g of roast chook; + and − step 50 g; Undo and Redo in the sheet.
    await tap(page.locator('#builder-recent [data-food=chook]')); assert.deepEqual(await items(), ['chook']); assert.equal(await total(), '330');
    assert.match(await page.locator('#builder-undo').innerText(), /Added Roast chook, skin off[\s\S]*Undo/);
    await tap(page.locator('#builder-items [data-item=chook] .ch-bld__step').last()); assert.equal(await total(), '413'); assert.match(await page.locator('#builder-items [data-item=chook]').innerText(), /250 g/);
    await inSheet(); assert.equal(await total(), '330', 'Undo in the sheet'); await inSheet(); assert.equal(await total(), '413', 'Redo in the sheet');
    await tap(page.locator('#builder-items [data-item=chook] .ch-bld__step').first()); assert.equal(await total(), '330');
    // Portions: YoPRO as ½ · 1 · 2; remove and Undo.
    await tap(page.locator('#builder-chips [data-food=potatoes]')); await tap(page.locator('#builder-chips [data-food=yopro]'));
    assert.deepEqual(await items(), ['chook', 'potatoes', 'yopro']); assert.equal(await total(), '646');
    const yo = page.locator('#builder-items [data-item=yopro]');
    assert.equal(await yo.locator('.ch-bld__q[aria-pressed=true]').innerText(), '1');
    await tap(yo.locator('.ch-bld__q', { hasText: '2' })); assert.equal(await total(), '737'); assert.match(await yo.innerText(), /2 × 1 pot/);
    await tap(yo.locator('.ch-bld__q', { hasText: '½' })); assert.equal(await total(), '601');
    await tap(yo.locator('.ch-bld__x')); assert.deepEqual(await items(), ['chook', 'potatoes']); assert.equal(await total(), '555');
    await inSheet(); assert.deepEqual(await items(), ['chook', 'potatoes', 'yopro'], 'a removed item comes back with Undo'); await inSheet(); assert.equal(await total(), '555');
    assert.match(await page.locator('#builder-total').innerText(), /555[\s\S]*kcal[\s\S]*P\s*62[\s\S]*C\s*48[\s\S]*F\s*11[\s\S]*2 items/, 'the running total, kcal and P/C/F');
    // Search: the foods here at once, then Open Food Facts after a pause (one request).
    await page.locator('#builder-search').fill('yoghurt');
    assert.ok(await page.locator('#builder-results [data-result=local]').count() >= 1, 'the foods here first');
    await page.clock.runFor(500); await page.locator('#builder-results [data-result=off]').first().waitFor({ timeout: 10000 }); assert.equal(off.filter(u => u.includes('search')).length, 1, 'one request per pause');
    await tap(page.locator('#builder-results [data-result=off]').first()); assert.equal(await total(), '657', '+ 170 g of the synthetic yoghurt (102 kcal)');
    assert.match(await page.locator('#builder-items').innerText(), /Synthetic Co Synthetic protein yoghurt[\s\S]*170 g/);
    // Ask AI (v12): the full-screen camera (one sheet at a time) -> the shutter takes a photo -> "Analysing…" in Recently
    // eaten -> the nutrition card opens by itself with "Add to meal" (the v11 confirm sheet and its meal field are gone:
    // the meal is already chosen) -> half a serving -> back in the sheet with the item.
    await camera(); assert.equal(await page.locator('#builder-sheet').isVisible(), false, 'one sheet at a time');
    assert.equal(await page.locator('#camera12-title').textContent(), 'Scan food'); assert.equal(await page.locator('[data-mode12=food]').getAttribute('aria-pressed'), 'true');
    for (const id of ['camera12-search', 'camera12-saved', 'camera12-describe']) assert.equal(await page.locator('#' + id).isVisible(), true, id + ': the other ways on the same screen');
    await tap(page.locator('#camera12-shutter'));
    await page.waitForFunction(() => !document.getElementById('camera12').open && /Analysing/.test(document.querySelector('#recent12 .ch-food.is-pending')?.textContent || ''));
    await card();
    assert.equal(asked.length, 1); assert.equal(asked[0].token, TOKEN); assert.match(asked[0].body.image, /^data:image\/jpeg;base64,/, 'the photo goes to the built-in address'); assert.equal(asked[0].body.text, '', 'a plain photo, no words');
    assert.equal(await page.locator('#nutrition12-title').textContent(), 'Nutrition'); assert.equal(await page.locator('#confirm-sheet').isVisible(), false);
    assert.equal(await page.locator('#nutrition12 select').count(), 0, 'no meal to pick: the meal is already chosen');
    assert.equal(await page.locator('#n12-name').inputValue(), 'Synthetic steak sandwich'); assert.equal(await page.locator('#n12-kcal').inputValue(), '620');
    assert.equal(await page.locator('#nutrition12 .ch-nut__photo img').count(), 1, 'the photo is on the card');
    await tap(page.locator('#n12-less')); assert.equal(await page.locator('#n12-servings').textContent(), '0.5'); assert.equal(await page.locator('#n12-kcal').inputValue(), '310', 'the card still scales: half a serving (150 of 300 g)');
    await addToMeal();
    assert.equal(await total(), '967'); assert.match(await page.locator('#builder-items').innerText(), /Synthetic steak sandwich[\s\S]*150 g/);
    assert.equal(await page.locator('#recent12 .ch-food.is-draft').count(), 0, 'added to the meal: no draft left in Recently eaten');
    assert.equal((await saved(page)).entries.some(x => x.name === 'Synthetic steak sandwich'), false, 'added to the meal, never logged on its own');
    // Closed without a photo, a lookup or a search, the camera goes straight back to the sheet with the meal: its ×,
    // Escape, and its own Saved and Describe it sheets closed without a choice (Escape). Nothing reopens it here.
    const backInSheet = async how => { await page.waitForFunction(() => document.getElementById('builder-sheet').open && document.querySelectorAll('dialog[open]').length === 1, null, { timeout: 2000 }); assert.equal(await total(), '967', how + ': back in the sheet, the meal intact'); };
    const sheetOf = async (id, title) => { await tap(page.locator('#' + id)); await page.waitForFunction(t => document.getElementById('detail-sheet').open && document.getElementById('detail-title').textContent === t && !document.getElementById('camera12').open, title); };
    await camera(); await tap(page.locator('#camera12-close')); await backInSheet('the camera’s ×');
    await camera(); await page.keyboard.press('Escape'); await backInSheet('Escape on the camera');
    await camera(); await sheetOf('camera12-saved', 'Saved foods'); await page.keyboard.press('Escape'); await backInSheet('Saved, closed without a choice');
    await camera(); await sheetOf('camera12-describe', 'Describe it'); await page.locator('#describe12').waitFor(); await page.keyboard.press('Escape'); await backInSheet('Describe it, closed without words');
    // A choice in Saved opens the card instead ("Add to meal"), and back with it.
    await camera(); await sheetOf('camera12-saved', 'Saved foods'); await tap(page.locator('#detail-sheet').getByRole('button', { name: /^YoPRO Perform pouch, 120 kcal/ }));
    await card(); assert.equal(await page.locator('#n12-name').inputValue(), 'YoPRO Perform pouch'); await addToMeal(); assert.equal(await total(), '1,087');
    await tap(page.locator('#builder-items .ch-bld__x').last()); assert.equal(await total(), '967');
    // Opened on its own (v13: Coach's Ask AI makes the same CHADScan12.open('food') call; the dock's + is hidden) there is
    // no meal to go back to: closing leaves no sheet open. The meal waits.
    await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    const fromToday = async () => { await page.waitForTimeout(450); await page.evaluate(() => CHADScan12.open('food')); await page.waitForFunction(() => document.getElementById('camera12').open); };
    const noSheet = async how => { await page.waitForTimeout(300); assert.equal(await page.evaluate(() => document.querySelectorAll('dialog[open]').length), 0, how + ' from Today: no sheet left open'); };
    await fromToday(); await tap(page.locator('#camera12-close')); await noSheet('the camera’s ×');
    await fromToday(); await page.keyboard.press('Escape'); await noSheet('Escape on the camera');
    await fromToday(); await sheetOf('camera12-saved', 'Saved foods'); await page.keyboard.press('Escape'); await noSheet('Saved, closed without a choice');
    await fromToday(); await sheetOf('camera12-describe', 'Describe it'); await page.locator('#describe12').waitFor(); await page.keyboard.press('Escape'); await noSheet('Describe it, closed without words');
    await again(page.locator('#daily-add-food')); assert.equal(await total(), '967', 'the meal waits in its sheet');
    // The camera's Search food goes back to the sheet; its Describe it (words, no photo) opens the card, and closing the
    // card without adding goes back to the sheet too, the meal intact.
    await camera(); await tap(page.locator('#camera12-search')); await page.locator('#builder-sheet').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#camera12').isVisible(), false); assert.equal(await total(), '967', 'Search food: back to the meal');
    await camera(); await tap(page.locator('#camera12-describe')); await page.locator('#describe12').fill('another one'); await tap(page.locator('#describe12-go'));
    await card(); assert.equal(asked.length, 2); assert.equal(asked[1].body.text, 'another one'); assert.equal(asked[1].body.image, null, 'words only');
    assert.match(await page.locator('#n12-done').innerText(), /^Add to meal$/i);
    await tap(page.locator('#nutrition12-close')); await page.locator('#builder-sheet').waitFor({ state: 'visible' }); assert.equal(await total(), '967', 'closed the card: back to the meal');
    // A barcode: the scan sheet's digits (Open Food Facts stubbed), then the same card, Add to meal.
    await tap(page.locator('#builder-barcode')); await page.locator('#scan-sheet').waitFor({ state: 'visible' }); assert.equal(await page.locator('#scan').getAttribute('data-mode'), 'barcode');
    await page.locator('#barcode').fill('93000001'); await tap(page.locator('#barcode-form button')); await card();
    assert.equal(await page.locator('#scan-sheet').isVisible(), false, 'one sheet at a time'); assert.equal(await page.locator('#n12-kcal').inputValue(), '102');
    await addToMeal(); assert.equal(await total(), '1,069');
    await tap(page.locator('#builder-items .ch-bld__x').last()); assert.equal(await total(), '967');
    // Type it in: the card, calories empty, with the search words as the name.
    await page.locator('#builder-search').fill('Synthetic gravy'); await tap(page.locator('#builder-type')); await card();
    assert.equal(await page.locator('#n12-name').inputValue(), 'Synthetic gravy'); assert.equal(await page.locator('#n12-kcal').inputValue(), '', 'Type it: the calories start empty');
    await page.locator('#n12-kcal').fill('60'); await page.locator('#n12-carbs').fill('8'); await addToMeal();
    assert.equal(await total(), '1,027'); assert.match(await page.locator('#builder-items').innerText(), /Synthetic gravy[\s\S]*1 serving/);
    await tap(page.locator('#builder-items .ch-bld__x').last()); assert.equal(await total(), '967');
    // Save is for a meal slot, and v13 has none on Today: Add food never offers it.
    assert.equal(await page.locator('#builder-save').isVisible(), false, 'no Save in Add food');
    // Log: one entry with what is in it, under the meal of the moment (Dinner at 7 pm); Undo and Redo in the toast.
    assert.match(await page.locator('#builder-log').innerText(), /^Log[\s\S]*967 kcal/);
    await tap(page.locator('#builder-log')); assert.equal(await page.locator('#builder-sheet').isVisible(), false);
    j = await saved(page); e = j.entries.filter(x => x.day === key).at(-1);
    assert.equal(e.name, 'Roast chook + Microwave baby potatoes + more', 'a name made of whole names'); assert.equal(Math.round(e.kcal), 967); assert.equal(e.source, 'custom'); assert.equal(e.parts.length, 4);
    assert.equal(e.meal, 'Dinner'); assert.equal(e.planSlot, undefined, 'other food, never a meal slot');
    const logged = async () => (await saved(page)).entries.some(x => x.id === e.id);
    await undo(); assert.equal(await logged(), false, 'Undo'); await undo(); assert.equal(await logged(), true, 'Redo');
    assert.equal(await page.evaluate(() => localStorage.getItem('chad.builder')), null, 'a logged meal leaves no draft');

    // 4. The draft survives closing the sheet and a reload; Log empties it.
    await again(page.locator('#daily-add-food')); assert.equal(await page.locator('#builder-title').innerText(), 'Add food');
    await tap(page.locator('#builder-chips [data-food=yopro-pouch]')); await tap(page.locator('#builder-sheet [data-close=builder-sheet]'));
    await page.reload(); await tap(page.locator('#daily-add-food')); assert.deepEqual(await items(), ['yopro-pouch'], 'the draft is kept on this device');
    await tap(page.locator('#builder-log')); assert.equal(await page.evaluate(() => localStorage.getItem('chad.builder')), null);
    // One food is logged as itself (other food: no meal slot, no Save; v13h has no Quick log to count it).
    await again(page.locator('#daily-add-food')); assert.equal(await page.locator('#builder-save').isVisible(), false, 'Save is for meals');
    await tap(page.locator('#builder-chips [data-food=gochi-noodle]')); assert.match(await page.locator('#builder-log').innerText(), /^Log[\s\S]*225 kcal/);
    await tap(page.locator('#builder-log')); e = (await saved(page)).entries.at(-1);
    assert.deepEqual([e.name, e.kcal, e.protein, e.carbs, e.fat, e.planSlot], ['Gochi noodle meal', 225, 31.8, 25.2, 2.6, undefined]); assert.equal(await page.locator('#quick').count(), 0, 'no Quick log');
    await undo(); assert.equal((await saved(page)).entries.some(x => x.id === e.id), false);
    // Without AI on this device (no token): Ask AI -> the camera -> Describe it. The card says so honestly and points to
    // AI settings; nothing is sent; Search food takes the words back to the sheet, where Type it uses them as the name.
    await page.evaluate(() => localStorage.removeItem('chad.aiProxyToken')); await page.reload();
    const sent = asked.length;
    await tap(page.locator('#daily-add-food')); await camera();
    await tap(page.locator('#camera12-describe')); await page.locator('#describe12').fill('Synthetic lasagne'); await tap(page.locator('#describe12-go'));
    await card('error');
    assert.match(await page.locator('#nutrition12-body').textContent(), /Food estimate unavailable[\s\S]*Advanced › paste setup link/);
    assert.equal(await page.locator('#n12-setup').isVisible(), true, 'Advanced available after actual rejection'); assert.equal(asked.length, sent + 1, 'attempted without token');
    assert.equal(asked.at(-1).token, undefined);
    await tap(page.locator('#n12-search')); await page.locator('#builder-sheet').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#builder-title').innerText(), 'Add food'); assert.equal(await page.locator('#builder-search').inputValue(), 'Synthetic lasagne', 'the words go along');
    await tap(page.locator('#builder-type')); await card(); assert.equal(await page.locator('#n12-name').inputValue(), 'Synthetic lasagne', 'and on to Type it');
    await tap(page.locator('#nutrition12-close')); await page.locator('#builder-sheet').waitFor({ state: 'visible' }); await tap(page.locator('#builder-chips [data-food=eggs]')); assert.equal(await total(), '144');
    assert.deepEqual(errors, []);
    await context.close();
    console.log('PASS v12 meals + the add-food sheet (v13h): no meal cards, Same as yesterday or Custom buttons on Today (the plan keeps Lunch / Dinner / Snack, empty); Add food in order Search -> More ways -> Recent -> Favourites, recent from yesterday’s custom dinner, grams − / + and ½ · 1 · 2, remove, running total, Undo/Redo in the sheet; search (foods here + Open Food Facts, one request); Ask AI = the camera: a photo -> Analysing… -> the nutrition card -> ½ serving -> Add to meal -> back in the sheet; closed without a choice straight back to the meal, opened on its own no sheet left open; a Saved bookmark, Search food and Describe it from the camera; barcode digits and Type it into the same card; no Save in Add food; Log as other food under the meal of the moment (Undo/Redo); the draft across a reload; one food logged as itself (no Quick log); no AI: an honest card with Advanced, the words go to Search and Type it.');
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
