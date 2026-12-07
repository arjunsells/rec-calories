// v12i -> v13 with zero loss on the same origin: the synthetic populated v12i journal (scripts/fixtures13) is opened by
// v12i itself (commit a67e8ad, served from Git), then by the working tree (v13) twice, then by v12i again.
// Asserts: every entry id kept, per-day totals identical, goto12/planned12/savedFoods12/questsV5 kept, the existing
// rec-calories-v11-backup untouched, device keys untouched, a repeat v13 open changes nothing, and v12i still reads
// what v13 wrote (no "could not be read"). Mac WebKit, 390x844. Synthetic data only.
const assert = require('node:assert/strict');
const H = require('./harness13.cjs');
const UNREADABLE = /could not be read/i;
(async () => {
  const port = await H.freePort(), server = await H.serve(port, H.V12I), browser = await H.launch(), ORIGIN = 'http://127.0.0.1:' + port + '/';
  try {
    const fx = H.fixture(), ctx = await H.context(browser, { colorScheme: 'dark' });
    await H.seed(ctx, fx);
    const page = await ctx.newPage(), errors = H.watch(page);
    await H.fakeTime(page, H.NOW);
    // 1. v12i opens the fixture.
    await page.goto(ORIGIN); await page.waitForFunction(() => window.CHADUX && document.getElementById('remaining'));
    await page.waitForTimeout(300);
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), UNREADABLE, 'v12i reads the fixture');
    const s0 = await H.storage(page), j0 = JSON.parse(s0['rec-calories-v1']);
    const DAYS = ['2026-10-08', '2026-11-01', '2026-12-06', '2026-12-07'];
    const goals0 = await page.evaluate(days => days.map(d => [d, CHADQuest.goals(JSON.parse(localStorage.getItem('rec-calories-v1')), d)]), DAYS);
    assert.equal(j0.entries.length, JSON.parse(fx['rec-calories-v1']).entries.length, 'v12i kept every fixture entry');
    // 2. v13 (working tree) opens it.
    server.source = 'tree';
    await page.reload(); await page.waitForFunction(() => window.CHADApp && document.getElementById('remaining'));
    await page.waitForTimeout(500);
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), UNREADABLE, 'v13 reads the v12i journal');
    const s1 = await H.storage(page), j1 = JSON.parse(s1['rec-calories-v1']);
    assert.deepEqual(j1.entries.map(e => e.id).sort(), j0.entries.map(e => e.id).sort(), 'every entry id kept');
    assert.deepEqual(H.dayTotals(j1), H.dayTotals(j0), 'per-day totals identical');
    for (const k of ['goto12', 'planned12', 'savedFoods12', 'questsV5', 'journeyStartDate', 'target', 'proteinGoal']) assert.deepEqual(j1[k], j0[k], k + ' kept');
    for (const k of ['rec-calories-v11-backup', 'chad.gym', 'rec-calories-theme']) if (k in s0) assert.equal(s1[k], s0[k], k + ' untouched');
    // Every day keeps the goals v12i gave it (phase goals): dated goal history must not shift past days (Crew protein
    // points depend on it).
    const goals1 = await page.evaluate(days => days.map(d => [d, CHADApp.goals(d)]), DAYS);
    for (let i = 0; i < DAYS.length; i++) for (const k of ['target', 'proteinGoal', 'carbsGoal', 'fatGoal']) assert.equal(goals1[i][1][k], goals0[i][1][k], DAYS[i] + ' ' + k + ' same as v12i');
    // Every dated goal snapshot carries its own phase ends, so a later Phase dates edit can never move a past day.
    assert.ok(Array.isArray(j1.goalLog13) && j1.goalLog13.length && j1.goalLog13.every(g => g.settings?.pending13 || (Array.isArray(g.settings?.phaseEnds) && g.settings.phaseEnds.length === 3)), 'every goal snapshot has phaseEnds: ' + JSON.stringify(j1.goalLog13?.map(g => [g.from, g.settings?.phaseEnds])));
    const added = Object.keys(s1).filter(k => !(k in s0)), removed = Object.keys(s0).filter(k => !(k in s1));
    assert.deepEqual(removed, [], 'no storage key removed');
    // 3. v13 again: a repeat migration changes nothing.
    await page.reload(); await page.waitForFunction(() => window.CHADApp && document.getElementById('remaining')); await page.waitForTimeout(500);
    const s2 = await H.storage(page);
    assert.deepEqual(JSON.parse(s2['rec-calories-v1']), j1, 'second v13 open: identical journal');
    assert.equal(s2['rec-calories-v1'], s1['rec-calories-v1'], 'second v13 open: byte-identical journal (the pin runs once, never on a timer)');
    const goals2 = await page.evaluate(days => days.map(d => [d, CHADApp.goals(d)]), DAYS);
    for (let i = 0; i < DAYS.length; i++) for (const k of ['target', 'proteinGoal', 'carbsGoal', 'fatGoal']) assert.equal(goals2[i][1][k], goals0[i][1][k], DAYS[i] + ' ' + k + ' still same as v12i after the repeat open');
    // The hero shows the phase whose targets are in force (not 'Custom goals'), and the old date switch to Bulk on
    // 14 Dec is gone: the Reset targets stay until a tap on Today (the brief: confirmation before new targets apply).
    assert.match(await page.locator('#phase-line').textContent(), /^Reset · 6d left/, 'hero label = in-force phase');
    const held = await page.evaluate(() => ['2026-12-14', '2026-12-20'].map(d => { const g = CHADApp.goals(d); return [g.target, g.proteinGoal, g.carbsGoal, g.fatGoal]; }));
    assert.deepEqual(held, [[2700, 200, 320, 70], [2700, 200, 320, 70]], 'no silent switch to Bulk at the 14 Dec boundary');
    for (const k of added) assert.equal(s2[k], s1[k], k + ' (added by v13) not rewritten on the repeat open');
    await H.shot(page, 'migration-v13-today-dark');
    // 4. v12i reads what v13 wrote.
    server.source = H.V12I;
    await page.reload(); await page.waitForFunction(() => window.CHADUX && document.getElementById('remaining')); await page.waitForTimeout(400);
    assert.doesNotMatch(await page.evaluate(() => document.body.innerText), UNREADABLE, 'v12i reads the v13 journal');
    const j3 = await H.journal(page);
    assert.deepEqual(j3.entries.map(e => e.id).sort(), j0.entries.map(e => e.id).sort(), 'v12i still sees every entry');
    assert.deepEqual(errors, [], 'no page errors');
    console.log(`PASS v13 migration (${ctx.mode}): ${j0.entries.length} entries over ${Object.keys(H.dayTotals(j0)).length} days kept with identical totals; goto12/planned12/savedFoods12/questsV5 kept; per-day goals = v12i on ${DAYS.length} days; v11 backup + device keys untouched; v13 added keys [${added.join(', ')}]; every goal snapshot keeps its phase ends; repeat open byte-identical; hero shows the in-force phase; no silent Bulk switch on 14 Dec; v12i reads v13 output.`);
    await ctx.close();
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error('FAIL v13 migration:', e.message); process.exit(1); });
