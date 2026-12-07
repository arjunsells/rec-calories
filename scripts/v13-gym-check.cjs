// CHAD v13 · Gym check (WebKit, iPhone 390x844): the Gym tab opens on today's split with the current lift, the weight
// from last time, Same as last / +2.5 kg fill the kg, Log set + Undo, a set can be fixed, and the rest timer keeps true
// time through a reload (mocked clock). Screenshots light + dark. Synthetic journal in a disposable profile only.
const assert = require('node:assert/strict');
const path = require('node:path');
process.env.PLAYWRIGHT_MODULE ||= '/Users/arjunsharma/chad-webkit/node_modules/playwright';
const { serve } = require('./harness.cjs');
const { webkit } = require(process.env.PLAYWRIGHT_MODULE || '/Users/arjunsharma/chad-webkit/node_modules/playwright');
const SHOTS = process.env.SHOTS || '/private/tmp/claude-501/s/845363224592/scratchpad/shots';
const PORT = Number(process.env.PORT || 8300 + Math.floor(Math.random() * 600));
const MONDAY = '2026-11-23', START = '2026-11-23T16:30:00+09:30';            // a Push day, Darwin time

(async () => {
  const server = await serve(PORT), browser = await webkit.launch();
  const results = [];
  const ok = (name, fn) => fn().then(() => results.push('PASS ' + name));
  try {
    for (const scheme of ['light', 'dark']) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: scheme, reducedMotion: 'reduce' });
      await context.addInitScript(() => {
        if (localStorage.getItem('rec-calories-v1')) return;
        const at = Date.parse('2026-11-16T16:40:00+09:30');
        const sets = [['Incline DB press', 30, 8], ['Incline DB press', 30, 7], ['Machine chest press', 50, 10]].map(([x, kg, reps], i) => ({ x, kg, reps, at: at + i * 120000 }));
        localStorage.setItem('rec-calories-v1', JSON.stringify({ schemaVersion: 5, journeyStartDate: '2026-10-08', target: 1900, proteinGoal: 220, carbsGoal: 150, fatGoal: 45, entries: [],
          questsV5: { '2026-11-16': { training: true, workout: { id: 'push', start: at - 60000, end: at + 3600000, sets } } } }));
        localStorage.setItem('chad.profile13', JSON.stringify({ memberId: 'm1', at: '2026-11-16T00:00:00.000Z' }));
      });
      const page = await context.newPage(), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.clock.install({ time: new Date(START) });
      await page.goto(`http://127.0.0.1:${PORT}/`);
      await page.waitForFunction(() => !!window.CHADApp);
      const gym = async () => { await page.locator('[data-view=training]').tap(); await page.waitForSelector('#g13-name'); };
      await gym();
      const name = () => page.locator('#g13-name').textContent();
      const tag = ' [' + scheme + ']';

      await ok('opens on today\'s split and current lift' + tag, async () => {
        assert.equal(await page.evaluate(() => CHADApp.dayKey()), MONDAY);
        assert.match(await page.locator('.g13-eyebrow').textContent(), /^Push/);
        assert.equal(await name(), 'Incline DB press');
        const last = (await page.locator('#g13-last').innerText()).replace(/\s+/g, ' ');
        assert.match(last, /30 kg × 8/, 'last weight beside the first lift: ' + last);
      });
      await page.screenshot({ path: path.join(SHOTS, `gym-${scheme}.png`) });
      // Wednesday Muay Thai and Sunday rest: no lift block, the day's plan shows as before.
      const days = async () => { for (const [day, label] of [['2026-11-25T12:00:00+09:30', 'wed'], ['2026-11-29T12:00:00+09:30', 'sun']]) {
        await ok(label + ' renders without a lift block' + tag, async () => {
          await page.clock.setFixedTime(new Date(day)); await page.reload(); await page.waitForFunction(() => !!window.CHADApp);
          await page.locator('[data-view=training]').tap(); await page.waitForTimeout(300);
          assert.equal(await page.locator('.g13').count(), 0);
          assert.ok((await page.locator('#training-content').innerText()).length > 20);
          await page.screenshot({ path: path.join(SHOTS, `gym-${scheme}-${label}.png`) });
        });
      } };

      if (scheme === 'dark') { await days(); assert.deepEqual(errors, []); await context.close(); continue; }

      await ok('Same as last / +2.5 kg fill kg' + tag, async () => {
        await page.locator('#g13-kg').fill('12');
        await page.locator('#g13-plus').tap(); assert.equal(await page.locator('#g13-kg').inputValue(), '32.5');
        await page.locator('#g13-same').tap(); assert.equal(await page.locator('#g13-kg').inputValue(), '30'); assert.equal(await page.locator('#g13-reps').inputValue(), '8');
      });
      const sets = () => page.evaluate(k => (JSON.parse(localStorage.getItem('rec-calories-v1')).questsV5[k]?.workout?.sets || []).map(s => s.x + ' ' + s.kg + 'x' + s.reps), MONDAY);
      await ok('log set + Undo' + tag, async () => {
        await page.locator('#g13-log').tap();
        assert.deepEqual(await sets(), ['Incline DB press 30x8']);
        assert.equal(await page.locator('#g13-sets button.is-done').count(), 1);
        await page.locator('#undo-toast button').tap();
        assert.deepEqual(await sets(), [], 'Undo takes the first set (and the workout) back');
        assert.equal(await page.evaluate(k => JSON.parse(localStorage.getItem('rec-calories-v1')).questsV5[k], MONDAY), undefined, 'Undo leaves no empty day behind');
        await page.locator('#g13-same').tap(); await page.locator('#g13-log').tap();
        assert.deepEqual(await sets(), ['Incline DB press 30x8']);
      });
      await ok('fix a logged set' + tag, async () => {
        await page.locator('#g13-sets button.is-done').first().tap();
        await page.locator('#g13-fix-reps').fill('9'); await page.locator('#g13-fix-save').tap();
        assert.deepEqual(await sets(), ['Incline DB press 30x9']);
      });
      await ok('rest timer survives hide + reload' + tag, async () => {
        assert.equal(await page.locator('#g13-rest').isVisible(), true);
        const t0 = await page.locator('#g13-rest-time').textContent();
        assert.equal(t0, '2:00', 'rest starts at 2:00 for a 120 s lift: ' + t0);
        await page.clock.fastForward(30000);
        await page.reload(); await page.waitForFunction(() => !!window.CHADApp); await gym();
        const t1 = await page.locator('#g13-rest-time').textContent();
        assert.ok(t1 === '1:30' || t1 === '1:29', 'after 30 s and a reload the rest shows 1:30, not reset: ' + t1);
        await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
        await page.clock.fastForward(60000);
        await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: false, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
        const t2 = await page.locator('#g13-rest-time').textContent();
        assert.ok(t2 === '0:30' || t2 === '0:29', 'after 60 s hidden the rest shows 0:30: ' + t2);
        await page.screenshot({ path: path.join(SHOTS, 'gym-light-rest.png') });
        await page.clock.fastForward(31000);
        assert.equal(await page.locator('#g13-rest').isVisible(), false, 'rest ends on time');
      });
      await page.screenshot({ path: path.join(SHOTS, `gym-light-logged.png`) });
      await days();
      assert.deepEqual(errors, [], 'no page errors');
      await context.close();
    }
    console.log(results.join('\n') + '\nv13 gym check: PASS');
  } catch (err) { console.log(results.join('\n')); console.error('v13 gym check: FAIL\n' + (err.stack || err)); process.exitCode = 1; }
  finally { await browser.close(); server.close(); }
})();
