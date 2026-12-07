// v13 phase plan check (Mac WebKit, iPhone 390x844 and 360x780, fake Darwin time). Synthetic data only.
// node scripts/v13-plan-check.cjs   (serves on port 8172 only)
// Covers: fresh profile -> "No phase plan"; presets (Cut today 8 weeks + Maintain 4 weeks); saving never changes
// targets; Apply changes them from today only, Undo restores; Not now; custom dates; Settings list + edit; rollover
// across Darwin midnight to the review date; 9 missed days; Extend 2 weeks; Start next; reload persistence; legacy pin
// on the populated v12i fixture (idempotent); layout (no sideways scroll, Log meal above the fold); no page errors.
const fs = require('node:fs'), path = require('node:path');
const H = require('./harness13.cjs');
const PORT = 8172, URL0 = 'http://127.0.0.1:' + PORT + '/';
const SHOTS = process.env.SHOTS || '/private/tmp/claude-501/s/845363224592/scratchpad/v13b-shots';
const results = [];
const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass, info }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' · ' + info : '')); };
const shift = (key, n) => { const d = new Date(key + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const G = (page, key) => page.evaluate(k => { const g = CHADApp.goals(k || CHADApp.dayKey()); return [g.target, g.proteinGoal, g.carbsGoal, g.fatGoal]; }, key);
const plan = page => page.evaluate(() => CHADApp.state().plan13);
const lineText = page => page.evaluate(() => { const l = document.getElementById('plan13-line'); return l && !l.hidden ? [...l.children].map(c => c.textContent).join(' | ') : null; });
const card = page => page.evaluate(() => { const c = document.getElementById('plan13-review'); return c && !c.hidden ? { kind: c.dataset.kind, text: c.textContent } : null; });
const tap = async (page, sel) => { await page.click(sel); await page.waitForTimeout(200); };
const btnIn = (page, scope, name) => page.locator(scope).getByRole('button', { name, exact: true });
const undo = async page => { await page.getByRole('button', { name: /^Undo/ }).first().click(); await page.waitForTimeout(250); };
const chip = (page, group, value) => tap(page, `#plan13-sheet [aria-label="${group}"] [data-value="${value}"]`);
async function fold(page) {
  return page.evaluate(() => {
    const b = document.querySelector('#today13 .t13__log'), r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const cardEl = document.getElementById('today13').getBoundingClientRect();
    return { bottom: Math.round(r.bottom), vh: innerHeight, covered: !(hit === b || b.contains(hit)), scrollY, cardTop: Math.round(cardEl.top), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
  });
}
const lineFits = page => page.evaluate(() => { const l = document.getElementById('plan13-line'); return { h: Math.round(l.getBoundingClientRect().height), clipped: [...l.children].filter(c => c.scrollWidth > c.clientWidth + 1).map(c => c.textContent) }; });

async function open(browser, { time, seed, scheme = 'light', viewport }) {
  const ctx = await H.context(browser, { colorScheme: scheme, ...(viewport ? { viewport } : {}) });
  await H.fakeTime(ctx, time);
  if (seed) await H.seed(ctx, seed);
  const page = await ctx.newPage(), errors = H.watch(page);
  await page.goto(URL0);
  return { ctx, page, errors };
}
// Today is ready when its focal card has rendered (a fresh phone with targets set and no go-tos has no Log button: v13h)
const ready = page => page.waitForSelector('#today13 .t13__next', { timeout: 10000 }).then(() => page.waitForTimeout(300));
// Any first-run overlay from other v13 modules (the quiz) is skipped so Today is reachable.
async function skipOverlays(page) {
  for (let i = 0; i < 6; i++) {
    const done = await page.evaluate(() => {
      const ov = [...document.querySelectorAll('[id^="quiz13"],[class*="quiz13"]')].find(n => n.getClientRects().length > 0 || n.open);
      if (!ov) return true;
      const b = [...ov.querySelectorAll('button')].find(x => /^(skip|not now|later|close|skip for now)/i.test((x.textContent || x.getAttribute('aria-label') || '').trim()));
      if (b) b.click(); else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return false;
    });
    if (done) return; await page.waitForTimeout(300);
  }
}
function synthetic({ goals, plan13, entries = true, start = '2026-10-01' }) {
  const e = [];
  if (entries) for (let i = 1; i <= 3; i++) { const day = shift('2026-12-07', -i); e.push({ id: 'syn-' + i, day, name: 'Test meal', kcal: 1500, protein: 150, carbs: 120, fat: 40, at: day + 'T03:00:00.000Z', meal: 'Lunch', source: 'manual' }); }
  return { schemaVersion: 5, journeyStartDate: start, phaseMode: 'custom', target: goals[0], proteinGoal: goals[1], carbsGoal: goals[2], fatGoal: goals[3], customGoals: goals, goalLog13: [{ from: '2000-01-01', settings: { phaseMode: 'custom', target: goals[0], proteinGoal: goals[1], carbsGoal: goals[2], fatGoal: goals[3], customGoals: goals } }], entries: e, plan13, goto12: H.GOTO };   // v13: no built-in go-tos; seed the synthetic qa-* list so Today has its Log button
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await H.serve(PORT), browser = await H.launch();
  const T = '2026-12-07';
  try {
    /* 1) Fresh phone: pick a profile, no plan, then build one with presets. */
    let { ctx, page, errors } = await open(browser, { time: T + 'T12:00:00+09:30' });
    await page.waitForSelector('.ob13__pick', { timeout: 10000 });
    await page.click('.ob13__pick >> text=Dream'); await page.waitForTimeout(400);
    await skipOverlays(page); await ready(page);
    ok('context mode', true, ctx.mode);
    const g0 = await G(page);
    ok('fresh: line says No phase plan', /No phase plan · Set one up/.test(await lineText(page) || ''), await lineText(page));
    const p0 = await plan(page);
    ok('fresh: no phases, pinned once', p0 && p0.phases.length === 0 && p0.pinnedOn === T, JSON.stringify(p0));
    // Escape closes the editor; focus goes to its heading.
    await tap(page, '#plan13-line');
    let dlg = await page.evaluate(() => { const d = document.getElementById('plan13-sheet'); return { open: d?.open, role: d?.getAttribute('role'), modal: d?.getAttribute('aria-modal'), focus: document.activeElement?.id }; });
    ok('editor opens as a modal dialog with focus on its heading', dlg.open && dlg.role === 'dialog' && dlg.modal === 'true' && dlg.focus === 'p13-title', JSON.stringify(dlg));
    const ring = await page.evaluate(() => { const t = document.getElementById('p13-title'), c = document.querySelector('#plan13-sheet .p13-chip'); return { outline: getComputedStyle(t).outlineStyle, chipPad: c && getComputedStyle(c).paddingLeft }; });
    ok('regression: no stray focus box on the heading; chip padding on the 4/8 scale', ring.outline === 'none' && ring.chipPad === '16px', JSON.stringify(ring));
    const yellow = await page.evaluate(() => [...document.querySelectorAll('#plan13-sheet button')].filter(b => getComputedStyle(b).backgroundColor.replace(/\s/g, '') === 'rgb(252,228,36)').map(b => b.textContent));
    ok('editor has one yellow button: Save plan', yellow.length === 1 && yellow[0] === 'Save plan', yellow.join());
    await page.keyboard.press('Escape'); await page.waitForTimeout(450);
    ok('Escape closes the editor', !(await page.evaluate(() => document.getElementById('plan13-sheet').open)));
    // Cut from today, 8 weeks; then Maintain 4 weeks.
    await tap(page, '#plan13-line');
    await tap(page, '#plan13-sheet .p13-kind[data-kind="cut"]');
    await chip(page, 'Start', 'today'); await chip(page, 'Length', '8');
    for (const [k, v] of [['kcal', '2000'], ['p', '210'], ['c', '180'], ['f', '55']]) await page.fill('#p13-a-' + k, v);
    await chip(page, 'Next phase', 'maintain'); await chip(page, 'Next phase length', '4');
    for (const [k, v] of [['kcal', '2500'], ['p', '190'], ['c', '280'], ['f', '70']]) await page.fill('#p13-b-' + k, v);
    await page.evaluate(() => { document.getElementById('plan13-sheet').querySelector('.p13-body').scrollTop = 0; });
    await page.screenshot({ path: path.join(SHOTS, 'plan-editor-light.png') });
    await page.evaluate(() => { const b = document.getElementById('plan13-sheet').querySelector('.p13-body'); b.scrollTop = b.scrollHeight; });
    await page.screenshot({ path: path.join(SHOTS, 'plan-editor-light-next.png') });
    const sheetOver = await page.evaluate(() => { const s = document.getElementById('plan13-sheet'); return [...s.querySelectorAll('*')].filter(n => n.getBoundingClientRect().right > innerWidth + 0.5).map(n => n.className).slice(0, 3); });
    ok('editor fits 390 wide', sheetOver.length === 0, sheetOver.join());
    await tap(page, '#p13-save'); await page.waitForTimeout(300);
    let p1 = await plan(page);
    const cut = p1.phases[0], mt = p1.phases[1];
    ok('plan saved: Cut today 8 weeks + Maintain 4 weeks', p1.phases.length === 2 && cut.kind === 'cut' && cut.from === T && cut.review === shift(T, 55) && eq(cut.targets, [2000, 210, 180, 55]) && mt.kind === 'maintain' && mt.from === shift(T, 56) && mt.review === shift(T, 56 + 27) && eq(mt.targets, [2500, 190, 280, 70]), JSON.stringify(p1.phases.map(p => [p.kind, p.from, p.review, p.targets.join('/')])));
    ok('saving the plan did not change targets', eq(await G(page), g0), JSON.stringify(await G(page)));
    ok('Cut not started until confirmed', !cut.startedOn);
    let c1 = await card(page);
    ok('confirm card: Start Cut targets?', c1?.kind === 'confirm' && /Start Cut targets\?/.test(c1.text) && /2,000 kcal/.test(c1.text), c1?.text);
    ok('Today line: a pending phase says targets not applied (regression: no day count before Apply)', (await lineText(page)) === 'CUT · targets not applied · review Sun 31 Jan | Next: Maintain from 1 Feb', await lineText(page));
    let f = await fold(page);
    ok('390x844: focal card + Log meal fully visible with the card, no sideways scroll', f.bottom <= f.vh && !f.covered && f.scrollY === 0 && f.sw <= f.cw, JSON.stringify(f));
    let lf = await lineFits(page);
    ok('390: plan line is 48px and not clipped', lf.h === 48 && !lf.clipped.length, JSON.stringify(lf));
    const yellowsToday = await page.evaluate(() => [...document.querySelectorAll('#today button')].filter(b => b.offsetParent && getComputedStyle(b).backgroundColor.replace(/\s/g, '') === 'rgb(252,228,36)').map(b => b.textContent));
    ok('Today keeps one yellow (Take food photo; Log meal is quiet, design rule 2)', yellowsToday.length === 1 && /Take food photo/.test(yellowsToday[0]), yellowsToday.join());
    await page.screenshot({ path: path.join(SHOTS, 'plan-today-confirm-light.png') });
    // Not now: hidden for today, also after a reload.
    await tap(page, '#plan13-review >> text=Not now');
    ok('Not now hides the card', !(await card(page)));
    await page.reload(); await ready(page);
    ok('Not now holds after reload', !(await card(page)) && eq(await G(page), g0));
    await page.evaluate(() => localStorage.removeItem('chad.plan13.notNow')); await page.reload(); await ready(page);
    ok('card back when not snoozed', (await card(page))?.kind === 'confirm');
    // Apply: from today only; yesterday keeps its goals; Undo restores.
    const yesterday = shift(T, -1), gy = await G(page, yesterday);
    await tap(page, '#plan13-review >> text=Apply targets');
    ok('Apply sets targets from today', eq(await G(page), [2000, 210, 180, 55]), JSON.stringify(await G(page)));
    ok('yesterday keeps its goals', eq(await G(page, yesterday), gy));
    p1 = await plan(page);
    ok('Cut marked started today; card gone', p1.phases[0].startedOn === T && !(await card(page)));
    await undo(page);
    ok('Undo restores targets and the card', eq(await G(page), g0) && !(await plan(page)).phases[0].startedOn && (await card(page))?.kind === 'confirm');
    await tap(page, '#plan13-review >> text=Apply targets');
    ok('Apply again', eq(await G(page), [2000, 210, 180, 55]));
    // Settings: list, add a later cut with custom dates (date inputs), edit persists.
    await page.click('#open-settings'); await page.waitForTimeout(300);
    let rows = await page.$$eval('#plan13-settings .p13-row[data-phase]', rs => rs.map(r => r.textContent));
    ok('Settings lists every phase with dates and targets', rows.length === 2 && /Cut/.test(rows[0]) && /31 Jan/.test(rows[0]) && /2,000 kcal/.test(rows[0]) && /Maintain/.test(rows[1]), rows.join(' / '));
    const order = await page.evaluate(() => document.getElementById('phase-settings').nextElementSibling?.id);
    ok('Phase plan group sits after Phase dates', order === 'plan13-settings', order);
    const legacyUi = await page.evaluate(() => { const o = document.querySelector('#phase option[value="auto"]'); return { dates: getComputedStyle(document.getElementById('phase-settings')).display, auto: o.disabled && o.hidden }; });
    ok('regression: old Phase dates hidden and Automatic not offered once a plan exists', legacyUi.dates === 'none' && legacyUi.auto, JSON.stringify(legacyUi));
    await tap(page, '#plan13-settings [data-p13="add"]');
    await tap(page, '#plan13-sheet .p13-kind[data-kind="cut"]');
    await chip(page, 'Start', 'pick'); await page.fill('#p13-from', '2027-03-08'); await page.waitForTimeout(150);
    await chip(page, 'Length', 'pick'); await page.fill('#p13-review', '2027-04-25'); await page.waitForTimeout(150);
    const hint = await page.$$eval('#plan13-sheet .p13-hint', h => h.map(x => x.textContent).join(' | '));
    ok('custom dates show in the editor', /Mon 8 Mar/.test(hint) && /Sun 25 Apr/.test(hint) && /7 weeks/.test(hint), hint);
    await tap(page, '#p13-save'); await page.waitForTimeout(300);
    let p2 = await plan(page);
    ok('custom-date Cut saved', p2.phases.length === 3 && p2.phases[2].kind === 'cut' && p2.phases[2].from === '2027-03-08' && p2.phases[2].review === '2027-04-25' && !p2.phases[2].startedOn, JSON.stringify(p2.phases.map(p => [p.kind, p.from, p.review])));
    await page.screenshot({ path: path.join(SHOTS, 'plan-settings-light.png') });
    // Edit Maintain to 8 weeks: the later Cut moves along, keeping its length.
    await tap(page, `#plan13-settings [data-p13="edit-${mt.id}"]`);
    await chip(page, 'Length', '8');
    await tap(page, '#p13-save'); await page.waitForTimeout(300);
    p2 = await plan(page);
    // The Cut is Maintain's next phase in the editor: it now starts the day after, and keeps its picked review date.
    ok('edit persists; next phase follows on, picked review kept', p2.phases[1].review === shift(mt.from, 55) && p2.phases[2].from === shift(mt.from, 56) && p2.phases[2].review === '2027-04-25', JSON.stringify(p2.phases.map(p => [p.kind, p.from, p.review])));
    ok('editing a future phase does not touch targets', eq(await G(page), [2000, 210, 180, 55]));
    await page.click('#close-settings'); await page.waitForTimeout(300);
    ok('Today line shows next cut start', (await lineText(page)) === 'CUT · day 1 of 56 · 55 days left · review Sun 31 Jan | Next: Maintain from 1 Feb · next cut ' + (() => { const d = new Date(shift(mt.from, 56) + 'T12:00:00Z'); return d.getUTCDate() + ' ' + d.toLocaleString('en-AU', { month: 'short', timeZone: 'UTC' }); })(), await lineText(page));
    await page.reload(); await ready(page);
    ok('reload keeps plan, targets and line', eq(await plan(page), p2) && eq(await G(page), [2000, 210, 180, 55]) && /next cut/.test(await lineText(page) || ''));
    // Edit a running phase's targets: no change until Apply.
    await tap(page, '#plan13-line'); await page.fill('#p13-a-kcal', '1950'); await tap(page, '#p13-save'); await page.waitForTimeout(300);
    c1 = await card(page);
    ok('edited running targets wait for Apply', eq(await G(page), [2000, 210, 180, 55]) && c1?.kind === 'confirm' && /1,950 kcal/.test(c1.text), c1?.text);
    await tap(page, '#plan13-review >> text=Apply targets');
    ok('Apply edited targets', eq(await G(page), [1950, 210, 180, 55]) && !(await card(page)));
    ok('no page errors (fresh flow)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    /* 1b) Quiz hand-off: targets already applied, open({confirmed:true}) marks the phase started today; no card. */
    ({ ctx, page, errors } = await open(browser, { time: T + 'T12:00:00+09:30', seed: { 'rec-calories-v1': JSON.stringify(synthetic({ goals: [2700, 200, 320, 70], plan13: { v: 1, phases: [], pinnedOn: T } })), 'chad.profile13': JSON.stringify({ memberId: 'm2', at: '2026-11-01T00:00:00.000Z' }) } }));
    await ready(page);
    await page.evaluate(() => { CHADApp.setGoals([2100, 180, 200, 60], { label: 'Targets saved' }); CHADPlan13.open({ kind: 'cut', targets: [2100, 180, 200, 60], confirmed: true }); });
    await page.waitForTimeout(300);
    const qv = await page.evaluate(() => [document.querySelector('#plan13-sheet .p13-kind[aria-pressed="true"]')?.dataset.kind, document.getElementById('p13-a-kcal').value]);
    ok('quiz hand-off: editor preset with kind and targets', qv[0] === 'cut' && qv[1] === '2100', JSON.stringify(qv));
    await tap(page, '#p13-save'); await page.waitForTimeout(300);
    const qp = await plan(page);
    ok('quiz hand-off: phase started today, no confirm card, targets kept', qp.phases[0]?.startedOn === T && !(await card(page)) && eq(await G(page), [2100, 180, 200, 60]), JSON.stringify(qp.phases));
    ok('no page errors (quiz hand-off)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    /* 1c) Regression: in the quiz hand-off, edited targets or a different kind are NOT marked started; Today asks first. */
    const QA = { age: 30, sex: 'male', height: 180, weight: 80, activity: 'moderate', goal: 'lose' };
    const seedQ = { 'rec-calories-v1': JSON.stringify({ ...synthetic({ goals: [2700, 200, 320, 70], plan13: { v: 1, phases: [], pinnedOn: T } }), quiz13: { path: 'suggest', answers: QA } }), 'chad.profile13': JSON.stringify({ memberId: 'm3', at: '2026-11-01T00:00:00.000Z' }) };
    ({ ctx, page, errors } = await open(browser, { time: T + 'T12:00:00+09:30', seed: seedQ }));
    await ready(page);
    const QT = [2350, 130, 310, 65];
    await page.evaluate(t => { CHADApp.setGoals(t, { label: 'Targets saved' }); CHADPlan13.open({ kind: 'cut', targets: t, confirmed: true, from: 'quiz' }); }, QT);
    await page.waitForTimeout(300);
    await page.fill('#p13-a-kcal', '1500'); await tap(page, '#p13-save'); await page.waitForTimeout(300);
    let qe = await plan(page), qc = await card(page);
    ok('hand-off, kcal edited: phase not started, goals stay the quiz ones, card asks to start', !qe.phases[0].startedOn && eq(await G(page), QT) && qc?.kind === 'confirm' && /Start Cut targets\?/.test(qc.text) && /1,500 kcal/.test(qc.text), JSON.stringify(qe.phases) + ' ' + (qc?.text || 'no card'));
    ok('hand-off, kcal edited: line says targets not applied', /^CUT · targets not applied · review/.test(await lineText(page) || ''), await lineText(page));
    await tap(page, '#plan13-review >> text=Apply targets');
    ok('hand-off, kcal edited: Apply puts the edited numbers in force', eq(await G(page), [1500, 130, 310, 65]) && (await plan(page)).phases[0].startedOn === T && !(await card(page)));
    await ctx.close();
    ({ ctx, page, errors } = await open(browser, { time: T + 'T12:00:00+09:30', seed: seedQ }));
    await ready(page);
    await page.evaluate(t => { CHADApp.setGoals(t, { label: 'Targets saved' }); CHADPlan13.open({ kind: 'cut', targets: t, confirmed: true, from: 'quiz' }); }, QT);
    await page.waitForTimeout(300);
    await tap(page, '#plan13-sheet .p13-kind[data-kind="bulk"]'); await tap(page, '#p13-save'); await page.waitForTimeout(300);
    qe = await plan(page); qc = await card(page);
    ok('hand-off, kind changed to Bulk: not started, cut numbers stay, card asks Start Bulk targets?', qe.phases[0].kind === 'bulk' && !qe.phases[0].startedOn && eq(await G(page), QT) && /Start Bulk targets\?/.test(qc?.text || '') && /^BULK · targets not applied/.test(await lineText(page) || ''), JSON.stringify(qe.phases) + ' ' + (await lineText(page)));
    ok('no page errors (hand-off edits)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    /* 1d) Regression: a new phase saved from today replaces a phase that also starts today (quiz rerun from Settings). */
    const tieSeed = { 'rec-calories-v1': JSON.stringify(synthetic({ goals: [1900, 220, 150, 45], plan13: { v: 1, pinnedOn: T, phases: [{ id: 'tie-cut', kind: 'cut', from: T, review: shift(T, 55), targets: [1900, 220, 150, 45], startedOn: T }] } })), 'chad.profile13': JSON.stringify({ memberId: 'm4', at: '2026-11-01T00:00:00.000Z' }) };
    ({ ctx, page, errors } = await open(browser, { time: T + 'T12:00:00+09:30', seed: tieSeed }));
    await ready(page);
    const BT = [2900, 130, 415, 80];
    await page.evaluate(t => { CHADApp.setGoals(t, { label: 'Targets saved' }); CHADPlan13.open({ kind: 'bulk', targets: t, confirmed: true, from: 'quiz' }); }, BT);
    await page.waitForTimeout(300); await tap(page, '#p13-save'); await page.waitForTimeout(300);
    const tp = await plan(page);
    ok('tie: the new Bulk replaces the Cut that started today; started today, no startedOn before its start', tp.phases.length === 1 && tp.phases[0].kind === 'bulk' && tp.phases[0].from === T && tp.phases[0].startedOn === T && tp.phases.every(p => !p.startedOn || p.startedOn >= p.from), JSON.stringify(tp.phases.map(p => [p.kind, p.from, p.review, p.startedOn || ''])));
    ok('tie: line says Bulk day 1, no card', /^BULK · day 1 of 56/.test(await lineText(page) || '') && !(await card(page)) && eq(await G(page), BT), await lineText(page));

    /* 1e) Regression: a review date on or before the start is refused (no silent swap), and the sheet stays open. */
    const tieBefore = await plan(page);
    await tap(page, '#plan13-line'); await chip(page, 'Length', 'pick');
    await page.fill('#p13-review', shift(T, -6)); await page.waitForTimeout(150);
    const rv = await page.evaluate(() => ({ value: document.getElementById('p13-review').value, hint: [...document.querySelectorAll('#plan13-sheet .p13-hint')].map(h => h.textContent).join(' | ') }));
    ok('picked review date is kept as typed, hint warns', rv.value === shift(T, -6) && /Pick a review date after/.test(rv.hint), JSON.stringify(rv));
    await tap(page, '#p13-save');
    const rs = await page.evaluate(() => ({ open: document.getElementById('plan13-sheet').open, err: document.getElementById('p13-error')?.textContent }));
    ok('save refuses a review before the start; sheet stays open; plan unchanged', rs.open && /review date must be after the start/.test(rs.err || '') && eq(await plan(page), tieBefore), JSON.stringify(rs));

    /* 1f) Regression: storage full keeps the sheet open with what was typed; nothing is lost or half-saved. */
    await chip(page, 'Length', '12'); await page.fill('#p13-a-kcal', '2950');
    const rawBefore = await page.evaluate(() => localStorage.getItem('rec-calories-v1'));
    await page.evaluate(() => { window.__setItem = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'rec-calories-v1') throw new DOMException('full', 'QuotaExceededError'); return window.__setItem.call(this, k, v); }; });
    await tap(page, '#p13-save');
    const full = await page.evaluate(() => ({ open: document.getElementById('plan13-sheet').open, err: document.getElementById('p13-error')?.textContent, kcal: document.getElementById('p13-a-kcal')?.value, raw: localStorage.getItem('rec-calories-v1') }));
    ok('storage full: sheet stays open with the error and the typed value; journal unchanged', full.open && /Could not save/.test(full.err || '') && full.kcal === '2950' && full.raw === rawBefore, JSON.stringify({ ...full, raw: full.raw === rawBefore }));
    await page.evaluate(() => { Storage.prototype.setItem = window.__setItem; });
    await tap(page, '#p13-save');
    const saved12 = await plan(page);
    ok('storage back: the same save works and closes', !(await page.evaluate(() => document.getElementById('plan13-sheet').open)) && saved12.phases[0].review === shift(T, 83) && saved12.phases[0].targets[0] === 2950, JSON.stringify(saved12.phases));
    ok('no page errors (tie, review date, storage full)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    /* 2) Rollover across Darwin midnight to the review date, then reload. */
    const OLD = [2000, 210, 180, 55], NEXT = [2500, 190, 280, 70];
    const runPlan = { v: 1, pinnedOn: '2026-11-01', phases: [{ id: 'syn-cut', kind: 'cut', from: '2026-11-01', review: '2026-12-08', targets: OLD, startedOn: '2026-11-01' }, { id: 'syn-mt', kind: 'maintain', from: '2026-12-09', review: '2027-01-05', targets: NEXT }, { id: 'syn-cut2', kind: 'cut', from: '2027-01-06', review: '2027-02-02', targets: OLD }] };
    const seed2 = { 'rec-calories-v1': JSON.stringify(synthetic({ goals: OLD, plan13: runPlan })), 'chad.profile13': JSON.stringify({ memberId: 'm3', at: '2026-11-01T00:00:00.000Z' }) };
    ({ ctx, page, errors } = await open(browser, { time: '2026-12-07T23:59:00+09:30', seed: seed2 }));
    await ready(page);
    ok('before midnight: no card, 1 day left', !(await card(page)) && /^CUT · day 37 of 38 · 1 day left · review Tue 8 Dec \| Next: Maintain from 9 Dec · next cut 6 Jan$/.test(await lineText(page) || ''), await lineText(page));
    await page.clock.fastForward('02:00'); await page.waitForTimeout(400);
    const k2 = await page.evaluate(() => CHADApp.dayKey());
    let c2 = await card(page);
    ok('rollover: review card appears without reload', k2 === '2026-12-08' && c2?.kind === 'review' && /Review today/.test(c2.text) && /Start Maintain/.test(c2.text), k2 + ' ' + (c2?.text || 'no card'));
    ok('rollover: line says last day', /CUT · day 38 of 38 · last day · review today/.test(await lineText(page) || ''), await lineText(page));
    ok('rollover: targets unchanged', eq(await G(page), OLD));
    await page.reload(); await ready(page);
    ok('rollover: card still there after reload', (await card(page))?.kind === 'review');
    f = await fold(page);
    ok('390x844: Log meal visible with the review card', f.bottom <= f.vh && !f.covered && f.scrollY === 0, JSON.stringify(f));
    await page.screenshot({ path: path.join(SHOTS, 'plan-today-review-light.png') });
    ok('no page errors (rollover)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    /* 3) Missed dates: 9 days past the review date. */
    ({ ctx, page, errors } = await open(browser, { time: '2026-12-17T09:00:00+09:30', seed: seed2, scheme: 'dark' }));
    await ready(page);
    let c3 = await card(page);
    ok('missed: Review due since Tue 8 Dec', c3?.kind === 'review' && /Review due since Tue 8 Dec/.test(c3.text), c3?.text);
    ok('missed: line says review due; next phase waits for a tap (regression: no past "from" date)', /^CUT · review due since Tue 8 Dec \| Next: Maintain · waits for your tap · next cut 6 Jan$/.test(await lineText(page) || ''), await lineText(page));
    ok('missed: targets still old', eq(await G(page), OLD));
    f = await fold(page);
    ok('dark 390x844: Log meal visible with the review card', f.bottom <= f.vh && !f.covered && f.sw <= f.cw, JSON.stringify(f));
    await page.screenshot({ path: path.join(SHOTS, 'plan-today-overdue-dark.png') });
    // Extend 2 weeks moves the review (from today, as it was overdue); the next phases move along.
    await tap(page, '#plan13-review >> text=Extend 2 weeks');
    let p3 = await plan(page);
    ok('Extend 2 weeks moves review', p3.phases[0].review === '2026-12-31' && p3.phases[1].from === '2027-01-01' && p3.phases[1].review === shift('2027-01-01', 27) && !(await card(page)) && eq(await G(page), OLD), JSON.stringify(p3.phases.map(p => [p.from, p.review])));
    await undo(page);
    p3 = await plan(page);
    ok('Extend Undo', eq(p3, runPlan) && (await card(page))?.kind === 'review', JSON.stringify(p3.phases.map(p => [p.from, p.review])));
    await tap(page, '#plan13-review >> text=Start Maintain');
    ok('Start Maintain: targets from today', eq(await G(page), NEXT), JSON.stringify(await G(page)));
    const skipped = [];
    for (let d = '2026-12-08'; d <= '2026-12-16'; d = shift(d, 1)) skipped.push(eq(await G(page, d), OLD));
    ok('skipped days keep the old goals', skipped.every(Boolean), skipped.join());
    p3 = await plan(page);
    ok('plan: Cut ran until yesterday, Maintain from today for its full 28 days (regression: a late tap no longer shortens it), later Cut moved along', p3.phases[0].review === '2026-12-16' && p3.phases[1].from === '2026-12-17' && p3.phases[1].startedOn === '2026-12-17' && p3.phases[1].review === '2027-01-13' && p3.phases[2].from === '2027-01-14' && p3.phases[2].review === '2027-02-10' && !(await card(page)), JSON.stringify(p3.phases.map(p => [p.from, p.review, p.startedOn || ''])));
    ok('line after start', /^MAINTAIN · day 1 of 28 · 27 days left · review Wed 13 Jan \| Next: Cut from 14 Jan$/.test(await lineText(page) || ''), await lineText(page));
    await undo(page);
    ok('Start Undo restores targets and plan', eq(await G(page), OLD) && eq(await plan(page), runPlan));
    await tap(page, '#plan13-review >> text=Start Maintain');
    await page.reload(); await ready(page);
    ok('reload keeps the started phase', eq(await G(page), NEXT) && (await plan(page)).phases[1].startedOn === '2026-12-17' && !(await card(page)));
    ok('no page errors (missed)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    /* 3b) No next phase: Keep going 4 weeks; Plan next phase opens the editor. */
    const solo = { v: 1, phases: [{ id: 'solo', kind: 'bulk', from: '2026-10-01', review: '2026-12-01', targets: NEXT, startedOn: '2026-10-01' }] };
    ({ ctx, page, errors } = await open(browser, { time: T + 'T10:00:00+09:30', seed: { 'rec-calories-v1': JSON.stringify(synthetic({ goals: NEXT, plan13: solo })), 'chad.profile13': JSON.stringify({ memberId: 'm4', at: '2026-10-01T00:00:00.000Z' }) } }));
    await ready(page);
    c3 = await card(page);
    ok('no next: Keep going + Plan next phase', /Keep going 4 weeks/.test(c3?.text || '') && /Plan next phase/.test(c3?.text || ''), c3?.text);
    await tap(page, '#plan13-review >> text=Keep going 4 weeks');
    ok('Keep going 4 weeks: review today + 28', (await plan(page)).phases[0].review === shift(T, 28) && !(await card(page)) && eq(await G(page), NEXT));
    await undo(page);
    await tap(page, '#plan13-review >> text=Plan next phase');
    const kindPicked = await page.evaluate(() => [document.getElementById('plan13-sheet').open, document.querySelector('#plan13-sheet .p13-kind[aria-pressed="true"]')?.dataset.kind]);
    ok('Plan next phase opens the editor (after a bulk: cut)', kindPicked[0] && kindPicked[1] === 'cut', JSON.stringify(kindPicked));
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    ok('no page errors (no next)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    /* 4) Legacy pin on the populated v12i fixture (existing install, auto phases). */
    const fx = H.fixture(), legacyJ = JSON.parse(fx['rec-calories-v1']);
    ({ ctx, page, errors } = await open(browser, { time: T + 'T12:00:00+09:30', seed: fx }));
    await ready(page);
    const days = []; for (let d = legacyJ.journeyStartDate; d <= T; d = shift(d, 1)) days.push(d);
    const cmp = await page.evaluate(({ j, days }) => days.map(d => { const a = CHADQuest.goals(j, d), b = CHADApp.goals(d); return [d, a.target, b.target, a.proteinGoal === b.proteinGoal && a.carbsGoal === b.carbsGoal && a.fatGoal === b.fatGoal]; }), { j: legacyJ, days });
    const bad = cmp.filter(([, a, b, m]) => a !== b || !m);
    ok('legacy: today unchanged [2700,200,320,70]', eq(await G(page), [2700, 200, 320, 70]), JSON.stringify(await G(page)));
    ok('legacy: every past day keeps its goals', bad.length === 0 && cmp.length > 50, cmp.length + ' days, mismatches ' + JSON.stringify(bad.slice(0, 3)));
    const s1 = await page.evaluate(() => { const s = CHADApp.state(); return { mode: s.phaseMode, log: s.goalLog13, plan: s.plan13, entries: s.entries.length }; });
    ok('legacy: plan from the old schedule, current phase started today', s1.mode === 'custom' && s1.plan.pinnedOn === T && eq(s1.plan.phases.map(p => [p.kind, p.name || '', p.from, p.review, p.startedOn || '']), [['cut', '', legacyJ.journeyStartDate, '2026-12-06', legacyJ.journeyStartDate], ['maintain', 'Reset', '2026-12-07', '2026-12-13', T], ['bulk', '', '2026-12-14', '2027-05-02', '']]) && s1.entries === legacyJ.entries.length, JSON.stringify(s1.plan.phases.map(p => [p.kind, p.from, p.review, p.startedOn])));
    const raw = await page.evaluate(() => JSON.parse(localStorage.getItem('rec-calories-v1')));
    const altered = Object.keys(legacyJ).filter(k => JSON.stringify(raw[k]) !== JSON.stringify(legacyJ[k]));
    ok('legacy: pin only adds (every saved journal field unchanged)', altered.length === 0, 'altered: ' + altered.join(', ') + ' · added: ' + Object.keys(raw).filter(k => !(k in legacyJ)).join(', '));
    ok('legacy: no toast for the silent pin', !(await page.evaluate(() => [...document.querySelectorAll('.ch-toast')].some(t => t.offsetParent && /Undo/.test(t.textContent)))));
    ok('legacy: line', /^RESET · day 1 of 7 · 6 days left · review Sun 13 Dec \| Next: Bulk from 14 Dec$/.test(await lineText(page) || ''), await lineText(page));
    ok('legacy: hero shows the in-force phase (regression: not Custom goals)', /^Reset · 6d left/.test(await page.locator('#phase-line').textContent()), await page.locator('#phase-line').textContent());
    const rawPinned = await page.evaluate(() => localStorage.getItem('rec-calories-v1'));
    for (let i = 0; i < 2; i++) { await page.reload(); await ready(page); }
    ok('legacy: journal byte-identical after 2 reloads (pin writes once)', rawPinned === await page.evaluate(() => localStorage.getItem('rec-calories-v1')));
    const s2 = await page.evaluate(() => { const s = CHADApp.state(); return { mode: s.phaseMode, log: s.goalLog13, plan: s.plan13, entries: s.entries.length }; });
    ok('legacy: pin is idempotent across 2 reloads', eq(s1, s2));
    // A week later the targets stay Reset until Start Bulk is tapped.
    await page.clock.fastForward(7 * 24 * 3600 * 1000); await page.reload(); await ready(page);
    const k4 = await page.evaluate(() => CHADApp.dayKey());
    c3 = await card(page);
    ok('legacy 14 Dec: targets stay Reset', k4 === '2026-12-14' && eq(await G(page), [2700, 200, 320, 70]), k4 + ' ' + JSON.stringify(await G(page)));
    ok('legacy 14 Dec: hero says Reset · review due (no silent Bulk)', /^Reset · review due/.test(await page.locator('#phase-line').textContent()), await page.locator('#phase-line').textContent());
    ok('legacy 14 Dec: review card offers Start Bulk', c3?.kind === 'review' && /Start Bulk/.test(c3.text) && /Review due since Sun 13 Dec/.test(c3.text), c3?.text);
    await page.screenshot({ path: path.join(SHOTS, 'plan-legacy-1214-light.png') });
    await tap(page, '#plan13-review >> text=Start Bulk');
    ok('legacy: Start Bulk applies from today only', eq(await G(page), [3000, 200, 370, 80]) && eq(await G(page, '2026-12-13'), [2700, 200, 320, 70]) && eq(await G(page, '2026-12-01'), [1900, 220, 150, 45]));
    // Regression: a later phaseEnds change (the old Phase dates form, now hidden) can never rewrite past days' goals.
    const pastDays = days.filter(d => d < '2026-12-14');
    const pastBefore = await page.evaluate(ds => ds.map(d => { const g = CHADApp.goals(d); return [g.target, g.proteinGoal, g.carbsGoal, g.fatGoal]; }), pastDays);
    await page.evaluate(() => CHADApp.save({ ...CHADApp.state(), phaseEnds: ['2026-11-15', '2026-11-22', '2027-05-02'] }));
    const pastAfter = await page.evaluate(ds => ds.map(d => { const g = CHADApp.goals(d); return [g.target, g.proteinGoal, g.carbsGoal, g.fatGoal]; }), pastDays);
    const flipped = pastDays.filter((d, i) => !eq(pastBefore[i], pastAfter[i]));
    ok('legacy: editing phaseEnds later leaves every past day goal as it was', flipped.length === 0 && pastDays.length > 50, pastDays.length + ' days, changed ' + flipped.slice(0, 3).join(','));
    // Regression (round 2): Custom goals saved mid-phase are what is in force from today. The hero says Custom goals (never
    // the phase's name over numbers that are not its own), the plan line shows the phase's targets as not applied, past
    // days keep their goals, and Undo puts Bulk back in force.
    await page.evaluate(() => CHADApp.setGoals([2100, 180, 200, 60], { label: 'Goals saved' })); await page.waitForTimeout(300);
    ok('custom goals mid-phase: in force from today only', eq(await G(page), [2100, 180, 200, 60]) && eq(await G(page, '2026-12-13'), [2700, 200, 320, 70]), JSON.stringify([await G(page), await G(page, '2026-12-13')]));
    ok('custom goals mid-phase: hero says Custom goals', /^Custom goals/.test(await page.locator('#phase-line').textContent()), await page.locator('#phase-line').textContent());
    ok('custom goals mid-phase: plan line says the phase targets are not applied', /targets not applied/.test(await lineText(page) || ''), await lineText(page));
    await undo(page);
    ok('custom goals mid-phase: Undo puts Bulk back in force', eq(await G(page), [3000, 200, 370, 80]) && /^Bulk/.test(await page.locator('#phase-line').textContent()), JSON.stringify(await G(page)) + ' ' + await page.locator('#phase-line').textContent());
    ok('no page errors (legacy)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    /* 4b) Regression (round 2): a guest (Friend slot, m4) whose targets are not set yet. Their pending days count protein against no goal
       (Crew points 0, never a borrowed goal); setting targets later applies from that day only, so the pending days
       (and their Crew points) never change; repeat opens are byte-identical. */
    // A guest on the shipped defaults who never picked targets or logged food (synthetic numbers).
    const guest = { 'rec-calories-v1': JSON.stringify({ schemaVersion: 5, journeyStartDate: '2026-11-20', target: 2100, proteinGoal: 150, carbsGoal: 220, fatGoal: 60, entries: [], questsV5: {} }), 'chad.profile13': JSON.stringify({ memberId: 'm4', at: '2026-12-01T00:00:00.000Z' }) };
    ({ ctx, page, errors } = await open(browser, { time: T + 'T12:00:00+09:30', seed: guest }));
    await page.waitForFunction(() => window.CHADApp && document.getElementById('today13')); await page.waitForTimeout(300);
    const gp = await page.evaluate(([k, y]) => ({ ready: CHADApp.targetsReady?.(CHADApp.state()), ready0: CHADApp.targetsReady?.(CHADApp.state(), k), protein: CHADApp.goals(k).proteinGoal, before: CHADApp.goals(y).proteinGoal, unreadable: /could not be read/.test(document.body.textContent) }), [T, shift(T, -1)]);
    ok('guest pending: targets not ready, today counts against no protein goal; the day before keeps its goal', gp.ready === false && gp.ready0 === false && gp.protein === 0 && gp.before > 0 && !gp.unreadable, JSON.stringify(gp));
    const gRaw = await page.evaluate(() => localStorage.getItem('rec-calories-v1'));
    await page.reload(); await page.waitForFunction(() => window.CHADApp); await page.waitForTimeout(300);
    ok('guest pending: second open byte-identical', gRaw === await page.evaluate(() => localStorage.getItem('rec-calories-v1')));
    await page.clock.fastForward(2 * 24 * 3600 * 1000); await page.reload(); await page.waitForFunction(() => window.CHADApp); await page.waitForTimeout(300);
    const T2 = await page.evaluate(() => CHADApp.dayKey());
    await page.evaluate(() => CHADApp.setGoals([2000, 180, 200, 60], { label: 'Targets saved' })); await page.waitForTimeout(300);
    const after = await page.evaluate(ks => ks.map(k => CHADApp.goals(k).proteinGoal), [shift(T, -1), T, shift(T, 1), T2]);
    ok('guest sets targets: from that day only; pending days keep no goal, earlier days keep theirs (Crew points unchanged)', T2 === shift(T, 2) && eq(after, [gp.before, 0, 0, 180]), T2 + ' ' + JSON.stringify(after));
    ok('guest sets targets: now ready', await page.evaluate(() => CHADApp.targetsReady?.(CHADApp.state()) !== false));
    // Regression (round 2 review): a day from before the guest set targets never shows 'Protein hit' or the old schedule's numbers.
    await page.evaluate(k => CHADUX.goTo(k), T); await page.waitForTimeout(250);
    const pend = await page.evaluate(() => ({ card: document.getElementById('today13')?.textContent || '', needs: document.getElementById('first').classList.contains('needs-targets'), hero: getComputedStyle(document.getElementById('left-line')).display }));
    ok('guest pending day: Today says no targets that day, no Protein hit, hero and rings hidden', /No targets that day/.test(pend.card) && !/Protein hit|2,700/.test(pend.card) && pend.needs && pend.hero === 'none', JSON.stringify(pend));
    await page.evaluate(k => CHADUX.goTo(k), T2); await page.waitForTimeout(250);
    ok('guest pending day: back on the set day, the focal card shows the new targets', !/No targets that day/.test(await page.locator('#today13').textContent()) && !(await page.evaluate(() => document.getElementById('first').classList.contains('needs-targets'))));
    const gRaw2 = await page.evaluate(() => localStorage.getItem('rec-calories-v1'));
    await page.reload(); await page.waitForFunction(() => window.CHADApp); await page.waitForTimeout(300);
    ok('guest sets targets: repeat open byte-identical, past days unchanged', gRaw2 === await page.evaluate(() => localStorage.getItem('rec-calories-v1')) && eq(await page.evaluate(([a, b]) => [a, b].map(k => CHADApp.goals(k).proteinGoal), [T, T2]), [0, 180]));
    // Regression (round 2 review): a late Undo of a target change (old Coach or toast button) is refused the next day and
    // after a later change, so yesterday's goals, their Crew points and the later change all stand (synthetic numbers).
    const late = await page.evaluate(() => { let u1 = null, u2 = null; CHADApp.setGoals([2100, 190, 210, 60], { toaster: (l, fn) => { u1 = u1 || fn; } }); CHADApp.setGoals([2200, 195, 220, 62], { toaster: (l, fn) => { u2 = u2 || fn; } }); window.__u1 = u1; window.__u2 = u2; return [typeof u1, typeof u2]; });
    const lateRaw = await page.evaluate(() => localStorage.getItem('rec-calories-v1'));
    await page.evaluate(() => window.__u1()); await page.waitForTimeout(150);
    ok('late Undo: an older target change cannot be undone after a later one', late[0] === 'function' && lateRaw === await page.evaluate(() => localStorage.getItem('rec-calories-v1')) && /no longer be undone/.test(await page.evaluate(() => document.body.textContent)), JSON.stringify(late));
    await page.clock.fastForward(24 * 3600 * 1000); await page.waitForTimeout(100);
    const T3 = await page.evaluate(() => CHADApp.dayKey());
    await page.evaluate(() => window.__u2()); await page.waitForTimeout(150);
    ok('late Undo: the next day, yesterday\'s target change cannot be undone (its goals and Crew points stand)', T3 === shift(T2, 1) && lateRaw === await page.evaluate(() => localStorage.getItem('rec-calories-v1')) && await page.evaluate(k => CHADApp.goals(k).proteinGoal, T2) === 195, T3);
    ok('no page errors (guest pending)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    /* 5) 360x780 light and dark: no sideways scroll on Today, Settings and the editor. */
    for (const scheme of ['light', 'dark']) {
      const pend = { v: 1, phases: [{ id: 'p360', kind: 'maintain', from: T, review: shift(T, 83), targets: [2600, 200, 300, 70] }, { id: 'p360b', kind: 'bulk', from: shift(T, 84), review: shift(T, 167), targets: [3000, 200, 370, 80] }, { id: 'p360c', kind: 'cut', from: shift(T, 168), review: shift(T, 223), targets: OLD }] };
      ({ ctx, page, errors } = await open(browser, { time: T + 'T12:00:00+09:30', scheme, viewport: { width: 360, height: 780 }, seed: { 'rec-calories-v1': JSON.stringify(synthetic({ goals: OLD, plan13: pend })), 'chad.profile13': JSON.stringify({ memberId: 'm2', at: '2026-11-01T00:00:00.000Z' }) } }));
      await ready(page);
      f = await fold(page); lf = await lineFits(page);
      ok(`360 ${scheme}: Today no sideways scroll, card shown`, f.sw <= f.cw && (await card(page))?.kind === 'confirm', JSON.stringify(f));
      ok(`360 ${scheme}: plan line is 48px and not clipped`, lf.h === 48 && !lf.clipped.length, JSON.stringify(lf));
      await page.screenshot({ path: path.join(SHOTS, `plan-today-360-${scheme}.png`) });
      await page.click('#open-settings'); await page.waitForTimeout(300);
      await page.evaluate(() => document.getElementById('plan13-settings').scrollIntoView({ block: 'center' })); await page.waitForTimeout(200);
      const so = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
      ok(`360 ${scheme}: Settings no sideways scroll`, so);
      await page.screenshot({ path: path.join(SHOTS, `plan-settings-360-${scheme}.png`) });
      await tap(page, '#plan13-settings [data-p13="edit-p360"]');
      await chip(page, 'Length', 'pick'); await page.waitForTimeout(100);
      const eo = await page.evaluate(() => { const s = document.getElementById('plan13-sheet'); return [...s.querySelectorAll('*')].filter(n => n.getBoundingClientRect().right > innerWidth + 0.5).length; });
      ok(`360 ${scheme}: editor fits`, eo === 0, String(eo));
      const small = await page.evaluate(() => [...document.querySelectorAll('#plan13-sheet button, #plan13-sheet input')].filter(b => b.offsetParent && (b.getBoundingClientRect().height < 44 || b.getBoundingClientRect().width < 44)).map(b => b.textContent || b.id));
      ok(`360 ${scheme}: editor touch targets >= 44px`, small.length === 0, small.join());
      await page.screenshot({ path: path.join(SHOTS, `plan-editor-360-${scheme}.png`) });
      ok(`no page errors (360 ${scheme})`, errors.length === 0, errors.slice(0, 3).join(' / '));
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
  const failed = results.filter(r => !r.pass);
  console.log(failed.length ? 'FAILED ' + failed.length + '/' + results.length : 'PASS v13-plan-check ' + results.length + '/' + results.length);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
