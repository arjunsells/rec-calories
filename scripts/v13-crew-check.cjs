'use strict';
// CHAD v13 Crew check: rules (core), signed server API, and three ISOLATED WebKit iPhones (Arjunsells, Dream, Steinbeezy)
// with synthetic journals and different protein targets. Synthetic data only. Never deploys anything.
process.env.PLAYWRIGHT_MODULE = process.env.PLAYWRIGHT_MODULE || '/Users/arjunsharma/chad-webkit/node_modules/playwright';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { webkit } = require(process.env.PLAYWRIGHT_MODULE);
const { serve, IPHONE } = require('./harness.cjs');
const core = require('../crewcore13.js');
const dev = require('../server/dev-server.cjs');
const SHOTS = process.env.CREW_SHOTS || '/private/tmp/claude-501/s/845363224592/scratchpad/shots';
const results = [];
const pass = name => { results.push(name); console.log('PASS', name); };

function coreChecks() {
  const M = core.MEMBERS.slice(0, 3), mon = '2026-12-07', sun = '2026-12-06';
  assert.equal(core.weekStart('2026-12-13'), mon); assert.equal(core.weekStart(mon), mon); assert.equal(core.weekStart(sun), '2026-11-30');
  assert.equal(core.weekLabel(mon), 'This week · Mon 7 – Sun 13 Dec'); pass('week starts Monday, label "This week · Mon 7 – Sun 13 Dec"');
  const rows = [];
  const add = (m, day, logged, hit) => rows.push({ memberId: m, day, logged, proteinHit: hit });
  ['2026-12-03', '2026-12-04', '2026-12-05', sun].forEach(d => { add('m1', d, true, true); add('m2', d, true, false); });
  add('m3', '2026-12-04', true, true); add('m3', sun, true, true); // m3 missed Sat 5th
  const sunBoard = core.board(M, rows, sun);
  const by = b => Object.fromEntries(b.map(r => [r.memberId, r]));
  assert.equal(by(sunBoard).m1.points, 8); assert.equal(by(sunBoard).m2.points, 4); assert.equal(by(sunBoard).m3.points, 4);
  assert.equal(by(sunBoard).m2.rank, 2); assert.equal(by(sunBoard).m3.rank, 2); assert.ok(by(sunBoard).m2.tied); pass('ties stay tied (two members share rank 2)');
  assert.equal(by(sunBoard).m3.streak, 1); pass('missed day breaks the streak');
  const monBoard = by(core.board(M, rows, mon));
  assert.equal(monBoard.m1.points, 0); assert.equal(monBoard.m1.streak, 4); pass('Monday rollover resets weekly points; streak continues from yesterday');
  add('m1', mon, true, false);
  assert.equal(by(core.board(M, rows, mon)).m1.streak, 5); assert.equal(by(core.board(M, rows, mon)).m1.points, 1);
  // dated goals: a target change from today on does not change yesterday's result
  const journal = { entries: [{ day: sun, protein: 150 }, { day: mon, protein: 150 }] };
  const goals = day => ({ proteinGoal: day >= mon ? 200 : 140 });
  assert.deepEqual(core.dayResult(journal, sun, goals), { logged: true, proteinHit: true });
  assert.deepEqual(core.dayResult(journal, mon, goals), { logged: true, proteinHit: false }); pass('future target change keeps past day results');
  assert.deepEqual(core.dayResult(journal, '2026-12-01', goals), { logged: false, proteinHit: false });
}

