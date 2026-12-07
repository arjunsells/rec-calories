// v13 Today check (Mac WebKit, iPhone 390x844). Synthetic data only.
// node scripts/v13-today-check.cjs
const path = require('node:path'), fs = require('node:fs');
const H = require('./harness13.cjs');
const SHOTS = process.env.SHOTS || '/private/tmp/claude-501/s/845363224592/scratchpad/shots';
const results = [];
const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass, info }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' · ' + info : '')); };
const TODAY = '2026-12-07';
const shift = (key, n) => { const d = new Date(key + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function journalFor(todayEntries) {
  const entries = [];
  for (let i = 1; i <= 5; i++) { const day = shift(TODAY, -i); entries.push({ id: 'syn-' + i, day, name: 'Test meal', kcal: 1700, protein: i % 2 ? 230 : 150, carbs: 120, fat: 40, at: day + 'T03:00:00.000Z', meal: 'Lunch', source: 'manual' }); }
  entries.push(...todayEntries);
  return { schemaVersion: 5, journeyStartDate: '2026-10-08', target: 1900, proteinGoal: 220, carbsGoal: 150, fatGoal: 45, goto12: H.GOTO, entries, weights13: { [shift(TODAY, -2)]: 90.4, [shift(TODAY, -1)]: 90.0 } };
}
const ids = j => j.entries.map(e => e.id + ':' + e.kcal).join('|');

async function open(browser, port, { scheme = 'light', time, j }) {
  const ctx = await H.context(browser, { colorScheme: scheme });
  await H.fakeTime(ctx, time);
  await H.seed(ctx, { 'rec-calories-v1': JSON.stringify(j) });
  const page = await ctx.newPage(); const errors = H.watch(page);
  await page.goto('http://127.0.0.1:' + port + '/');
  await page.waitForSelector('#today13 .t13__next', { timeout: 10000 });
  return { ctx, page, errors };
}
const undo = async page => { const b = page.getByRole('button', { name: /^Undo/ }).first(); await b.click(); await page.waitForTimeout(250); };

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const port = await H.freePort(), server = await H.serve(port), browser = await H.launch();
  try {
    // 1) Midday: focal card, Log meal above the fold, log + Undo.
    let { ctx, page, errors } = await open(browser, port, { time: TODAY + 'T12:00:00+09:30', j: journalFor([]) });
    ok('context mode', true, ctx.mode);
    const fold = await page.evaluate(() => {
      const card = document.getElementById('today13'), b = card.querySelector('.t13__log'), big = card.querySelector('.t13__big');
      const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const goal = CHADApp.goals(CHADApp.dayKey()).proteinGoal; return { goal, bottom: r.bottom, vh: innerHeight, uncovered: hit === b || b.contains(hit), big: big.textContent, bigTop: big.getBoundingClientRect().top, kind: card.querySelector('.t13__next').dataset.kind, name: card.querySelector('.t13__name').textContent, scrollY };
    });
    ok('focal card shows protein left', fold.big.replace(/\D/g, '') === String(fold.goal), fold.big + ' of ' + fold.goal);
    ok('next meal is a go-to', fold.kind === 'goto', fold.name);
    ok('Log meal visible without scroll and not covered', fold.bottom <= fold.vh && fold.uncovered && fold.scrollY === 0, JSON.stringify({ bottom: Math.round(fold.bottom), vh: fold.vh, uncovered: fold.uncovered }));
    const before = await H.journal(page);
    await page.click('#today13 .t13__log'); await page.waitForTimeout(250);
    const after = await H.journal(page);
    const added = after.entries.filter(e => !before.entries.some(b => b.id === e.id));
    ok('Log meal adds one go-to entry', added.length === 1 && added[0].source === 'goto' && added[0].goto && added[0].day === TODAY, added.map(e => e.name).join());
    const nextName = await page.textContent('#today13 .t13__name');
    ok('suggestion moves on after logging', nextName !== fold.name, nextName);
    await undo(page);
    const restored = await H.journal(page);
    ok('Undo restores entries exactly', JSON.stringify(restored.entries) === JSON.stringify(before.entries));
    // Weight save + Undo. v13h: weight + week live under the closed "More food and progress" fold; open it the way a user does.
    const fold0 = await page.evaluate(() => { const d = document.getElementById('daily-more'), w = document.getElementById('t13-weight'); return { inMore: !!d && d.contains(w), closed: !!d && !d.open }; });
    ok('weight row sits in the More fold, closed by default', fold0.inMore && fold0.closed, JSON.stringify(fold0));
    await page.click('#daily-more > summary'); await page.waitForTimeout(150);
    const weightEmpty = await page.inputValue('#t13-weight');
    ok('weight empty today (no reuse of yesterday)', weightEmpty === '');
    await page.fill('#t13-weight', '89.6'); await page.click('.t13w__save'); await page.waitForTimeout(250); // synthetic test weight
    let jw = await H.journal(page);
    ok('weight saved to weights13', jw.weights13?.[TODAY] === 89.6, JSON.stringify(jw.weights13));
    await undo(page); jw = await H.journal(page);
    ok('weight Undo removes it', jw.weights13?.[TODAY] === undefined && jw.weights13?.[shift(TODAY, -1)] === 90);
    const stats = await page.evaluate(() => [...document.querySelectorAll('.t13s__row')].map(r => r.textContent));
    ok('stats block', stats.length === 3 && /\/7/.test(stats[0]) && /1,700|1700/.test(stats[1]) && /90\.2 kg/.test(stats[2]), stats.join(' | '));
    const over = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    ok('no horizontal overflow', over.sw <= over.cw, JSON.stringify(over));
    // Recently eaten: swipe-left deletes with Undo (synthetic pointer events).
    await page.click('#today13 .t13__log'); await page.waitForTimeout(250);
    const pre = await H.journal(page);
    const swiped = await page.evaluate(async () => {
      const b = document.querySelector('#recent12 [data-entry]'); if (!b) return 'no row';
      const r = b.getBoundingClientRect(), y = r.top + r.height / 2, fire = (type, x) => b.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, clientX: x, clientY: y, button: 0, pointerType: 'touch' }));
      fire('pointerdown', r.right - 20); for (let i = 1; i <= 6; i++) fire('pointermove', r.right - 20 - i * 25); fire('pointerup', r.right - 170);
      await new Promise(res => setTimeout(res, 250)); return 'ok';
    });
    let post = await H.journal(page);
    ok('swipe-left deletes one entry', swiped === 'ok' && post.entries.length === pre.entries.length - 1, swiped);
    await undo(page); post = await H.journal(page);
    ok('swipe delete Undo restores', JSON.stringify(post.entries) === JSON.stringify(pre.entries));
    // Long-press -> amounts sheet -> 2x -> Undo.
    const lp = await page.evaluate(async () => {
      const b = document.querySelector('#recent12 [data-entry]'), r = b.getBoundingClientRect();
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 8, clientX: r.left + 30, clientY: r.top + 20, button: 0, pointerType: 'touch' }));
      await new Promise(res => setTimeout(res, 650));
      b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 8, clientX: r.left + 30, clientY: r.top + 20, button: 0, pointerType: 'touch' }));
      return !!document.querySelector('.t13-amounts');
    });
    ok('long-press opens amounts', lp);
    if (lp) {
      await page.click('.t13-amounts button:nth-child(4)'); await page.waitForTimeout(250);
      const x2 = await H.journal(page), e2 = x2.entries.find(e => e.id === pre.entries[pre.entries.length - 1].id);
      ok('2× doubles the entry', e2 && e2.kcal === pre.entries[pre.entries.length - 1].kcal * 2, e2 && e2.kcal);
      await undo(page); const back = await H.journal(page);
      ok('amount Undo restores exactly', JSON.stringify(back.entries) === JSON.stringify(pre.entries));
    }
    await page.evaluate(() => document.getElementById('recent12').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, 'today-light-recent.png') });
    await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SHOTS, 'today-light.png') });
    ok('no page errors (midday)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    // 2) Late day (20:00): top-up combo, one tap, one Undo.
    const lateEntries = [{ id: 'late-1', day: TODAY, name: 'Test lunch', kcal: 1300, protein: 160, carbs: 90, fat: 30, at: TODAY + 'T03:00:00.000Z', meal: 'Lunch', source: 'manual' }];
    ({ ctx, page, errors } = await open(browser, port, { time: TODAY + 'T20:00:00+09:30', j: journalFor(lateEntries) }));
    const late = await page.evaluate(() => { const n = document.querySelector('#today13 .t13__next'); return { kind: n.dataset.kind, text: n.textContent }; });
    ok('late day shows top-up', late.kind === 'topup', late.text);
    const b2 = await H.journal(page);
    const gap = await page.evaluate(() => CHADApp.goals(CHADApp.dayKey()).proteinGoal - 160), room = await page.evaluate(() => CHADApp.goals(CHADApp.dayKey()).target - 1300);
    await page.click('#today13 .t13__log'); await page.waitForTimeout(250);
    const a2 = await H.journal(page), added2 = a2.entries.filter(e => !b2.entries.some(b => b.id === e.id));
    const pAdded = added2.reduce((s, e) => s + e.protein, 0), kAdded = added2.reduce((s, e) => s + e.kcal, 0);
    ok('top-up logs combo that closes the gap within kcal left', added2.length >= 1 && pAdded >= gap - 0.5 && kAdded <= room, 'gap ' + gap + ' g, room ' + room + ' kcal: ' + added2.map(e => e.name + ' ' + e.kcal).join(', '));
    const hitText = await page.textContent('#today13 .t13__big');
    ok('Protein hit shown', /Protein hit/.test(hitText), hitText);
    await undo(page);
    const r2 = await H.journal(page);
    ok('one Undo reverses the whole combo', JSON.stringify(r2.entries) === JSON.stringify(b2.entries));
    ok('no page errors (late)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    // 3) Dark screenshots (midday + late).
    ({ ctx, page, errors } = await open(browser, port, { scheme: 'dark', time: TODAY + 'T12:00:00+09:30', j: journalFor([]) }));
    await page.screenshot({ path: path.join(SHOTS, 'today-dark.png') });
    await page.click('#daily-more > summary'); await page.waitForTimeout(150);
    await page.evaluate(() => scrollTo(0, document.getElementById('today13-more').getBoundingClientRect().top + scrollY - 200));
    await page.screenshot({ path: path.join(SHOTS, 'today-dark-below.png') });
    const overD = await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    ok('no horizontal overflow (dark)', overD);
    await ctx.close();
    ({ ctx, page, errors } = await open(browser, port, { scheme: 'light', time: TODAY + 'T20:00:00+09:30', j: journalFor(lateEntries) }));
    await page.screenshot({ path: path.join(SHOTS, 'today-light-late.png') });
    await ctx.close();
  } finally { await browser.close(); server.close(); }
  const failed = results.filter(r => !r.pass);
  console.log(failed.length ? 'FAILED ' + failed.length + '/' + results.length : 'ALL PASS ' + results.length);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
