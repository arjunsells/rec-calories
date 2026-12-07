'use strict';
// v13b Coach check (Mac WebKit, iPhone 390x844, port 8178, fake clock). Synthetic data only. Records EVERY request.
// node scripts/v13-coach-check.cjs
// The coach's only network path is CHADCrew13.coach() (signed Crew request). Here the Crew Worker is a page.route mock
// on https://crew-mock.test: nothing leaves this machine, nothing is deployed.
const path = require('node:path'), fs = require('node:fs');
const H = require('./harness13.cjs');
const SHOTS = process.env.COACH_SHOTS || '/private/tmp/claude-501/s/845363224592/scratchpad/coach-shots';
const PORT = +process.env.COACH_PORT || 8178, MOCK = 'https://crew-mock.test';
const TODAY = '2026-12-07', NOW = TODAY + 'T12:00:00+09:30';                       // a Monday, midday Darwin
const results = [];
const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass, info }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' · ' + String(info).slice(0, 240) : '')); };
const shift = (key, n) => { const d = new Date(key + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const YDAY = shift(TODAY, -1), TOMORROW = shift(TODAY, 1), FRIDAY = '2026-12-11';
const LOCAL_ONLY = /^I can.t answer that on this phone/;
const OFF = 'Online answers aren’t switched on yet. Logging, plans and questions about your own data still work here.';
const OFFLINE = 'You’re offline. I can still log food, change plans and answer from your own data.';

function journal() {
  const entries = [];
  for (let i = 2; i <= 6; i++) { const day = shift(TODAY, -i); entries.push({ id: 'syn-' + i, day, name: 'Test meal', kcal: 1700, protein: i % 2 ? 230 : 150, carbs: 120, fat: 40, at: day + 'T03:00:00.000Z', meal: 'Lunch', source: 'manual' }); }
  entries.push({ id: 'syn-y1', day: YDAY, name: 'Chicken wrap', kcal: 520, protein: 41, carbs: 48, fat: 16, at: YDAY + 'T03:00:00.000Z', meal: 'Lunch', source: 'manual' });
  entries.push({ id: 'syn-y2', day: YDAY, name: 'Greek yoghurt', kcal: 180, protein: 18, carbs: 12, fat: 5, at: YDAY + 'T09:00:00.000Z', meal: 'Snacks', source: 'manual' });
  entries.push({ id: 'syn-shake', day: TODAY, name: 'Protein shake', kcal: 222, protein: 34.2, carbs: 17.4, fat: 1.8, at: TODAY + 'T00:30:00.000Z', meal: 'Lunch', source: 'manual' });
  entries.push({ id: 'syn-toast', day: TODAY, name: 'Wholemeal toast', kcal: 95, protein: 4.5, carbs: 16, fat: 1.2, at: TODAY + 'T00:35:00.000Z', meal: 'Lunch', source: 'manual' });
  const ex = shift(TODAY, -3);
  return {
    schemaVersion: 5, journeyStartDate: '2026-10-08', phaseMode: 'custom', customGoals: [2500, 220, 250, 70], target: 2500, proteinGoal: 220, carbsGoal: 250, fatGoal: 70, entries,
    goto12: H.GOTO,   // v13: no built-in starter go-tos, so seed the synthetic qa-* list
    savedFoods12: [{ id: 'sf-egg', name: 'Boiled egg', kcal: 78, protein: 6.5, carbs: 0.6, fat: 5.3, grams: null }, { id: 'sf-rice', name: 'Microwave rice', kcal: 200, protein: 4, carbs: 42, fat: 1.5, grams: 125 }],
    weights13: { [shift(TODAY, -9)]: 91.0, [shift(TODAY, -8)]: 90.8, [shift(TODAY, -2)]: 90.4, [YDAY]: 90.0 },   // synthetic
    questsV5: { [ex]: { workout: { id: 'upper', start: Date.parse(ex + 'T07:30:00Z'), end: Date.parse(ex + 'T08:30:00Z'), sets: [{ x: 'Bench press', kg: 80, reps: 6, at: Date.parse(ex + 'T07:40:00Z') }, { x: 'Bench press', kg: 75, reps: 8, at: Date.parse(ex + 'T07:45:00Z') }] } } },
    plan13: { phases: [
      { id: 'ph-reset', kind: 'maintain', name: 'Reset', from: '2026-11-30', review: '2026-12-13', targets: [2700, 200, 320, 70] },
      { id: 'ph-bulk', kind: 'bulk', name: 'Bulk', from: '2026-12-14', review: '2027-05-02', targets: [3000, 200, 370, 80] }] }
  };
}

const reqLog = [];                                                    // every request, every context
async function open(browser, { scheme = 'light', member = 'm1', endpoint = '', crew = null, coach = null, j = journal(), extra = {} } = {}) {
  const ctx = await H.context(browser, { colorScheme: scheme });
  await H.fakeTime(ctx, NOW);
  if (endpoint) await ctx.addInitScript(e => { window.CHAD_CREW_ENDPOINT = e; }, endpoint);
  const kv = { 'rec-calories-v1': JSON.stringify(j), 'chad.profile13': JSON.stringify({ memberId: member, at: TODAY + 'T00:00:00.000Z' }), ...extra };
  if (crew) kv['chad.crew13.me'] = JSON.stringify(crew);
  await H.seed(ctx, kv);
  const tag = member + '/' + scheme + (endpoint ? '/online' : '');
  ctx.on('request', r => reqLog.push({ tag, url: r.url(), method: r.method(), headers: r.headers(), body: r.postData() }));
  if (coach) await ctx.route(MOCK + '/**', route => coach(route));
  const page = await ctx.newPage(), errors = H.watch(page);
  await page.goto('http://127.0.0.1:' + PORT + '/');
  await page.waitForSelector('#today13 .t13__big', { timeout: 15000 });
  await page.waitForSelector('#open-coach', { timeout: 5000 });
  return { ctx, page, errors };
}
const openCoach = async page => { await page.click('#open-coach'); await page.waitForSelector('#coach13[open]'); await page.waitForTimeout(120); };
const send = async (page, text, wait = 160) => { await page.fill('#coach13-input', text); await page.click('#coach13-send'); await page.waitForTimeout(wait); };
const lastCoach = page => page.evaluate(() => [...document.querySelectorAll('#coach13-log .c13__msg--coach .c13__text')].at(-1)?.textContent || '');
const tap = async (page, label) => { await page.locator('#coach13-log .c13__msg--coach').last().getByRole('button', { name: label, exact: true }).click(); await page.waitForTimeout(160); };
const focalP = page => page.$eval('#today13 .t13__big', e => Number(e.textContent.replace(/[^\d.]/g, '')));
const goals = (page, day) => page.evaluate(d => CHADApp.goals(d), day);
const yellow = page => page.evaluate(() => {
  const isY = n => { const c = getComputedStyle(n).backgroundColor; return /rgba?\(252, 228, 36/.test(c); };
  const vis = n => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(n).visibility !== 'hidden'; };
  const d = document.getElementById('coach13');
  const inside = d && d.open ? [...d.querySelectorAll('*')].filter(n => vis(n) && isY(n)).map(n => n.id || n.className) : [];
  return { inside, sendH: d && d.open ? Math.round(document.getElementById('coach13-send').getBoundingClientRect().height) : 0, entry: isY(document.getElementById('open-coach')) };
});
const overflow = page => page.evaluate(() => {
  const d = document.getElementById('coach13'), de = document.documentElement;
  const wide = d && d.open ? [...d.querySelectorAll('*')].filter(n => { const r = n.getBoundingClientRect(); return r.width && (r.right > innerWidth + 0.5 || r.left < -0.5); }).map(n => n.id || n.className).slice(0, 5) : [];
  return { page: de.scrollWidth <= de.clientWidth, dialog: !d || !d.open || d.scrollWidth <= d.clientWidth, wide };
});

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await H.serve(PORT), browser = await H.launch();
  const allErrors = [];
  try {
    /* ================= A: m1, light, no Crew endpoint (AI off) ================= */
    let { ctx, page, errors } = await open(browser, {});
    allErrors.push(['A', errors]);
    ok('context mode', true, ctx.mode);
    // v13h: Coach is the fourth dock tab (labelled "Coach"), no longer an icon beside Settings
    const entryBtn = await page.evaluate(() => { const b = document.getElementById('open-coach'), r = b.getBoundingClientRect(); return { name: b.getAttribute('aria-label') || b.textContent.trim(), dock: !!b.closest('.ch-tabbar'), last: b.parentElement.lastElementChild === b, w: Math.round(r.width), h: Math.round(r.height), row: !!document.getElementById('settings-coach') }; });
    ok('Coach is the last dock tab (>= 44x44, named Coach) + Settings row', entryBtn.name === 'Coach' && entryBtn.dock && entryBtn.last && entryBtn.w >= 44 && entryBtn.h >= 44 && entryBtn.row, JSON.stringify(entryBtn));
    await page.screenshot({ path: path.join(SHOTS, 'today-entry-light-390.png') });
    await openCoach(page);
    const sheet = await page.evaluate(() => { const d = document.getElementById('coach13'), log = document.getElementById('coach13-log'), inp = document.getElementById('coach13-input'); return { modal: d.matches(':modal'), labelled: d.getAttribute('aria-labelledby'), log: log.getAttribute('role') + '/' + log.getAttribute('aria-live'), font: getComputedStyle(inp).fontSize, chips: [...document.querySelectorAll('#coach13-chips .c13__chip')].map(c => c.textContent), ai: document.getElementById('coach13-ai').checked, note: document.getElementById('coach13-privacy').textContent, full: Math.round(d.getBoundingClientRect().height) }; });
    ok('chat sheet: modal dialog, role=log aria-live=polite, 16px textarea, full height', sheet.modal && sheet.labelled === 'coach13-title' && sheet.log === 'log/polite' && sheet.font === '16px' && sheet.full >= 800, JSON.stringify(sheet));
    ok('suggestion chips present; online answers available by default', sheet.chips.join('|') === 'Eat next?|My week|Gym today|Add my numbers' && sheet.ai && /Coach is included with Crew/.test(sheet.note), JSON.stringify(sheet.chips));
    const y1 = await yellow(page);
    ok('one yellow in the coach (Send, 48px); entry button quiet', y1.inside.length === 1 && y1.inside[0] === 'coach13-send' && y1.sendH === 48 && !y1.entry, JSON.stringify(y1));

    // (1) log food: exact numbers, focal card drops by the exact grams, chat Undo reverts.
    let p0 = await focalP(page), j0 = await H.journal(page);
    await send(page, 'I ate 2 boiled eggs');
    let j1 = await H.journal(page), added = j1.entries.filter(e => !j0.entries.some(b => b.id === e.id));
    ok('"I ate 2 boiled eggs" logs one entry with exact numbers', added.length === 1 && added[0].kcal === 156 && added[0].protein === 13 && added[0].day === TODAY && added[0].source === 'coach' && /Boiled egg/.test(added[0].name), JSON.stringify(added));
    let p1 = await focalP(page);
    ok('focal PROTEIN LEFT drops by exactly 13 g', Math.abs((p0 - p1) - 13) < 0.001, p0 + ' -> ' + p1);
    let line = await lastCoach(page);
    ok('result line states the new Today numbers', /Logged 2 × Boiled egg \(156 kcal, 13 g protein\)/.test(line) && line.includes('Today: ' + p1 + ' g protein left'), line);
    await tap(page, 'Undo');
    let j2 = await H.journal(page);
    ok('chat Undo removes it and the card reverts', JSON.stringify(j2.entries) === JSON.stringify(j0.entries) && await focalP(page) === p0, await focalP(page));
    ok('Undo answer restates Today', /^Undone\. Today: /.test(await lastCoach(page)));

    // multi-food + typed unknown food
    await send(page, 'I had 2 eggs and a shake');
    j1 = await H.journal(page); added = j1.entries.filter(e => !j2.entries.some(b => b.id === e.id));
    ok('"2 eggs and a shake" logs two known foods in one step', added.length === 2 && added.some(e => /egg/i.test(e.name)) && added.some(e => /shake/i.test(e.name)), added.map(e => e.name + ':' + e.kcal).join(', '));
    await tap(page, 'Undo');
    await send(page, 'I ate a mystery bar');
    line = await lastCoach(page);
    j1 = await H.journal(page);
    ok('unknown food: asks for kcal + protein, logs nothing', /I don.t know “Mystery bar” yet/.test(line) && j1.entries.length === j0.entries.length, line);
    await send(page, '250 kcal 20 g protein');
    j1 = await H.journal(page); added = j1.entries.filter(e => !j0.entries.some(b => b.id === e.id));
    ok('typed kcal + protein logs exactly that', added.length === 1 && added[0].name === 'Mystery bar' && added[0].kcal === 250 && added[0].protein === 20, JSON.stringify(added));
    await tap(page, 'Undo');

    // ambiguous amount
    j0 = await H.journal(page);
    await send(page, 'I had some rice');
    line = await lastCoach(page);
    j1 = await H.journal(page);
    ok('"I had some rice" asks how much and logs nothing yet', /^How much Microwave rice\?/.test(line) && j1.entries.length === j0.entries.length, line);
    await tap(page, '125 g');
    j1 = await H.journal(page); added = j1.entries.filter(e => !j0.entries.some(b => b.id === e.id));
    ok('tapping 125 g logs exactly 1 serving of rice', added.length === 1 && added[0].kcal === 200 && added[0].protein === 4 && added[0].portion === '125 g', JSON.stringify(added));
    await tap(page, 'Undo');

    // Regression: an open question never swallows the next, unrelated message.
    const jR = await H.journal(page), newOnes = (j, base = jR) => j.entries.filter(e => !base.entries.some(b => b.id === e.id));
    await send(page, 'I had some rice');
    await send(page, 'set protein to 200');
    line = await lastCoach(page);
    ok('open amount question + "set protein to 200": target preview, no rice logged', /Protein 220 → 200 g/.test(line) && newOnes(await H.journal(page)).length === 0, line);
    await tap(page, 'Cancel');
    await send(page, 'I had toast');
    ok('"I had toast" asks how much', /^How much .*toast\?/i.test(await lastCoach(page)), await lastCoach(page));
    await send(page, 'I had 2 eggs');
    added = newOnes(await H.journal(page));
    ok('open toast question + "I had 2 eggs": logs the eggs, not toast', added.length === 1 && /egg/i.test(added[0].name) && !/toast/i.test(added[0].name), JSON.stringify(added.map(e => e.name)));
    await tap(page, 'Undo');
    await send(page, 'I ate a mystery bar');
    await send(page, 'I had 2 eggs and 1 shake');
    added = newOnes(await H.journal(page));
    ok('open unknown-food question + "2 eggs and 1 shake": no Mystery bar, logs the two foods', added.length === 2 && !added.some(e => /mystery/i.test(e.name)), JSON.stringify(added.map(e => e.name + ':' + e.kcal)));
    await tap(page, 'Undo');
    await send(page, 'I had some rice');
    await send(page, 'remove the shake');
    ok('open rice question + "remove the shake": asks to remove, logs no rice', /^Remove Protein shake/.test(await lastCoach(page)) && newOnes(await H.journal(page)).length === 0, await lastCoach(page));
    await tap(page, 'Keep');
    await send(page, 'I had some rice');
    await send(page, '2');
    added = newOnes(await H.journal(page));
    ok('a bare "2" still answers the amount question', added.length === 1 && added[0].kcal === 400, JSON.stringify(added));
    await tap(page, 'Undo');

    // Regression: questions never run as log / plan / remove commands (AI off: they explain locally).
    const sameJ = async () => { const j = await H.journal(page); return JSON.stringify(j.entries) === JSON.stringify(jR.entries) && JSON.stringify(j.planned12 || {}) === JSON.stringify(jR.planned12 || {}); };
    for (const q of ['Did I log my eggs yesterday?', 'Have I logged my shake today?', 'Should I have had a shake after gym?', 'Should I drop carbs on rest days?', 'Can I skip the gym today if I’m sore?', 'Is it ok to move my leg day to tomorrow?', 'How do I remove a go-to?']) {
      await send(page, q);
      const a = await lastCoach(page);
      ok('question is not run as a command: "' + q + '"', !/Nothing changed|No planned|can.t find|^Logged|^Planned|^Remove|^Drop|don.t know/.test(a) && await sameJ(), a);
    }
    // Regression: times, ordinals and "N days ago" are not amounts, and an unplaceable day is asked, not set to today.
    await send(page, 'I had a shake at 3pm');
    added = newOnes(await H.journal(page));
    ok('"I had a shake at 3pm" logs 1 shake today (not 3)', added.length === 1 && added[0].kcal === 222 && added[0].day === TODAY && !/×/.test(added[0].name), JSON.stringify(added.map(e => e.day + ' ' + e.name + ' ' + e.kcal)));
    await tap(page, 'Undo');
    for (const q of ['I had a shake 2 days ago', 'I had a shake on the 5th', 'plan a shake for the 12th', 'plan a shake for next week']) {
      await send(page, q);
      const a = await lastCoach(page);
      ok('unplaceable day asks which day: "' + q + '"', /^Which day\?/.test(a) && await sameJ(), a);
    }

    // grams with per-gram data; "my usual lunch yesterday"; "this morning"
    j0 = await H.journal(page);
    await send(page, '150 g rice this morning');
    j1 = await H.journal(page); added = j1.entries.filter(e => !j0.entries.some(b => b.id === e.id));
    ok('"150 g rice this morning" scales by grams (125 g serving) as Breakfast', added.length === 1 && added[0].kcal === 240 && added[0].protein === 4.8 && added[0].portion === '150 g' && added[0].meal === 'Breakfast' && added[0].day === TODAY, JSON.stringify(added));
    await tap(page, 'Undo');
    await send(page, 'had my usual lunch yesterday');
    j1 = await H.journal(page); added = j1.entries.filter(e => !j0.entries.some(b => b.id === e.id));
    ok('"had my usual lunch yesterday" logs the most frequent recent lunch on yesterday', added.length === 1 && added[0].day === YDAY && added[0].name === 'Test meal' && added[0].kcal === 1700 && added[0].meal === 'Lunch', JSON.stringify(added.map(e => e.day + ' ' + e.name + ' ' + e.kcal)));
    await tap(page, 'Undo');
    await send(page, 'I ate 150 g chicken breast for lunch');
    ok('unknown "chicken breast": asks, never guesses', /I don.t know \u201c(150 g )?Chicken breast\u201d yet/i.test(await lastCoach(page)) && (await H.journal(page)).entries.length === j0.entries.length, await lastCoach(page));

    // ambiguous date (same weekday)
    j0 = await H.journal(page);
    await send(page, 'I had a banana on Monday');
    line = await lastCoach(page);
    ok('same-weekday date asks which day; nothing logged', /^Which day\?/.test(line) && (await H.journal(page)).entries.length === j0.entries.length, line);
    await tap(page, 'Mon 30 Nov');
    j1 = await H.journal(page); added = j1.entries.filter(e => !j0.entries.some(b => b.id === e.id));
    ok('picked date is used', added.length === 1 && added[0].day === '2026-11-30' && added[0].name === 'Banana', JSON.stringify(added.map(e => e.day + ' ' + e.name)));
    await tap(page, 'Undo');

    // (2) remove with confirm: Keep does nothing, Remove removes, Undo restores
    j0 = await H.journal(page);
    await send(page, 'remove the shake');
    line = await lastCoach(page);
    ok('"remove the shake" asks first', /^Remove Protein shake \(222 kcal, 34\.2 g protein\) from today\?/.test(line), line);
    await tap(page, 'Keep');
    ok('Keep changes nothing', JSON.stringify((await H.journal(page)).entries) === JSON.stringify(j0.entries));
    await send(page, 'remove the shake'); await tap(page, 'Remove');
    j1 = await H.journal(page);
    ok('Remove removes the shake', !j1.entries.some(e => e.id === 'syn-shake') && j1.entries.length === j0.entries.length - 1);
    await tap(page, 'Undo');
    ok('Undo restores it in place', JSON.stringify((await H.journal(page)).entries) === JSON.stringify(j0.entries));
    // edit
    await send(page, 'I ate 2 boiled eggs');
    await send(page, 'that was 3 eggs not 2');
    line = await lastCoach(page);
    ok('"that was 3 eggs not 2" previews the change', /^Change 2 × Boiled egg from 2 to 3\? 156 → 234 kcal, 13 → 19\.5 g protein\./.test(line), line);
    await tap(page, 'Change');
    j1 = await H.journal(page);
    const eggs = j1.entries.find(e => /Boiled egg/.test(e.name));
    ok('edit applies exact numbers', eggs && eggs.kcal === 234 && eggs.protein === 19.5 && eggs.name === '3 × Boiled egg', JSON.stringify(eggs));
    await tap(page, 'Undo');
    await send(page, 'remove it'); await tap(page, 'Remove');
    ok('journal back to the seed after edit-undo + remove', JSON.stringify((await H.journal(page)).entries) === JSON.stringify(j0.entries));
    await send(page, 'actually I had 2 eggs');
    added = (await H.journal(page)).entries.filter(e => !j0.entries.some(b => b.id === e.id));
    ok('"actually I had 2 eggs" (no recent eggs) logs them', added.length === 1 && added[0].kcal > 0 && /egg/i.test(added[0].name) && /^Logged /.test(await lastCoach(page)), await lastCoach(page));
    await tap(page, 'Undo');
    await send(page, '150 g rice');
    await send(page, 'make it 3');
    await tap(page, 'Change');
    const rice3 = (await H.journal(page)).entries.find(e => /Microwave rice/.test(e.name));
    ok('grams entry edited to a count: 3 × rice, 600 kcal, portion "3 servings"', rice3 && rice3.name === '3 × Microwave rice' && rice3.kcal === 600 && rice3.portion === '3 servings', JSON.stringify(rice3));
    await tap(page, 'Undo');
    await send(page, 'remove it'); await tap(page, 'Remove');
    ok('journal back to the seed after the grams edit', JSON.stringify((await H.journal(page)).entries) === JSON.stringify(j0.entries));

    // (3) planned food: add / move / drop (confirm) / Undo
    await send(page, 'plan a shake for tomorrow');
    let jp = await H.journal(page);
    const planned = jp.planned12?.[TOMORROW] || [];
    ok('"plan a shake for tomorrow" adds one planned item', planned.length === 1 && /shake/i.test(planned[0].name) && planned[0].kcal > 0, JSON.stringify(jp.planned12));
    await send(page, 'move it to Friday');
    jp = await H.journal(page);
    ok('"move it to Friday" moves it (same id) to Fri 11 Dec', !jp.planned12?.[TOMORROW] && jp.planned12?.[FRIDAY]?.[0]?.id === planned[0].id, JSON.stringify(jp.planned12));
    await send(page, 'move it to yesterday');
    ok('moving a plan to a past day is refused', /^Plans are for today or later/.test(await lastCoach(page)) && JSON.stringify((await H.journal(page)).planned12) === JSON.stringify(jp.planned12), await lastCoach(page));
    await send(page, 'plan a banana for tomorrow');
    jp = await H.journal(page);
    ok('second plan for tomorrow', jp.planned12?.[TOMORROW]?.length === 1 && jp.planned12[TOMORROW][0].name === 'Banana');
    await send(page, 'drop tomorrow’s snack');
    line = await lastCoach(page);
    ok('"drop tomorrow’s snack" asks first', /^Drop planned Banana \(89 kcal\) from tomorrow/.test(line) && (await H.journal(page)).planned12?.[TOMORROW]?.length === 1, line);
    await tap(page, 'Drop');
    jp = await H.journal(page);
    ok('Drop removes only that plan', !jp.planned12?.[TOMORROW] && jp.planned12?.[FRIDAY]?.length === 1);
    await tap(page, 'Undo');
    ok('Undo brings the plan back', (await H.journal(page)).planned12?.[TOMORROW]?.[0]?.name === 'Banana');
    await send(page, 'my plan for tomorrow');
    ok('"my plan for tomorrow" reads the plan', /^Planned: Banana \(/.test(await lastCoach(page)), await lastCoach(page));
    const plannedDom = await page.evaluate(() => [...document.querySelectorAll('#planned12-list [data-planned]')].length);
    ok('Today’s Planned list unaffected (plans are for later days)', plannedDom === 0, plannedDom);

    // (4) targets: preview + confirm, today on only
    const gY0 = await goals(page, YDAY), gT0 = await goals(page, TODAY);
    await send(page, 'set calories to 2,400');
    ok('"set calories to 2,400" reads the thousands comma', /Calories 2,500 → 2,400 kcal/.test(await lastCoach(page)), await lastCoach(page));
    await tap(page, 'Cancel');
    await send(page, 'bump protein 20g');
    ok('"bump protein 20g" asks for the new number, offers no Apply', /^Set it to what\?/.test(await lastCoach(page)) && await page.locator('#coach13-log .c13__msg--coach').last().getByRole('button', { name: 'Apply targets' }).count() === 0 && (await goals(page, TODAY)).proteinGoal === 220, await lastCoach(page));
    await send(page, 'set protein to 200');
    line = await lastCoach(page);
    ok('"set protein to 200" previews old -> new and changes nothing yet', /Protein 220 → 200 g/.test(line) && (await goals(page, TODAY)).proteinGoal === 220, line);
    await tap(page, 'Apply targets');
    const gT1 = await goals(page, TODAY), gY1 = await goals(page, YDAY);
    ok('Apply targets: goals(today).proteinGoal 200, yesterday unchanged', gT1.proteinGoal === 200 && gT1.target === gT0.target && JSON.stringify(gY1) === JSON.stringify(gY0), JSON.stringify({ gT1, gY1 }));
    await send(page, 'make it 2400 kcal'); await tap(page, 'Apply targets');
    ok('"make it 2400 kcal" -> target 2400 from today', (await goals(page, TODAY)).target === 2400 && (await goals(page, YDAY)).target === gY0.target);

    // (5) phase plan via plan13: only after Save plan; targets only after Apply targets
    const plan0 = (await H.journal(page)).plan13;
    await send(page, 'start my bulk today');
    line = await lastCoach(page);
    ok('"start my bulk today" previews; plan unchanged', /Bulk starts Mon 14 Dec → Mon 7 Dec/.test(line) && /Reset review Sun 13 Dec → Sun 6 Dec/.test(line) && JSON.stringify((await H.journal(page)).plan13) === JSON.stringify(plan0), line);
    await tap(page, 'Save plan');
    let jj = await H.journal(page), bulk = jj.plan13.phases.find(p => p.id === 'ph-bulk'), reset = jj.plan13.phases.find(p => p.id === 'ph-reset');
    ok('Save plan moves the bulk to today and ends Reset yesterday; targets untouched', bulk.from === TODAY && bulk.review === '2027-05-02' && reset.review === YDAY && (await goals(page, TODAY)).target === 2400, JSON.stringify(jj.plan13.phases.map(p => p.id + ':' + p.from + '..' + p.review)));
    line = await lastCoach(page);
    ok('offers Apply targets for the bulk', /Bulk starts today\. Its targets: 3,000 kcal/.test(line), line);
    await tap(page, 'Apply targets');
    const gB = await goals(page, TODAY);
    ok('Apply targets -> bulk targets from today; yesterday unchanged', gB.target === 3000 && gB.proteinGoal === 200 && gB.carbsGoal === 370 && gB.fatGoal === 80 && JSON.stringify(await goals(page, YDAY)) === JSON.stringify(gY0), JSON.stringify(gB));
    ok('bulk marked startedOn today', (await H.journal(page)).plan13.phases.find(p => p.id === 'ph-bulk').startedOn === TODAY);
    await send(page, 'extend my bulk 2 weeks');
    ok('"extend my bulk 2 weeks" previews', /Bulk review Sun 2 May → Sun 16 May/.test(await lastCoach(page)));
    await tap(page, 'Save plan');
    ok('extension saved after confirm', (await H.journal(page)).plan13.phases.find(p => p.id === 'ph-bulk').review === '2027-05-16');

    // (6) read state with exact real numbers
    const real = await page.evaluate(() => { const s = CHADApp.state(), k = CHADApp.dayKey(), t = CHADApp.totals(s.entries.filter(e => e.day === k)), g = CHADApp.goals(k); return { pLeft: Math.round(Math.max(0, g.proteinGoal - t.protein)), kLeft: Math.round(g.target - t.kcal) }; });
    await send(page, 'How much protein is left?');
    line = await lastCoach(page);
    ok('protein left answer has the real number', line.includes('Protein left today: ' + real.pLeft + ' g'), line);
    await send(page, 'calories left?');
    line = await lastCoach(page);
    ok('kcal left answer has the real number', line.includes(real.kLeft.toLocaleString('en-AU') + ' kcal'), line);
    await send(page, 'have I hit my protein today?');
    ok('"have I hit my protein today?" answers from the journal', /^Protein (hit|left) today/.test(await lastCoach(page)), await lastCoach(page));
    await send(page, 'What did I eat yesterday?');
    line = await lastCoach(page);
    ok('yesterday: each food + total', /Chicken wrap \(520 kcal, 41 g P\)/.test(line) && /Greek yoghurt \(180 kcal, 18 g P\)/.test(line) && /Total 700 kcal · 59 of 220 g protein/.test(line), line);
    await page.click('#coach13-chips .c13__chip:nth-child(2)'); await page.waitForTimeout(160);
    line = await lastCoach(page);
    ok('"How am I tracking this week?" (chip): logged 1 of 1, protein hit 0 of 1', /logged 1 of 1 day · protein hit 0 of 1/.test(line), line);
    await page.click('#coach13-chips .c13__chip:nth-child(3)'); await page.waitForTimeout(160);
    ok('"What’s my gym session?" -> today’s Push session', /^Today \(Mon 7 Dec\): Push · 6 exercises · 60 min\./.test(await lastCoach(page)), await lastCoach(page));
    await send(page, 'gym session on Thursday?');
    ok('Thursday session', /^Thu 10 Dec: Delts \+ Arms \u00b7 8 exercises/.test(await lastCoach(page)), await lastCoach(page));
    await send(page, 'What was my last bench?');
    ok('last bench: 80 kg × 6 (Fri 4 Dec)', /Last Bench press: 80 kg × 6 \(Fri 4 Dec\)/.test(await lastCoach(page)), await lastCoach(page));
    await send(page, 'When is my next cut?');
    ok('phase + next cut from plan13', /Phase: Bulk since Mon 7 Dec, review Sun 16 May\. No cut planned after this\./.test(await lastCoach(page)), await lastCoach(page));
    await send(page, 'how is my weight trend');
    ok('weight trend from weights13', /Latest 90 kg \(Sun 6 Dec\)\. 7-day average 90\.2 kg \(2 weigh-ins\)\./.test(await lastCoach(page)), await lastCoach(page));
    await page.click('#coach13-chips .c13__chip:nth-child(1)'); await page.waitForTimeout(160);
    ok('"What should I eat next?" names a real go-to with its numbers', /^Next: .+ · \d+(\.\d)? g protein · \d+ kcal\. Today: /.test(await lastCoach(page)), await lastCoach(page));

    // (7) AI OFF: an open question makes zero requests and explains locally
    await page.click('.c13__switch');
    const n0 = reqLog.length;
    await send(page, 'Is creatine worth taking?', 400);
    ok('AI OFF: zero network requests for an open question', reqLog.length === n0, reqLog.slice(n0).map(r => r.method + ' ' + r.url).join(', '));
    ok('AI OFF: local explanation', LOCAL_ONLY.test(await lastCoach(page)), await lastCoach(page));

    // clear chat: confirm + Undo; reload keeps history
    const count = () => page.evaluate(() => JSON.parse(localStorage.getItem('chad.coach13.chat.m1') || '[]').length);
    const before = await count();
    await page.click('#coach13-clear'); await page.click('#coach13-clear-no');
    ok('Clear chat Keep does nothing', await count() === before && before > 0, before);
    await page.click('#coach13-clear'); await page.click('#coach13-clear-yes'); await page.waitForTimeout(100);
    ok('Clear chat empties this member’s chat', await count() === 0 && await page.$$eval('#coach13-log .c13__msg', n => n.length) === 0);
    await page.click('#coach13-bar [data-act="undo"]'); await page.waitForTimeout(100);
    ok('Clear chat Undo restores it', await count() === Math.min(before, 60) && await page.$$eval('#coach13-log .c13__msg', n => n.length) === Math.min(before, 60), before);
    ok('history capped at 60 messages', before <= 60, before);
    await page.screenshot({ path: path.join(SHOTS, 'coach-light-390.png') });
    // focus trap + Escape
    const trapped = await page.evaluate(() => { const d = document.getElementById('coach13'); return d.contains(document.activeElement) || document.activeElement === document.body; });
    for (let i = 0; i < 14; i++) await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => document.getElementById('coach13').contains(document.activeElement));
    ok('focus stays in the coach while tabbing', trapped && inside);
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    ok('Escape closes the coach', !(await page.evaluate(() => document.getElementById('coach13').open)));
    const keep = await count();
    await page.reload(); await page.waitForSelector('#open-coach'); await openCoach(page);
    ok('reload keeps history', await page.$$eval('#coach13-log .c13__msg', n => n.length) === keep && keep > 0, keep);

    // 390 / 360: no sideways scroll; Settings row opens the coach
    let o = await overflow(page);
    ok('no overflow at 390 (coach open)', o.page && o.dialog && !o.wide.length, JSON.stringify(o));
    await page.setViewportSize({ width: 360, height: 780 }); await page.waitForTimeout(200);
    o = await overflow(page);
    ok('no overflow at 360 (coach open)', o.page && o.dialog && !o.wide.length, JSON.stringify(o));
    await page.screenshot({ path: path.join(SHOTS, 'coach-light-360.png') });
    await page.keyboard.press('Escape'); await page.waitForTimeout(150);
    o = await overflow(page);
    ok('no overflow at 360 (Today with the Coach button)', o.page, JSON.stringify(o));
    await page.screenshot({ path: path.join(SHOTS, 'today-entry-light-360.png') });
    await page.click('#open-settings'); await page.waitForTimeout(150);
    await page.click('#settings-coach'); await page.waitForTimeout(150);
    ok('Settings › Coach opens the coach', await page.evaluate(() => document.getElementById('coach13').open));
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('#close-settings'); await page.waitForTimeout(100);

    // offline: logging still works locally
    await ctx.setOffline(true);
    await openCoach(page);
    j0 = await H.journal(page);
    await send(page, 'I ate a banana');
    j1 = await H.journal(page);
    ok('offline: "I ate a banana" still logs', j1.entries.length === j0.entries.length + 1 && j1.entries.at(-1).name === 'Banana');
    await ctx.setOffline(false);

    // storage full: setItem throws -> nothing lost
    const raw0 = await page.evaluate(() => localStorage.getItem('rec-calories-v1'));
    await page.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = function () { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }; });
    await send(page, 'I ate 2 boiled eggs');
    line = await lastCoach(page);
    const raw1 = await page.evaluate(() => { Storage.prototype.setItem = window.__set; return localStorage.getItem('rec-calories-v1'); });
    const barText = await page.evaluate(() => { const b = document.getElementById('coach13-bar'); return b.hidden ? '' : b.textContent; });
    ok('storage full: the journal is untouched and still readable', raw1 === raw0 && JSON.parse(raw1).entries.length === j1.entries.length);
    ok('storage full: coach says nothing was saved', /^Could not save\. Storage may be full\. Nothing was changed\./.test(line) && /storage is full/.test(barText), line + ' | ' + barText);
    ok('storage full: app state still matches the journal', await page.evaluate(() => CHADApp.state().entries.length) === j1.entries.length);
    await page.keyboard.press('Escape');
    ok('no page errors (A)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    /* ================= dark screenshots ================= */
    ({ ctx, page, errors } = await open(browser, { scheme: 'dark', member: 'm1' }));
    allErrors.push(['dark', errors]);
    await openCoach(page);
    await send(page, 'I had some rice');
    await page.screenshot({ path: path.join(SHOTS, 'coach-dark-390-question.png') });
    await tap(page, '125 g');
    await send(page, 'set protein to 200');
    await page.screenshot({ path: path.join(SHOTS, 'coach-dark-390.png') });
    const y2 = await yellow(page);
    ok('dark: one yellow (Send)', y2.inside.length === 1 && y2.inside[0] === 'coach13-send', JSON.stringify(y2));
    o = await overflow(page);
    ok('dark: no overflow at 390', o.page && o.dialog && !o.wide.length, JSON.stringify(o));
    const contrast = await page.evaluate(() => { const c = s => getComputedStyle(document.querySelector(s)); return [c('#coach13').backgroundColor, c('.c13__msg--coach .c13__text').color, c('#coach13-send').color]; });
    ok('dark tokens applied (dark sheet, light text, dark-on-yellow Send)', /rgb\(6, 6, 6\)/.test(contrast[0]) && /rgb\(240, 237, 232\)/.test(contrast[1]) && /rgb\(6, 6, 6\)/.test(contrast[2]), contrast.join(' | '));
    await page.keyboard.press('Escape');
    await page.screenshot({ path: path.join(SHOTS, 'today-entry-dark-390.png') });
    ok('no page errors (dark)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    /* ================= B: m2 online (mocked signed /coach on the Crew Worker) ================= */
    let mode = 200, boardMember = 'm2', boardStatus = 'approved', reply = '## Creatine\n- Creatine is well studied.\n- Ask your clinician if you have a health condition.';
    let boardCalls = 0, waitForJoin;
    const coachCalls = [];
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,x-crew-key,x-crew-ts,x-crew-nonce,x-crew-sig', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'content-type': 'application/json' };
    const mock = route => {
      const r = route.request(), u = new URL(r.url());
      if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors, body: '' });
      if (u.pathname === '/join') return waitForJoin.then(() => route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ device: { status: 'pending', owner: false } }) }));
      if (u.pathname === '/board') {
        boardCalls++;
        const approved = boardStatus === 'approved';
        const board = { me: { memberId: boardMember, status: boardStatus, owner: boardMember === 'm1' && approved } };
        return route.fulfill({ status: 200, headers: cors, body: JSON.stringify(approved ? { ...board, members: [], results: [], pending: [] } : board) });
      }
      if (u.pathname === '/results') return route.fulfill({ status: 200, headers: cors, body: '{"applied":0}' });
      if (u.pathname === '/coach') {
        coachCalls.push({ headers: r.headers(), body: r.postData() });
        if (mode === 404) return route.fulfill({ status: 404, headers: cors, body: '{"error":"not-found"}' });
        if (mode === 429) return route.fulfill({ status: 429, headers: cors, body: '{"error":"busy"}' });
        if (mode === 500) return route.fulfill({ status: 500, headers: cors, body: '{"error":"server"}' });
        return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ reply }) });
      }
      return route.fulfill({ status: 404, headers: cors, body: '{}' });
    };
    ({ ctx, page, errors } = await open(browser, { member: 'm2', endpoint: MOCK, crew: { memberId: 'm2', status: 'approved' }, coach: mock }));
    allErrors.push(['B', errors]);
    await openCoach(page);
    await send(page, 'I ate 2 boiled eggs');                     // local context: must never be sent
    ok('fresh approved member can ask without enabling a setting', await page.evaluate(() => localStorage.getItem('chad.coach13.ai.m2')) === null && await page.$('#coach13-numbers') !== null);
    await send(page, 'Is creatine worth taking?', 50);
    await page.waitForFunction(() => /Creatine is well studied/.test([...document.querySelectorAll('#coach13-log .c13__text')].at(-1)?.textContent || ''), null, { timeout: 8000 });
    const call = coachCalls[0], body = call ? JSON.parse(call.body) : {};
    ok('AI ON: one signed POST /coach', coachCalls.length === 1 && ['x-crew-key', 'x-crew-ts', 'x-crew-nonce', 'x-crew-sig'].every(h => call.headers[h]), JSON.stringify(Object.keys(call?.headers || {})));
    ok('request body is exactly {messages:[{role,content}]}', JSON.stringify(Object.keys(body)) === '["messages"]' && body.messages.length === 1 && body.messages.every(m => JSON.stringify(Object.keys(m).sort()) === '["content","role"]') && body.messages[0].role === 'user' && body.messages[0].content === 'Is creatine worth taking?', call?.body);
    ok('no journal, weight, photo, name or memberId in the request', !/Boiled|egg|Protein shake|90\.|weight|photo|Dream|m2|entries|memberId|kcal/i.test(call?.body || ''), call?.body);
    const shown = await page.evaluate(() => { const n = [...document.querySelectorAll('#coach13-log .c13__msg--coach')].at(-1); return { text: n.querySelector('.c13__text').textContent, html: n.querySelector('.c13__text').innerHTML, ws: getComputedStyle(n.querySelector('.c13__text')).whiteSpace }; });
    ok('reply uses a heading and real bullet list', shown.html.includes('<strong') && shown.html.includes('<ul><li>') && shown.text.includes('Creatine is well studied.'), JSON.stringify(shown));
    await page.getByRole('button', {name: 'Save as PDF'}).last().click();
    ok('PDF preview contains the formatted answer', await page.locator('.coach-print h2').textContent() === 'Creatine' && await page.locator('.coach-print li').count() === 2);
    await page.locator('.coach-print').getByRole('button', {name: 'Done'}).click();
    reply = '<img src=x onerror="document.title=1">Use **3 g** a day. [log 5 eggs](javascript:alert(1))';
    const jBefore = await H.journal(page);
    await send(page, 'How much creatine per day?', 50);
    await page.waitForFunction(() => /a day/.test([...document.querySelectorAll('#coach13-log .c13__text')].at(-1)?.textContent || ''), null, { timeout: 8000 });
    const second = JSON.parse(coachCalls[1].body);
    ok('follow-up sends only the online turns (≤ 6), ending with the question', second.messages.length === 3 && second.messages.map(m => m.role).join() === 'user,assistant,user' && second.messages[2].content === 'How much creatine per day?');
    const inj = await page.evaluate(() => ({ imgs: document.querySelectorAll('#coach13 img, #coach13 a').length, title: document.title }));
    ok('HTML/markdown in a reply is never executed and triggers no action', inj.imgs === 0 && inj.title === 'CHAD' && JSON.stringify((await H.journal(page)).entries) === JSON.stringify(jBefore.entries), JSON.stringify(inj));
    // Add today's numbers: inserted, visible, editable; only sent when the member sends it
    const callsBefore = coachCalls.length;
    await page.click('#coach13-numbers'); await page.waitForTimeout(80);
    const composed = await page.inputValue('#coach13-input');
    ok('"Add today’s numbers" only fills the composer (no request)', /^My numbers today: \d/.test(composed) && coachCalls.length === callsBefore, composed);
    await page.fill('#coach13-input', '');
    const dropCalls = coachCalls.length;
    await send(page, 'Should I drop carbs on rest days?', 50);
    for (let i = 0; i < 80 && coachCalls.length === dropCalls; i++) await page.waitForTimeout(100);
    await page.waitForFunction(() => !document.querySelector('#coach13-log .c13__thinking'), null, { timeout: 8000 });
    ok('AI ON: "Should I drop carbs on rest days?" goes online, not to plans', coachCalls.length === dropCalls + 1 && JSON.parse(coachCalls.at(-1).body).messages.at(-1).content === 'Should I drop carbs on rest days?', await lastCoach(page));
    mode = 404;
    await send(page, 'What about caffeine?', 50);
    await page.waitForFunction(t => [...document.querySelectorAll('#coach13-log .c13__text')].at(-1)?.textContent === t, OFF, { timeout: 8000 });
    ok('mocked 404 -> not-switched-on message', true);
    mode = 429;
    await send(page, 'And sleep?', 50);
    await page.waitForFunction(() => [...document.querySelectorAll('#coach13-log .c13__text')].at(-1)?.textContent === 'Busy, try again in a minute.', null, { timeout: 8000 });
    ok('mocked 429 -> busy message', true);
    mode = 500;
    await send(page, 'And protein timing?', 50);
    await page.waitForFunction(() => [...document.querySelectorAll('#coach13-log .c13__text')].at(-1)?.textContent === 'Could not get an answer. Try again.', null, { timeout: 8000 });
    mode = 200; reply = 'Spread it over the day.';
    await tap(page, 'Retry');
    await page.waitForFunction(() => [...document.querySelectorAll('#coach13-log .c13__text')].at(-1)?.textContent === 'Spread it over the day.', null, { timeout: 8000 });
    ok('server error -> Try again with Retry; Retry answers', true);
    await page.screenshot({ path: path.join(SHOTS, 'coach-online-light-390.png') });
    // Regression: a Retry left on screen sends nothing once the member turns online AI off.
    mode = 500;
    await send(page, 'And hydration?', 50);
    await page.waitForFunction(() => [...document.querySelectorAll('#coach13-log .c13__text')].at(-1)?.textContent === 'Could not get an answer. Try again.', null, { timeout: 8000 });
    const retryCalls = coachCalls.length;
    await page.click('.c13__switch'); await page.waitForTimeout(100);
    await tap(page, 'Retry'); await page.waitForTimeout(300);
    ok('AI switched OFF: Retry sends no /coach request and explains locally', coachCalls.length === retryCalls && LOCAL_ONLY.test(await lastCoach(page)) && await page.evaluate(() => localStorage.getItem('chad.coach13.ai.m2')) === '0', coachCalls.length - retryCalls + ' · ' + await lastCoach(page));
    await page.click('.c13__switch'); await page.waitForTimeout(100);
    mode = 200;
    // offline
    await ctx.setOffline(true);
    const offCalls = coachCalls.length;
    await send(page, 'Is sleep important?', 300);
    ok('offline -> offline message, no request', await lastCoach(page) === OFFLINE && coachCalls.length === offCalls, await lastCoach(page));
    j0 = await H.journal(page);
    await send(page, 'I ate 2 boiled eggs');
    ok('offline: logging still works with AI ON', (await H.journal(page)).entries.length === j0.entries.length + 1);
    await ctx.setOffline(false);
    const external = reqLog.filter(r => r.tag.endsWith('/online') && !r.url.startsWith('http://127.0.0.1:' + PORT) && !r.url.startsWith(MOCK));
    ok('online context: no request to any other host', external.length === 0, external.map(r => r.url).join(', '));
    ok('every /coach request was a signed POST with only {messages}', reqLog.filter(r => r.url === MOCK + '/coach' && r.method === 'POST').every(r => r.headers['x-crew-sig'] && JSON.stringify(Object.keys(JSON.parse(r.body))) === '["messages"]'));
    // not approved
    boardStatus = 'pending';
    await page.evaluate(() => localStorage.setItem('chad.crew13.me', JSON.stringify({ memberId: 'm2', status: 'pending' })));
    const pendCalls = coachCalls.length;
    await send(page, 'Is fish oil useful?', 300);
    ok('not approved -> Join Crew message + Crew link, no request', /^Join Crew \(and get approved\) to use online answers\./.test(await lastCoach(page)) && coachCalls.length === pendCalls && await page.locator('#coach13-log .c13__msg--coach').last().getByRole('button', { name: 'Open Crew' }).count() === 1);
    await tap(page, 'Open Crew');
    ok('Crew link closes the coach and shows Crew', await page.evaluate(() => !document.getElementById('coach13').open && !document.getElementById('crew').hidden));
    ok('no page errors (B)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    /* ================= m1 can ask while approval is catching up ================= */
    boardMember = 'm1';
    const setup = 'Coach online is setting up — try again in a minute';
    const oldGate = 'Join Crew (and get approved) to use online answers.';
    let finishJoin;
    waitForJoin = new Promise(resolve => { finishJoin = resolve; });
    ({ ctx, page, errors } = await open(browser, { endpoint: MOCK, coach: mock, extra: {
      'chad.coach13.chat.m1': JSON.stringify([{ role: 'assistant', text: oldGate }])
    } }));
    const owner = page;
    allErrors.push(['owner', errors]);
    const dialogs = [];
    owner.on('dialog', d => { dialogs.push(d.type()); return d.dismiss(); });
    await openCoach(owner);
    ok('owner upgrade replaces the old saved Crew gate', await lastCoach(owner) === setup);
    const ownerCalls = coachCalls.length;
    await owner.fill('#coach13-input', 'Hi');
    await owner.click('#coach13-send');
    await owner.locator('#coach13-log .c13__thinking').waitFor();
    ok('first Coach send waits for the automatic owner claim', await owner.evaluate(() => CHADCrew13.me()) === null && coachCalls.length === ownerCalls);
    finishJoin();
    await owner.waitForFunction(() => !document.querySelector('#coach13-log .c13__thinking'));
    ok('pending owner gets a calm line with no buttons, toast, dialog or online chat request',
      await lastCoach(owner) === setup && await owner.locator('#coach13-log button').count() === 0 &&
      await owner.locator('#message:not(:empty)').count() === 0 && dialogs.length === 0 && coachCalls.length === ownerCalls);
    await send(owner, 'How much protein is left?');
    ok('pending owner can still ask about local data', /protein left/i.test(await lastCoach(owner)) && coachCalls.length === ownerCalls, await lastCoach(owner));
    await owner.evaluate(() => CHADCrew13.flush());
    boardStatus = 'approved';
    reply = 'Hi! How can I help today?';
    ok('server confirmation leaves the owner cache pending until a refresh', await owner.evaluate(() => CHADCrew13.me()?.status) === 'pending');
    await send(owner, 'Hi', 50);
    await owner.getByText(reply, { exact: true }).waitFor({ timeout: 8000 });
    ok('Hi refreshes owner approval and gets one signed online reply without Crew join copy',
      coachCalls.length === ownerCalls + 1 && coachCalls.at(-1).headers['x-crew-sig'] &&
      JSON.parse(coachCalls.at(-1).body).messages.at(-1).content === 'Hi' &&
      await owner.evaluate(() => CHADCrew13.me()?.status) === 'approved' &&
      !/Join Crew|Open Crew|Crew PIN/.test(await owner.locator('#coach13').innerText()));
    await owner.screenshot({ path: path.join(SHOTS, 'coach-owner-online-390.png') });
    await owner.locator('#coach13-close').click();
    await owner.evaluate(() => CHADCrew13.flush());
    const beforeTab = boardCalls;
    await openCoach(owner);
    ok('opening the Coach tab refreshes Crew status without a send', boardCalls > beforeTab && coachCalls.length === ownerCalls + 1);
    ok('no page errors (owner)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    /* ================= member isolation: m2 and m3 on separate phones, then a repick ================= */
    const C = await open(browser, { member: 'm2' }), D = await open(browser, { member: 'm3' });
    allErrors.push(['C', C.errors], ['D', D.errors]);
    await openCoach(C.page); await send(C.page, 'How much protein is left?');
    await openCoach(D.page);
    ok('m3 phone shows its own (empty) history', await D.page.$$eval('#coach13-log .c13__msg', n => n.length) === 0);
    await D.page.click('.c13__switch'); await D.page.click('.c13__switch'); await send(D.page, 'What should I eat next?');
    const keysC = await C.page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('chad.coach13')).sort());
    const keysD = await D.page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('chad.coach13')).sort());
    ok('each phone stores only its member’s keys', JSON.stringify(keysC) === '["chad.coach13.chat.m2"]' && JSON.stringify(keysD) === '["chad.coach13.ai.m3","chad.coach13.chat.m3"]', keysC + ' | ' + keysD);
    const m2Chat = await C.page.evaluate(() => localStorage.getItem('chad.coach13.chat.m2'));
    await C.page.keyboard.press('Escape');
    await C.page.evaluate(() => CHADProfile13.repick()); await C.page.click('#onboard13 [data-member="m3"]'); await C.page.waitForTimeout(200);
    await C.page.evaluate(() => CHADCoach13.open()); await C.page.waitForTimeout(150);
    const afterRepick = await C.page.evaluate(() => ({ n: document.querySelectorAll('#coach13-log .c13__msg').length, ai: document.getElementById('coach13-ai').checked, who: document.querySelector('.c13__who').textContent, m: CHADCoach13.member() }));
    ok('repick to m3 shows m3’s own empty history and default coach (no m2 data shown)', afterRepick.n === 0 && afterRepick.ai === true && afterRepick.m === 'm3' && /Steinbeezy/.test(afterRepick.who), JSON.stringify(afterRepick));
    await send(C.page, 'What was my last bench?');
    await C.page.evaluate(() => { CHADCoach13.close(); CHADProfile13.repick(); }); await C.page.click('#onboard13 [data-member="m2"]'); await C.page.waitForTimeout(200);
    await C.page.evaluate(() => CHADCoach13.open()); await C.page.waitForTimeout(150);
    const back = await C.page.evaluate(() => ({ n: document.querySelectorAll('#coach13-log .c13__msg').length, raw: localStorage.getItem('chad.coach13.chat.m2'), texts: [...document.querySelectorAll('#coach13-log .c13__text')].map(t => t.textContent).join('|') }));
    ok('back to m2: m2’s history only, unchanged', back.n === 2 && back.raw === m2Chat && !/bench/i.test(back.texts), JSON.stringify({ n: back.n }));
    await D.page.reload(); await D.page.waitForSelector('#open-coach'); await openCoach(D.page);
    ok('m3 reload keeps m3 history and opt-in', await D.page.$$eval('#coach13-log .c13__msg', n => n.length) === 2 && await D.page.evaluate(() => document.getElementById('coach13-ai').checked));
    ok('no page errors (C, D)', C.errors.length === 0 && D.errors.length === 0, C.errors.concat(D.errors).slice(0, 3).join(' / '));
    await C.ctx.close(); await D.ctx.close();

    // every request recorded: the only non-local host ever contacted is the mock Crew Worker
    const hosts = [...new Set(reqLog.map(r => new URL(r.url).origin))].sort();
    ok('all requests recorded; hosts = local app + mock Crew only', hosts.every(h => h === 'http://127.0.0.1:' + PORT || h === MOCK), hosts.join(', '));
    fs.writeFileSync(path.join(SHOTS, 'requests.json'), JSON.stringify(reqLog.map(r => ({ tag: r.tag, method: r.method, url: r.url, body: r.url.startsWith(MOCK) ? r.body : undefined })), null, 1));
  } catch (err) {
    ok('suite ran to the end', false, err && (err.stack || err.message));
  } finally {
    await browser.close(); server.close();
  }
  const failed = results.filter(r => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} passed` + (failed.length ? ' · FAILED: ' + failed.map(f => f.name).join('; ') : ''));
  process.exit(failed.length ? 1 : 0);
})();