async function nodeApiChecks() {
  const s = await dev.start(0);
  const url = 'http://127.0.0.1:' + s.port, subtle = globalThis.crypto.subtle;
  const mk = async () => subtle.generateKey(core.ALG, false, ['sign', 'verify']);
  const call = async (k, method, path, data, extra = {}) => {
    const body = data ? JSON.stringify(data) : '';
    const h = await core.sign(k, method, path, body);
    const r = await fetch(url + path, { method, headers: Object.assign({ 'content-type': 'application/json' }, h, extra), body: method === 'GET' ? undefined : body });
    return { status: r.status, body: await r.json().catch(() => null), h };
  };
  try {
    const [a, b, c, x] = [await mk(), await mk(), await mk(), await mk()];
    assert.equal((await call(a, 'POST', '/join', { memberId: 'm1' })).body.device.status, 'approved');
    assert.equal((await call(x, 'POST', '/join', { memberId: 'm1' })).body.device.status, 'pending'); pass('first m1 claim owns the crew; a second m1 claim is only pending');
    const jb = await call(b, 'POST', '/join', { memberId: 'm2' });
    assert.equal(jb.body.device.status, 'pending');
    assert.equal((await call(b, 'POST', '/results', { rows: [{ memberId: 'm2', day: '2026-12-07', logged: true, proteinHit: false, ver: 1 }] })).status, 403); pass('pending device cannot write');
    assert.equal((await call(b, 'POST', '/approve', { deviceId: jb.body.device.id })).status, 403);
    assert.equal((await call(a, 'POST', '/approve', { deviceId: jb.body.device.id })).status, 200); pass('only owner device approves');
    // review fixes: owner cannot reject itself; no takeover of m1; photo score clamped; pending list capped
    const ownId = (await call(a, 'POST', '/join', { memberId: 'm1' })).body.device.id;
    assert.equal((await call(a, 'POST', '/approve', { deviceId: ownId, reject: true })).status, 400);
    const y = await mk(); assert.equal((await call(y, 'POST', '/join', { memberId: 'm1' })).body.device.status, 'pending'); pass('owner seat cannot be rejected or taken over');
    const bigScore = await call(a, 'POST', '/photo', { day: '2026-12-07', status: 'entered', score: 1e9, method: 'craft-1', category: 'light' });
    assert.equal(bigScore.body.photo.score, 100); assert.equal(bigScore.body.photo.category, 'light');
    await call(a, 'POST', '/photo', { day: '2026-12-07', status: 'withdrawn', score: 0, method: 'craft-1' }); pass('photo score clamped to 0-100, category kept');
    let capped = 0; for (let i = 0; i < 12; i++) { const k = await mk(); if ((await call(k, 'POST', '/join', { memberId: 'm3' })).status === 429) capped++; }
    assert.ok(capped >= 1); pass('pending join requests capped');
    const row = { memberId: 'm2', day: '2026-12-07', logged: true, proteinHit: true, ver: 5 };
    assert.equal((await call(b, 'POST', '/results', { rows: [row] })).body.applied, 1);
    assert.equal((await call(b, 'POST', '/results', { rows: [row] })).body.applied, 0);
    assert.equal((await call(b, 'POST', '/results', { rows: [Object.assign({}, row, { proteinHit: false, ver: 4 })] })).body.applied, 0); pass('duplicate/older pushes are no-ops (highest ver wins)');
    // replay the exact same signed request
    const body = JSON.stringify({ rows: [row] }), h = await core.sign(b, 'POST', '/results', body);
    const send = () => fetch(url + '/results', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, h), body });
    assert.equal((await send()).status, 200); assert.equal((await send()).status, 401); pass('replayed nonce rejected');
    const stale = await core.sign(b, 'GET', '/board', '', Date.now() - 6 * 60 * 1000);
    assert.equal((await fetch(url + '/board', { headers: stale })).status, 401); pass('timestamp older than 5 min rejected');
    const tampered = await core.sign(b, 'POST', '/results', body);
    assert.equal((await fetch(url + '/results', { method: 'POST', headers: tampered, body: body.replace('true', 'false') })).status, 401); pass('tampered body rejected');
    await call(c, 'POST', '/join', { memberId: 'm3' });
    assert.equal((await call(b, 'POST', '/results', { rows: [{ memberId: 'm3', day: '2026-12-07', logged: true, proteinHit: true, ver: 9 }] })).status, 403); pass('Dream cannot write Steinbeezy rows (403)');
    const pending = (await call(a, 'GET', '/board')).body.pending;
    assert.ok(pending.some(p => p.memberId === 'm3'));
    assert.equal((await call(c, 'GET', '/board')).body.results, undefined); pass('pending device sees no results');
  } finally { s.server.close(); }
  // Hosted Worker rule: the owner seat needs the private invite. A claim without it must NOT error: it is held as pending.
  const g = await dev.start(0, undefined, 'synthetic-owner-invite');
  const gurl = 'http://127.0.0.1:' + g.port;
  const gcall = async (k, method, path, data) => {
    const body = data ? JSON.stringify(data) : '';
    const r = await fetch(gurl + path, { method, headers: Object.assign({ 'content-type': 'application/json' }, await core.sign(k, method, path, body)), body: method === 'GET' ? undefined : body });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  try {
    const [p1, p2, p3] = [await mk(), await mk(), await mk()];
    const j1 = await gcall(p1, 'POST', '/join', { memberId: 'm1' });
    assert.equal(j1.status, 200); assert.equal(j1.body.device.status, 'pending'); assert.equal(j1.body.device.owner, false);
    assert.equal((await gcall(p1, 'POST', '/join', { memberId: 'm1' })).body.device.status, 'pending');
    const seen = await gcall(p1, 'GET', '/board'); assert.equal(seen.status, 200); assert.equal(seen.body.results, undefined);
    assert.equal((await gcall(p1, 'POST', '/approve', { deviceId: j1.body.device.id })).status, 403); pass('owner claim without the invite is held pending, never an error, and gets no power');
    const j2 = await gcall(p2, 'POST', '/join', { memberId: 'm1', ownerInvite: 'synthetic-owner-invite' });
    assert.equal(j2.body.device.status, 'approved'); assert.equal(j2.body.device.owner, true);
    assert.equal((await gcall(p3, 'POST', '/join', { memberId: 'm1' })).body.device.status, 'pending'); pass('owner claim with the invite still owns the seat');
  } finally { g.server.close(); }
}

