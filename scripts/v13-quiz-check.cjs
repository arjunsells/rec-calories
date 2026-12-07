// v13 macro quiz check (Mac WebKit, iPhone 390x844 and 360x780). Synthetic data only. Port 8171.
// node scripts/v13-quiz-check.cjs        (QUIZ_REAL_PLAN=1 serves the real plan13.js instead of a recording stub)
const fs = require('node:fs'), path = require('node:path');
const H = require('./harness13.cjs');
const PORT = Number(process.env.QUIZ_PORT || 8171);
const SHOTS = process.env.SHOTS || '/private/tmp/claude-501/s/845363224592/scratchpad/v13b-shots';
const TODAY = '2026-12-07', NOW = TODAY + 'T12:00:00+09:30';
const results = [];
const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' · ' + info : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const URL0 = `http://127.0.0.1:${PORT}/`;

async function newPage(browser, { scheme = 'light', size = { width: 390, height: 844 }, kv = null } = {}) {
  const ctx = await H.context(browser, { colorScheme: scheme, viewport: size });
  await H.fakeTime(ctx, NOW);
  if (kv) await H.seed(ctx, kv);
  const page = await ctx.newPage(); const errors = H.watch(page);
  await page.goto(URL0);
  return { ctx, page, errors };
}
const step = page => page.evaluate(() => document.getElementById('quiz13')?.dataset.step || null);
const goals = page => page.evaluate(() => { const g = CHADApp.goals(CHADApp.dayKey()); return [g.target, g.proteinGoal, g.carbsGoal, g.fatGoal]; });
const flag = page => page.evaluate(() => localStorage.getItem('chad.quiz13'));
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });
async function layout(page) {          // overflow, yellow count, touch sizes inside the quiz
  return page.evaluate(() => {
    const q = document.getElementById('quiz13'), vis = n => { const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(n).visibility !== 'hidden'; };
    const yellow = [...document.querySelectorAll('body *')].filter(n => vis(n) && getComputedStyle(n).backgroundColor === 'rgb(252, 228, 36)').length;
    const small = [...q.querySelectorAll('button, input, summary')].filter(vis).filter(n => { const r = n.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).map(n => n.className || n.id);
    return { over: document.documentElement.scrollWidth > innerWidth || q.scrollWidth > q.clientWidth, yellow, small, w: innerWidth };
  });
}
async function checkLayout(page, label, yellowWant) {
  const l = await layout(page);
  ok(`${label}: no sideways scroll at ${l.w}`, !l.over);
  ok(`${label}: ${yellowWant ? 'one' : 'no'} yellow button`, l.yellow === yellowWant, 'count ' + l.yellow);
  ok(`${label}: touch targets >= 44`, l.small.length === 0, l.small.join(','));
}
async function pick(page, member) {
  await page.waitForSelector('#onboard13 .ob13__pick', { timeout: 10000 });
  await page.click(`.ob13__pick[data-member="${member}"]`);
  await page.waitForSelector('#quiz13', { timeout: 5000 });
}
const next = page => page.click('#quiz13 .q13__next');
const errorShown = page => page.evaluate(() => { const e = document.querySelector('#quiz13 .q13__error'); return !!e && !e.hidden && e.textContent.trim().length > 0; });

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await H.serve(PORT), browser = await H.launch();
  if (!process.env.QUIZ_REAL_PLAN) server.transform = (file, data) => file === 'plan13.js' ? Buffer.from("'use strict';window.CHADPlan13={open(o){(window.__plan13=window.__plan13||[]).push(o);return true;}};") : null;
  try {
    // ---- 1) estimate(): the spec example plus hand-computed cases ----
    { const { ctx, page, errors } = await newPage(browser, { kv: { 'chad.profile13': JSON.stringify({ memberId: 'm2', at: NOW }), 'chad.quiz13': 'done' } });
      await page.waitForSelector('#today13', { timeout: 10000 });
      const E = a => page.evaluate(a => { const r = CHADQuiz13.estimate(a); return [r.kcal, r.protein, r.carbs, r.fat, Math.round(r.bmr * 100) / 100, r.floor, Math.round(r.refWeight * 1e4) / 1e4]; }, a);
      let r = await E({ age: 30, sex: 'male', height: 180, weight: 80, activity: 'moderate', goal: 'lose' });
      ok('estimate: male 30/180/80 moderate lose -> 2350 kcal, P130 C310 F65', eq(r.slice(0, 4), [2350, 130, 310, 65]) && r[4] === 1780, r.join(','));
      // BMR 10*120+6.25*175-200+5 = 2098.75; x1.2 = 2518.5 -> 2520. BMI 39.2 > 30 -> ref 25*1.75^2 = 76.5625 kg -> P 122.5 -> 125.
      r = await E({ age: 40, sex: 'male', height: 175, weight: 120, activity: 'sitting', goal: 'maintain' });
      ok('estimate: BMI > 30 uses reference weight (2520, P125 C350 F70)', eq(r.slice(0, 4), [2520, 125, 350, 70]) && r[4] === 2098.75 && r[6] === 76.5625, r.join(','));
      // BMR 450+937.5-300-161 = 926.5; x1.2x0.85 = 945 -> floor 1200. P 72->70, F 33.3->35, C (1200-280-315)/4 = 151.25 -> 150.
      r = await E({ age: 60, sex: 'female', height: 150, weight: 45, activity: 'sitting', goal: 'lose' });
      ok('estimate: female floor 1200 (P70 C150 F35)', eq(r.slice(0, 4), [1200, 70, 150, 35]) && r[5] === 1200, r.join(','));
      // BMR 600+1031.25-125-78 = 1428.25; x1.375x1.05 = 2062 -> 2060. P96->95, F57.2->55, C 1185/4 -> 295.
      r = await E({ age: 25, sex: 'unsaid', height: 165, weight: 60, activity: 'light', goal: 'gain' });
      ok('estimate: rather-not-say midpoint, light, gain (2060, P95 C295 F55)', eq(r.slice(0, 4), [2060, 95, 295, 55]) && r[5] === 1350, r.join(','));
      // Regression: the largest accepted answers must still give a suggestion the quiz can save (kcal <= 6000, carbs <= 900).
      for (const a of [{ age: 18, sex: 'male', height: 230, weight: 300, activity: 'very', goal: 'gain' }, { age: 18, sex: 'male', height: 210, weight: 230, activity: 'very', goal: 'gain' }]) {
        r = await E(a);
        ok(`estimate: capped to save limits (${a.height} cm, ${a.weight} kg) -> ${r[0]} kcal, C${r[2]}`, r[0] <= 6000 && r[2] <= 900 && r[1] >= 20 && r[1] <= 400 && r[3] >= 10 && r[3] <= 300, r.join(','));
      }
      ok('estimate page: no page errors', errors.length === 0, errors.join(' | '));
      await ctx.close(); }

    // ---- 2) clean install -> Dream -> suggest path, Back keeps values, edit protein, Save, Undo/Redo, reload ----
    { const { ctx, page, errors } = await newPage(browser, { scheme: 'light' });
      await pick(page, 'm2');
      ok('clean install: picking Dream opens the quiz at "choose"', (await step(page)) === 'choose');
      ok('clean install: chad.quiz13 = pending', (await flag(page)) === 'pending');
      const a11y = await page.evaluate(() => { const q = document.getElementById('quiz13'); return { role: q.getAttribute('role'), modal: q.getAttribute('aria-modal'), lab: q.getAttribute('aria-labelledby'), focus: document.activeElement?.id, title: document.getElementById('q13-title')?.textContent }; });
      ok('dialog: role=dialog aria-modal, focus on heading', a11y.role === 'dialog' && a11y.modal === 'true' && a11y.lab === 'q13-title' && a11y.focus === 'q13-title' && a11y.title === 'Your daily targets', JSON.stringify(a11y));
      await checkLayout(page, 'choose', 0); await shot(page, 'quiz-choose-light');
      const before = await goals(page), entriesBefore = (await H.journal(page))?.entries || [];
      await page.click('#quiz13 [data-q13="suggest"]');
      ok('suggest -> about', (await step(page)) === 'about');
      await page.fill('#q13-age', '30'); await page.click('[data-q13-sex="male"]');
      ok('about: sex button aria-pressed', await page.getAttribute('[data-q13-sex="male"]', 'aria-pressed') === 'true');
      await checkLayout(page, 'about', 1); await shot(page, 'quiz-about-light');
      await next(page);
      ok('about -> body', (await step(page)) === 'body');
      await page.fill('#q13-height', '180'); await page.fill('#q13-weight', '80');
      await next(page);
      ok('body -> activity', (await step(page)) === 'activity');
      await checkLayout(page, 'activity', 0);
      await page.click('#quiz13 .q13__back');
      const kept1 = [await page.inputValue('#q13-height'), await page.inputValue('#q13-weight')];
      ok('Back to body keeps height and weight', eq(kept1, ['180', '80']), kept1.join(','));
      await page.click('#quiz13 .q13__back');
      const kept2 = [await page.inputValue('#q13-age'), await page.getAttribute('[data-q13-sex="male"]', 'aria-pressed')];
      ok('Back to about keeps age and sex', eq(kept2, ['30', 'true']), kept2.join(','));
      await next(page); await next(page);
      await page.click('[data-q13-activity="moderate"]');
      ok('activity: one tap advances to goal', (await step(page)) === 'goal');
      const goalLabels = await page.$$eval('[data-q13-goal]', bs => bs.map(b => b.querySelector('.q13__choice__title').textContent));
      ok('goal labels', eq(goalLabels, ['Lose fat (Cut)', 'Maintain', 'Build muscle (Bulk)']), goalLabels.join(' / '));
      await page.click('[data-q13-goal="lose"]');
      ok('goal: one tap advances to review', (await step(page)) === 'review');
      const rv = await page.evaluate(() => ['kcal', 'protein', 'carbs', 'fat'].map(k => document.getElementById('q13-' + k).value));
      ok('review prefilled with the estimate 2350/130/310/65', eq(rv, ['2350', '130', '310', '65']), rv.join(','));
      const rinfo = await page.evaluate(() => ({ open: document.querySelector('#quiz13 details').open, sum: document.querySelector('#quiz13 details summary').textContent, how: document.querySelector('#quiz13 details').textContent, note: document.querySelector('#quiz13 .q13__note').textContent, modes: [...document.querySelectorAll('#quiz13 input')].map(i => i.inputMode + ':' + getComputedStyle(i).fontSize) }));
      ok('review: "How this was worked out" closed by default, shows BMR, factor and sources', !rinfo.open && rinfo.sum === 'How this was worked out' && /1,780/.test(rinfo.how) && /×1\.55/.test(rinfo.how) && /Mifflin et al\. 1990/.test(rinfo.how) && /Jäger/.test(rinfo.how));
      ok('review: disclaimer', rinfo.note === 'Estimates for healthy adults, not medical advice. Pregnant, breastfeeding or managing a health condition? Check with your GP or dietitian.');
      ok('inputs: numeric keypad, 16px', rinfo.modes.every(m => /^(numeric|decimal):16px$/.test(m)), rinfo.modes.join(' '));
      await checkLayout(page, 'review', 1); await shot(page, 'quiz-review-light');
      await page.click('#quiz13 details summary'); await page.waitForTimeout(100);
      await checkLayout(page, 'review (working open)', 1); await shot(page, 'quiz-review-open-light');
      await page.fill('#q13-protein', '150');
      await next(page); await page.waitForTimeout(300);
      const after = await page.evaluate(() => { const s = CHADApp.state(), k = CHADApp.dayKey(); return { quiz: !!document.getElementById('quiz13'), view: document.querySelector('.view:not([hidden])')?.id, big: document.querySelector('#today13 .t13__big')?.textContent, ring: document.getElementById('protein-card')?.getAttribute('aria-label'), mode: s.phaseMode, log: (s.goalLog13 || []).filter(g => g.from === k).map(g => [g.settings.target, g.settings.proteinGoal]), q: s.quiz13, entries: s.entries, plan: window.__plan13 || null }; });
      ok('save: quiz closes on Today', !after.quiz && after.view === 'today', after.view);
      ok('save: chad.quiz13 = done', (await flag(page)) === 'done');
      ok('save: targets now 2350/150/310/65', eq(await goals(page), [2350, 150, 310, 65]));
      ok('Today focal card PROTEIN LEFT shows the new goal', (after.big || '').replace(/\D/g, '') === '150', after.big);
      ok('protein ring uses the new goal', /of 150 g/.test(after.ring || ''), after.ring);
      ok('phaseMode custom, goalLog13 has today', after.mode === 'custom' && eq(after.log, [[2350, 150]]), JSON.stringify(after.log));
      ok('quiz13 saved with path and answers', after.q?.path === 'suggest' && eq(after.q.answers, { age: 30, sex: 'male', height: 180, weight: 80, activity: 'moderate', goal: 'lose' }) && !Number.isNaN(Date.parse(after.q.at)));
      ok('journal entries untouched', eq(after.entries, entriesBefore));
      if (!process.env.QUIZ_REAL_PLAN) ok('hands over to CHADPlan13.open (cut, targets, confirmed, from quiz)', eq(after.plan, [{ kind: 'cut', targets: [2350, 150, 310, 65], confirmed: true, from: 'quiz' }]), JSON.stringify(after.plan));
      await shot(page, 'quiz-today-after-light');
      await page.evaluate(() => CHADApp.showView('settings')); await page.waitForTimeout(150);
      const form = await page.evaluate(() => ['daily-target', 'protein-goal', 'carbs-goal', 'fat-goal'].map(id => document.getElementById(id).value));
      ok('Settings form shows the new numbers', eq(form.map(Number), [2350, 150, 310, 65]), form.join(','));
      await page.evaluate(() => CHADApp.showView('today'));
      await page.getByRole('button', { name: /^Undo/ }).first().click(); await page.waitForTimeout(300);
      ok('Undo restores the previous targets', eq(await goals(page), before), (await goals(page)).join(','));
      ok('Undo removes the quiz record', (await page.evaluate(() => CHADApp.state().quiz13)) === undefined);
      await page.waitForTimeout(400);
      await page.getByRole('button', { name: /^Redo/ }).first().click(); await page.waitForTimeout(300);
      ok('Redo puts them back', eq(await goals(page), [2350, 150, 310, 65]));
      await page.reload(); await page.waitForTimeout(800);
      ok('reload: no quiz', !(await page.$('#quiz13')));
      ok('reload: targets persist', eq(await goals(page), [2350, 150, 310, 65]));
      ok('suggest flow: no page errors', errors.length === 0, errors.join(' | '));
      await ctx.close(); }

    // ---- 3) enter path (Steinbeezy), dark, 360 wide ----
    { const { ctx, page, errors } = await newPage(browser, { scheme: 'dark', size: { width: 360, height: 780 } });
      await pick(page, 'm3');
      await checkLayout(page, 'choose 360 dark', 0); await shot(page, 'quiz-choose-dark-360');
      const g0 = await goals(page);
      await page.click('#quiz13 [data-q13="enter"]');
      ok('enter step', (await step(page)) === 'enter');
      const pre = await page.evaluate(() => ['kcal', 'protein', 'carbs', 'fat'].map(k => document.getElementById('q13-' + k).value));
      // v13h: a fresh guest has no targets yet, so nothing is borrowed (prefill with set targets is checked in section 7)
      ok('enter: fresh guest starts with empty fields, no borrowed targets', pre.every(v => v === '') && g0[1] === 0, pre.join(',') + ' | ' + g0.join(','));
      await page.fill('#q13-protein', '0'); await next(page);
      ok('enter: protein 0 -> error, stays', (await step(page)) === 'enter' && await errorShown(page));
      await checkLayout(page, 'enter 360 dark (error)', 1); await shot(page, 'quiz-enter-error-dark-360');
      await page.fill('#q13-kcal', '2200'); await page.fill('#q13-protein', '180'); await page.fill('#q13-carbs', '200'); await page.fill('#q13-fat', '60');
      await next(page); await page.waitForTimeout(300);
      const s = await page.evaluate(() => ({ quiz: !!document.getElementById('quiz13'), q: CHADApp.state().quiz13, big: document.querySelector('#today13 .t13__big')?.textContent, plan: window.__plan13 || null }));
      ok('enter: saved 2200/180/200/60', !s.quiz && eq(await goals(page), [2200, 180, 200, 60]));
      ok('enter: quiz13 path enter, no answers', s.q?.path === 'enter' && !('answers' in s.q));
      ok('enter: Today shows 180 protein left', (s.big || '').replace(/\D/g, '') === '180', s.big);
      ok('enter: no phase hand-over', s.plan === null);
      ok('enter flow: no page errors', errors.length === 0, errors.join(' | '));
      await ctx.close(); }

    // ---- 4) Skip at a middle step: nothing changes, never returns ----
    { const { ctx, page, errors } = await newPage(browser);
      await pick(page, 'm2');
      const g0 = await goals(page), j0 = await H.journal(page);
      await page.click('#quiz13 [data-q13="suggest"]'); await page.fill('#q13-age', '41'); await page.click('[data-q13-sex="female"]'); await next(page);
      ok('skip test at body step', (await step(page)) === 'body');
      await page.click('#quiz13 .q13__skip'); await page.waitForTimeout(200);
      const j1 = await H.journal(page);
      ok('Skip: quiz closes, flag done', !(await page.$('#quiz13')) && (await flag(page)) === 'done');
      ok('Skip: targets and journal unchanged', eq(await goals(page), g0) && eq(j1, j0));
      await page.reload(); await page.waitForTimeout(800);
      ok('Skip: reload does not bring it back', !(await page.$('#quiz13')));
      ok('skip flow: no page errors', errors.length === 0, errors.join(' | '));
      await ctx.close(); }

    // ---- 5) mid-quiz reload re-opens; validation; under 18 ----
    { const { ctx, page, errors } = await newPage(browser, { scheme: 'dark' });
      await pick(page, 'm2');
      await page.click('#quiz13 [data-q13="suggest"]');
      await page.fill('#q13-age', '10'); await next(page);
      ok('age 10 -> error, stays on about', (await step(page)) === 'about' && await errorShown(page));
      await page.fill('#q13-age', '30'); await next(page);
      ok('no sex chosen -> error, stays on about', (await step(page)) === 'about' && await errorShown(page));
      await checkLayout(page, 'about dark (error)', 1); await shot(page, 'quiz-about-error-dark');
      await page.click('[data-q13-sex="unsaid"]'); await next(page);
      await page.fill('#q13-height', '100'); await page.fill('#q13-weight', '70'); await next(page);
      ok('height 100 -> error, stays on body', (await step(page)) === 'body' && await errorShown(page));
      await page.fill('#q13-height', '170'); await page.fill('#q13-weight', '400'); await next(page);
      ok('weight 400 -> error, stays on body', (await step(page)) === 'body' && await errorShown(page));
      await page.fill('#q13-weight', '70');
      await page.reload(); await page.waitForSelector('#quiz13', { timeout: 5000 }).catch(() => {});
      const re = await page.evaluate(() => ({ step: document.getElementById('quiz13')?.dataset.step, flag: localStorage.getItem('chad.quiz13'), focus: document.activeElement?.id }));
      ok('mid-quiz reload re-opens the quiz where it was', re.step === 'body' && re.flag === 'pending', JSON.stringify(re));
      await next(page); await page.click('[data-q13-activity="light"]'); await page.click('[data-q13-goal="maintain"]');
      ok('resumed answers carry to review', (await step(page)) === 'review');
      await page.fill('#q13-kcal', '500'); await next(page);
      ok('review: 500 kcal -> error, stays on review', (await step(page)) === 'review' && await errorShown(page));
      await checkLayout(page, 'review dark (error)', 1); await shot(page, 'quiz-review-error-dark');
      // under 18
      for (let i = 0; i < 4; i++) await page.click('#quiz13 .q13__back');
      ok('Back x4 from review reaches about', (await step(page)) === 'about');
      await page.fill('#q13-age', '16'); await next(page);
      const m = await page.evaluate(() => ({ step: document.getElementById('quiz13').dataset.step, text: document.getElementById('quiz13').textContent, inputs: document.querySelectorAll('#quiz13 input').length, enter: !!document.querySelector('#quiz13 [data-q13="enter"]'), skip: !!document.querySelector('#quiz13 .q13__skip'), back: !!document.querySelector('#quiz13 .q13__back') }));
      ok('age 16 -> minor step, no estimate shown', m.step === 'minor' && m.inputs === 0 && /adults \(18\+\)/.test(m.text) && /doctor, dietitian or coach/.test(m.text) && !/kcal/.test(m.text) && m.enter && m.skip && m.back, JSON.stringify({ ...m, text: undefined }));
      await checkLayout(page, 'minor dark', 1); await shot(page, 'quiz-minor-dark');
      await page.click('#quiz13 .q13__back');
      ok('minor Back -> about keeps age 16', (await step(page)) === 'about' && (await page.inputValue('#q13-age')) === '16');
      await next(page); await page.click('#quiz13 [data-q13="enter"]');
      ok('minor -> enter my targets', (await step(page)) === 'enter');
      await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      ok('Escape = Skip', !(await page.$('#quiz13')) && (await flag(page)) === 'done');
      ok('validation flow: no page errors', errors.length === 0, errors.join(' | '));
      await ctx.close(); }

    // ---- 6) Back on "choose" (first run) re-shows the name picker; a new pick re-opens the quiz ----
    { const { ctx, page, errors } = await newPage(browser);
      await pick(page, 'm2');
      await page.click('#quiz13 .q13__back'); await page.waitForTimeout(100);
      ok('choose Back (first run) -> name picker', !(await page.$('#quiz13')) && !!(await page.$('#onboard13')));
      await pick(page, 'm3');
      ok('new pick re-opens the quiz', (await step(page)) === 'choose' && (await page.evaluate(() => CHADProfile13.get().memberId)) === 'm3');
      ok('repick flow: no page errors', errors.length === 0, errors.join(' | '));
      await ctx.close(); }

    // ---- 6b) Regression: Escape still closes after a tap leaves focus on <body> (WebKit does not focus tapped buttons) ----
    { const { ctx, page, errors } = await newPage(browser);
      await pick(page, 'm2');
      await page.tap('#quiz13 [data-q13="suggest"]'); await page.tap('[data-q13-sex="female"]');
      await page.evaluate(() => document.activeElement?.blur());
      const where = await page.evaluate(() => document.activeElement?.tagName);
      await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      ok('Escape closes the quiz with focus on <body> (after taps)', where === 'BODY' && !(await page.$('#quiz13')) && (await flag(page)) === 'done', where);
      await page.keyboard.press('Escape');
      ok('Escape listener removed after close (no page errors)', errors.length === 0, errors.join(' | '));
      await ctx.close(); }

    // ---- 7) existing install (populated synthetic journal): never automatic; Settings rerun keeps past days ----
    { const fx = H.fixture();
      const { ctx, page, errors } = await newPage(browser, { scheme: 'dark', kv: fx });
      await page.waitForSelector('#today13', { timeout: 10000 }); await page.waitForTimeout(500);
      ok('existing install: no quiz on launch', !(await page.$('#quiz13')) && (await flag(page)) === null);
      const snap = () => page.evaluate(() => { const s = CHADApp.state(), keys = new Set(s.entries.map(e => e.day)); let k = s.journeyStartDate; const t = CHADApp.dayKey(); while (k < t) { keys.add(k); k = CHADQuest.shift(k, 1); } keys.delete(t); return { goals: Object.fromEntries([...keys].sort().map(k => [k, CHADApp.goals(k)])), entries: JSON.stringify(s.entries) }; });
      const s0 = await snap();
      await page.evaluate(() => CHADApp.showView('settings')); await page.waitForTimeout(150);
      const pos = await page.evaluate(() => { const b = document.getElementById('q13-open'); return { prev: b?.parentElement?.previousElementSibling?.id, text: b?.textContent, bg: b && getComputedStyle(b).backgroundColor }; });
      ok('Settings: quiet "Work out my targets" right after the Goals form', pos.prev === 'settings-form' && pos.text === 'Work out my targets' && pos.bg !== 'rgb(252, 228, 36)', JSON.stringify(pos));
      await page.evaluate(() => document.getElementById('q13-open').scrollIntoView({ block: 'center' })); await page.waitForTimeout(100); await shot(page, 'quiz-settings-entry-dark');
      await page.click('#q13-open');
      ok('Settings rerun opens at choose', (await step(page)) === 'choose');
      await page.click('#quiz13 .q13__back'); await page.waitForTimeout(100);
      ok('Settings: Back on choose just closes', !(await page.$('#quiz13')) && !(await page.$('#onboard13')));
      await page.click('#q13-open'); await page.click('#quiz13 [data-q13="enter"]');
      const preSet = await page.evaluate(() => ['kcal', 'protein', 'carbs', 'fat'].map(k => Number(document.getElementById('q13-' + k).value)));
      ok('enter with targets set: prefilled with today’s targets', eq(preSet, await goals(page)), preSet.join(','));
      await page.click('#quiz13 .q13__back'); await page.waitForTimeout(100); await page.click('#quiz13 .q13__back'); await page.waitForTimeout(100);
      ok('enter: Back twice closes without changes', !(await page.$('#quiz13')) && eq((await snap()).goals, s0.goals));
      await page.click('#q13-open'); await page.click('#quiz13 [data-q13="suggest"]');
      await page.fill('#q13-age', '35'); await page.click('[data-q13-sex="female"]'); await next(page);
      await page.fill('#q13-height', '168'); await page.fill('#q13-weight', '72.5'); await next(page);   // synthetic fixture
      await page.click('[data-q13-activity="very"]'); await page.click('[data-q13-goal="gain"]');
      const want = await page.evaluate(() => { const r = CHADQuiz13.estimate({ age: 35, sex: 'female', height: 168, weight: 72.5, activity: 'very', goal: 'gain' }); return [r.kcal, r.protein, r.carbs, r.fat]; });   // synthetic fixture
      await next(page); await page.waitForTimeout(300);
      const s1 = await snap();
      ok('rerun: today uses the new targets', eq(await goals(page), want), want.join(','));
      ok('rerun: goals for every past day are identical (Crew points stand)', eq(s1.goals, s0.goals), Object.keys(s0.goals).length + ' days');
      ok('rerun: journal entries untouched', s1.entries === s0.entries);
      if (!process.env.QUIZ_REAL_PLAN) ok('rerun: hands over to CHADPlan13 as bulk', (await page.evaluate(() => window.__plan13?.[0]?.kind)) === 'bulk');
      await page.evaluate(() => CHADApp.showView('settings')); await page.click('#q13-open');
      const pre = await page.evaluate(() => { document.querySelector('#quiz13 [data-q13="suggest"]').click(); return document.getElementById('q13-age').value; });
      ok('rerun is prefilled from the saved answers', pre === '35', pre);
      await page.keyboard.press('Escape'); await page.waitForTimeout(150);
      ok('Escape closes without changes', !(await page.$('#quiz13')) && eq(await goals(page), want));
      await page.reload(); await page.waitForTimeout(800);
      ok('existing install: still no quiz after reload', !(await page.$('#quiz13')));
      ok('existing install: no page errors', errors.length === 0, errors.join(' | '));
      await ctx.close(); }
  } catch (e) { ok('script ran without exceptions', false, e.stack); }
  finally { await browser.close(); server.close(); }
  const failed = results.filter(r => !r.pass);
  console.log(failed.length ? `FAIL v13-quiz-check: ${failed.length} of ${results.length} failed` : `PASS v13-quiz-check: ${results.length} checks (WebKit iPhone 390/360, light and dark)`);
  process.exit(failed.length ? 1 : 0);
})();