const DAY = core.darwinDay(), YDAY = core.shift(DAY, -1), D2 = core.shift(DAY, -2);
const PEOPLE = [
  { id: 'm1', name: 'Arjunsells', goal: 180, food: [[D2, 'Synthetic oats A', 40], [YDAY, 'Synthetic chicken A', 190], [DAY, 'Synthetic eggs A', 185]] },
  { id: 'm2', name: 'Dream', goal: 120, food: [[YDAY, 'Synthetic yoghurt D', 60], [DAY, 'Synthetic wrap D', 100]] },
  { id: 'm3', name: 'Steinbeezy', goal: 140, food: [[D2, 'Synthetic rice S', 90], [DAY, 'Synthetic tuna S', 150]] }
];
function journal(p) {
  return { schemaVersion: 5, journeyStartDate: '2026-10-08', phaseMode: 'custom', customGoals: [2200, p.goal, 200, 60], target: 2200, proteinGoal: p.goal, carbsGoal: 200, fatGoal: 60,
    entries: p.food.map(([day, name, protein], i) => ({ id: p.id + '-f' + i, day, name, kcal: 400, protein, carbs: 30, fat: 10, meal: 'Lunch', source: 'manual', at: day + 'T03:00:00.000Z' })) };
}

async function browserChecks() {
  fs.mkdirSync(SHOTS, { recursive: true });
  const api = await dev.start(0, undefined, 'synthetic-owner-invite'), app = await serve(0);
  const appUrl = 'http://127.0.0.1:' + app.address().port + '/', apiUrl = 'http://127.0.0.1:' + api.port;
  const browser = await webkit.launch();
  const errors = [];
  const open = async (p, endpoint = apiUrl) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...IPHONE, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await ctx.addInitScript(e => { window.CHAD_CREW_ENDPOINT = e; }, endpoint);
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(p.name + ': ' + e.message));
    await page.goto(appUrl);
    if (/^m[1-3]$/.test(p.id)) {                                   // first-run profile pick, then Skip the v13b macro quiz that follows it
      await page.locator(`.ob13__pick[data-member=${p.id}]`).tap();
      await page.locator('#quiz13 .q13__skip').tap(); await page.locator('#quiz13').waitFor({ state: 'detached' });
    }
    await page.evaluate(j => localStorage.setItem('rec-calories-v1', JSON.stringify(j)), journal(p));
    await page.reload();
    await page.waitForFunction(() => window.CHADApp && window.CHADCrew13);
    return { p, ctx, page };
  };
  const crewTab = async u => { await u.page.locator('[data-view=crew]').tap(); await u.page.waitForSelector('#crew-page .cw'); };
  const me = u => u.page.evaluate(() => JSON.parse(localStorage.getItem('chad.crew13.me')));
  const flush = u => u.page.evaluate(() => window.CHADCrew13.flush());
  const rows = u => u.page.evaluate(() => window.CHADCrew13.board().rows.map(r => ({ id: r.memberId, rank: r.rank, points: r.points, streak: r.streak })));
  const status = async u => { await flush(u); return (await me(u)).status; };
  try {
    const [A, D, S] = [await open(PEOPLE[0]), await open(PEOPLE[1]), await open(PEOPLE[2])];
    const prompts = []; A.page.on('dialog', d => { prompts.push(d.message()); d.dismiss(); });
    for (const u of [A, D, S]) {
      await crewTab(u);
      if (u === A) {   // Arjunsells: no Join button, no prompt, no error toast; the phone joins by itself
        await u.page.waitForFunction(() => JSON.parse(localStorage.getItem('chad.crew13.me') || 'null')?.status === 'pending');
        assert.equal(await u.page.locator('.cw-join').count(), 0); assert.equal(prompts.length, 0);
        assert.equal(await u.page.locator('.cw-sync').textContent(), 'Setting up Crew…');
        assert.equal(await u.page.locator('#message:not(:empty)').count(), 0);
        await u.page.screenshot({ path: SHOTS + '/crew-owner-auto-pending.png' });
        await flush(u);
        const dv = api.store.db.devices.find(d => d.memberId === 'm1');
        dv.status = 'approved'; dv.owner = true;   // stands in for the server-side owner confirmation
        assert.equal((await me(u)).status, 'pending');
        await u.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
        await u.page.waitForFunction(() => CHADCrew13.me()?.status === 'approved', null, { timeout: 5000 });
        pass('browser: returning to the visible app refreshes the owner approval');
        continue;
      }
      await u.page.locator('.cw-join').tap();
      if (await u.page.locator(`.cw-pick [data-member=${u.p.id}]`).count()) await u.page.locator(`.cw-pick [data-member=${u.p.id}]`).tap();
      // v13 Crew PIN: m2/m3 enter the 6-digit Crew PIN before joining (synthetic PIN; the dev store has no PIN check)
      assert.equal(await u.page.locator('#crew-pin').count(), 1, u.p.name + ': Crew PIN form for non-owner members');
      await u.page.locator('#crew-pin').fill('000000'); await u.page.locator('.cw-pin .cw-join').tap();
      await u.page.waitForFunction(() => { const me = JSON.parse(localStorage.getItem('chad.crew13.me') || 'null'); return !!me && me.status !== 'local'; });
    }
    assert.equal(await status(A), 'approved'); assert.equal((await me(A)).owner, true); assert.equal(await status(D), 'pending'); assert.equal(await status(S), 'pending'); pass('browser: m1 joins by itself and is confirmed as owner; m2/m3 pending after Join + Crew PIN');
    await flush(A);
    await A.page.locator('.cw-approve').first().waitFor({ timeout: 5000 });
    await A.page.screenshot({ path: SHOTS + '/crew-approve-light.png' });
    while (await A.page.locator('.cw-approve').count()) { await A.page.locator('.cw-approve').first().tap(); await A.page.waitForTimeout(300); }
    assert.equal(await status(D), 'approved'); assert.equal(await status(S), 'approved'); pass('browser: owner taps Approve for both');
    for (const u of [D, S, A, D, S, A]) await flush(u);
    const boards = [await rows(A), await rows(D), await rows(S)];
    assert.deepEqual(boards[1], boards[0]); assert.deepEqual(boards[2], boards[0]);
    const b = Object.fromEntries(boards[0].map(r => [r.id, r]));
    const monday = core.weekStart(DAY);
    const expectedPoints = [2 + (YDAY >= monday ? 2 : 0) + (D2 >= monday ? 1 : 0),
      1 + (YDAY >= monday ? 1 : 0), 2 + (D2 >= monday ? 1 : 0)];
    PEOPLE.forEach(({ id }, i) => {
      assert.equal(b[id].points, expectedPoints[i], id + ' weekly points');
      assert.equal(b[id].rank, 1 + expectedPoints.filter(points => points > expectedPoints[i]).length, id + ' rank');
    });
    assert.equal(b.m1.streak, 3); assert.equal(b.m2.streak, 2); assert.equal(b.m3.streak, 1);
    pass('browser: three devices see identical weekly points and ranks, with streaks 3/2/1');
    for (const u of [A, D, S]) {
      const ls = await u.page.evaluate(() => JSON.stringify(Object.assign({}, localStorage)));
      PEOPLE.filter(o => o !== u.p).forEach(o => o.food.forEach(f => assert.ok(!ls.includes(f[1]), u.p.name + ' holds no food of ' + o.name)));
    }
    pass('browser: each device stores only its own food');
    const dump = JSON.stringify(await (await fetch(apiUrl + '/__store')).json());
    assert.ok(!/Synthetic|kcal|protein"|carbs|fat"|weight|"name"/.test(dump), 'server store has no food, kcal, targets or weights');
    pass('server store holds identity + {logged, proteinHit} only');
    const forged = await D.page.evaluate(async url => {
      const body = JSON.stringify({ rows: [{ memberId: 'm3', day: CHADQuest.dayKey(), logged: true, proteinHit: true, ver: Date.now() }] });
      const h = await CHADCrewCore.sign(await CHADCrew13._keys(), 'POST', '/results', body);
      return (await fetch(url + '/results', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, h), body })).status;
    }, apiUrl);
    assert.equal(forged, 403); pass('browser: Dream signing a Steinbeezy row gets 403');
    // offline: Dream logs protein while the server is down
    await fetch(apiUrl + '/__down', { method: 'POST' });
    await D.page.evaluate(day => CHADApp.change({ label: 'Logged synthetic shake', day, kind: 'on', forward: s => Object.assign({}, s, { entries: s.entries.concat([{ id: 'm2-shake', day, name: 'Synthetic shake D', kcal: 200, protein: 30, carbs: 5, fat: 3, meal: 'Snack', source: 'manual', at: new Date().toISOString() }]) }), backward: s => Object.assign({}, s, { entries: s.entries.filter(e => e.id !== 'm2-shake') }) }), DAY);
    await flush(D);
    const box = await D.page.evaluate(() => JSON.parse(localStorage.getItem('chad.crew13.outbox')));
    assert.equal(Object.keys(box).length, 1); assert.equal(Object.values(box)[0].proteinHit, true);
    await crewTab(D);
    assert.match(await D.page.locator('.cw-sync').innerText(), /Offline · will sync/);
    await D.page.screenshot({ path: SHOTS + '/crew-offline-light.png' });
    pass('offline: food logged instantly, result waits in outbox, "Offline · will sync"');
    await fetch(apiUrl + '/__up', { method: 'POST' });
    await flush(D); await flush(D); await flush(A);
    assert.equal((await rows(A)).find(r => r.id === 'm2').points, expectedPoints[1] + 1);
    await flush(D); await flush(A);
    assert.equal((await rows(A)).find(r => r.id === 'm2').points, expectedPoints[1] + 1);
    assert.equal(Object.keys(await D.page.evaluate(() => JSON.parse(localStorage.getItem('chad.crew13.outbox')))).length, 0);
    pass('reconnect: one push, point counted once (push twice -> same points)');
    await D.page.locator('#undo-toast button').first().tap().catch(async () => { await D.page.evaluate(() => document.querySelector('#undo-toast button').click()); });
    await D.page.waitForFunction(() => !JSON.parse(localStorage.getItem('rec-calories-v1')).entries.some(e => e.id === 'm2-shake'));
    await flush(D); await flush(A);
    assert.equal((await rows(A)).find(r => r.id === 'm2').points, expectedPoints[1]); pass('Undo of the food removes the point after sync');
    // screenshots: standings light + dark
    await crewTab(A); await flush(A);
    await A.page.screenshot({ path: SHOTS + '/crew-light.png' });
    await A.page.emulateMedia({ colorScheme: 'dark' });
    await A.page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await A.page.screenshot({ path: SHOTS + '/crew-dark.png' });
    const widths = await A.page.evaluate(() => ({ doc: document.documentElement.scrollWidth, names: [...document.querySelectorAll('.cw-name')].map(n => [n.textContent, n.scrollWidth <= n.clientWidth + 1]) }));
    assert.ok(widths.doc <= 390, 'no horizontal scroll'); assert.ok(widths.names.every(n => n[1]), 'names not clipped');
    pass('390 wide: no sideways scroll, "Steinbeezy" fits');
    const L = await open({ id: 'm9', name: 'Local', goal: 150, food: [[DAY, 'Synthetic local', 160]] }, '');
    await crewTab(L);
    assert.match(await L.page.locator('.cw-sync').innerText(), /Crew sync not switched on yet/);
    await L.page.screenshot({ path: SHOTS + '/crew-local-light.png' });
    await L.page.emulateMedia({ colorScheme: 'dark' });
    await L.page.screenshot({ path: SHOTS + '/crew-local-dark.png' });
    pass('no endpoint: local board + "Crew sync not switched on yet"');
    await L.page.clock.setFixedTime(new Date('2026-12-08T12:00:00+09:30'));
    await L.page.evaluate(() => {
      const s = CHADApp.state();
      const settings = { phaseMode: 'custom', customGoals: [1900, 150, 150, 45] };
      const entries = ['2026-12-07', '2026-12-08'].map(day => ({ id: 'qa-' + day, day, name: 'Synthetic meal', kcal: 450, protein: 155 }));
      const goalLog13 = [{ from: '2026-12-07', settings }, { from: '2026-12-08', settings: { ...settings, pending13: true } }];
      CHADApp.save({ ...s, entries, goalLog13, targetsPending13: true });
    });
    assert.equal((await rows(L))[0].points, 3, 'yesterday earned both points; today only earns the food point');
    pass('pending targets do not remove past protein points');
    assert.deepEqual(errors, [], 'no page errors');
  } finally { await browser.close(); api.server.close(); app.close(); }
}

(async () => {
  coreChecks();
  await nodeApiChecks();
  await browserChecks();
  console.log('\nv13 crew check: ' + results.length + ' PASS');
})().catch(err => { console.error('FAIL', err && err.message); console.error(err && err.stack); process.exit(1); });
