// v13 Today check-in + private daily photo (Mac WebKit, iPhone 390x844 and 360x780, light and dark). Synthetic data only.
// Asserts: chips come from real data only; check-in toggles set/unset state.checkin13 with Undo and never touch entries,
// goals or weights; Darwin-midnight rollover; missing/skipped/future days; reload persistence; one private photo a day
// in IndexedDB 'chad-photo13' (replace, Undo, remove, Undo); no image in localStorage, the journal, Crew keys or the
// backup export; no request with a body or off the local origin; Mirror shot counts (no duplicate); IndexedDB failure.
// node scripts/v13-checkin-check.cjs   (port 8173)
const path = require('node:path'), fs = require('node:fs'), zlib = require('node:zlib');
const H = require('./harness13.cjs');
const PORT = 8173, ORIGIN = 'http://127.0.0.1:' + PORT;
const SHOTS = process.env.SHOTS || '/private/tmp/claude-501/s/845363224592/scratchpad/v13b-shots';
const results = [];
const ok = (name, pass, info = '') => { results.push({ name, pass: !!pass }); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info ? ' · ' + info : '')); };
const TODAY = '2026-12-07';   // a Monday
const shift = (key, n) => { const d = new Date(key + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const D1 = shift(TODAY, -1), D2 = shift(TODAY, -2), D3 = shift(TODAY, -3), TOMORROW = shift(TODAY, 1);

// Tiny synthetic PNGs (solid colour squares), encoded here so the bytes are known.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }; })();
function png(size, [r, g, b]) {
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(CRC(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((size * 3 + 1) * size); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) raw.set([r, g, b], y * (size * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PNG1 = png(24, [220, 60, 40]), PNG2 = png(40, [40, 90, 220]);
const sig = buf => buf.length + ':' + CRC(buf);

function journal() {
  const e = (id, day, protein, kcal = 600) => ({ id, day, name: 'Test meal', kcal, protein, carbs: 50, fat: 15, at: day + 'T03:00:00.000Z', meal: 'Lunch', source: 'manual' });
  return {
    schemaVersion: 5, appVersion: 12, journeyStartDate: '2026-10-08', target: 1900, proteinGoal: 220, carbsGoal: 150, fatGoal: 45,
    entries: [e('syn-t1', TODAY, 130), e('syn-t2', TODAY, 125), e('syn-y1', D1, 100), e('syn-3', D3, 90)],
    weights13: { [TODAY]: 89.8, [D3]: 90.6 },
    questsV5: { [TODAY]: { water: 2 }, [D1]: { water: 3.5, training: true } },
    checkin13: { [D3]: { steps: 'yes', junk: 1 } }      // malformed on purpose: must never show as checked
  };
}

async function open(browser, { scheme = 'light', time = TODAY + 'T12:00:00+09:30', j = journal(), size, init } = {}) {
  const ctx = await H.context(browser, { colorScheme: scheme, ...(size ? { viewport: size } : {}) });
  await H.fakeTime(ctx, time);
  await H.seed(ctx, { 'rec-calories-v1': JSON.stringify(j) });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage(), errors = H.watch(page), reqs = [];
  page.on('request', r => reqs.push({ url: r.url(), method: r.method(), body: r.postData(), type: r.resourceType(), at: Date.now() }));
  await page.goto(ORIGIN + '/');
  // v13h hides the status chips and quick flag buttons (theme13.css); they stay in the DOM, so wait for them attached
  await page.waitForSelector('#checkin13 .ci13__btn', { state: 'attached', timeout: 10000 });
  await page.waitForTimeout(300);
  return { ctx, page, errors, reqs };
}
const chips = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#checkin13 [data-chip]')].map(c => [c.dataset.chip, c.dataset.done === 'true'])));
const pressed = page => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#checkin13 .ci13__btn')].map(b => [b.dataset.flag, b.getAttribute('aria-pressed') === 'true'])));
const st = page => page.evaluate(() => CHADApp.state());
const stored = page => H.journal(page);
const core = s => { const c = { ...s }; for (const k of ['checkin13', 'schemaVersion', 'appVersion']) delete c[k]; return JSON.stringify(c); };
const undo = async page => { await page.waitForTimeout(400); await page.getByRole('button', { name: /^Undo/ }).first().click(); await page.waitForTimeout(350); };
const toastText = page => page.evaluate(() => document.getElementById('undo-toast')?.textContent || '');
const go = async (page, key) => { await page.evaluate(k => CHADUX.goTo(k), key); await page.waitForTimeout(400); };
// The flag buttons are hidden in v13h, so the toggle logic is driven with a DOM click (same handler, no visible control).
const tap = async (page, flag) => { await page.evaluate(f => document.querySelector(`#checkin13 .ci13__btn[data-flag="${f}"]`).click(), flag); await page.waitForTimeout(250); };
const photos = page => page.evaluate(() => new Promise(resolve => {
  const r = indexedDB.open('chad-photo13', 1);
  r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('days')) r.result.createObjectStore('days'); };
  r.onsuccess = () => { const db = r.result, t = db.transaction('days', 'readonly'), s = t.objectStore('days'), out = []; s.openCursor().onsuccess = ev => { const c = ev.target.result; if (c) { const v = c.value; out.push({ key: c.key, day: v.day, type: v.type, len: v.bytes ? v.bytes.byteLength : -1, bytes: v.bytes ? Array.from(new Uint8Array(v.bytes)) : [] }); c.continue(); } else { db.close(); resolve(out); } }; };
  r.onerror = () => resolve({ error: String(r.error) });
}));
const recSig = r => r ? sig(Buffer.from(r.bytes)) : 'none';
async function choose(page, selector, buf, name) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null), page.click(selector)]);
  const file = { name, mimeType: 'image/png', buffer: buf };
  if (chooser) await chooser.setFiles(file); else await page.setInputFiles('#checkin13-file', file);
  await page.waitForTimeout(500);
  return !!chooser;
}
async function layout(page, label) {
  const m = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth, box = document.getElementById('checkin13'), r = box.getBoundingClientRect();
    const ctl = [...box.querySelectorAll('button')].map(b => b.getBoundingClientRect()).filter(x => x.width);
    const small = ctl.filter(x => x.height < 44 - 0.5 || x.width < 44 - 0.5).length;
    const outside = [...box.querySelectorAll('*')].filter(n => { const q = n.getBoundingClientRect(); return q.width && (q.right > vw + 0.5 || q.left < -0.5); }).length;
    const btns = [...box.querySelectorAll('.ci13__btn')].map(b => b.getBoundingClientRect()).filter(x => x.width); let gap = Infinity; for (let i = 1; i < btns.length; i++) gap = Math.min(gap, btns[i].left - btns[i - 1].right);
    return { sw: document.documentElement.scrollWidth, vw, right: r.right, small, outside, gap: Math.round(gap) };
  });
  ok(label + ': no horizontal overflow, block inside viewport', m.sw <= m.vw && m.right <= m.vw + 0.5 && m.outside === 0, JSON.stringify(m));
  ok(label + ': controls >= 44x44 and 8px apart', m.small === 0 && m.gap >= 8, 'small ' + m.small + ', gap ' + m.gap);
}
const shotOf = async (page, name) => { await page.evaluate(() => document.getElementById('checkin13').scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const server = await H.serve(PORT), browser = await H.launch();
  try {
    // ---------------- 1) Today: chips from real data, toggles, Undo, nothing else changes ----------------
    let { ctx, page, errors, reqs } = await open(browser, {});
    ok('context mode', true, ctx.mode);
    const place = await page.evaluate(() => { const c = document.getElementById('checkin13'), next = c.nextElementSibling; return { next: next && next.id, inFirst: c.parentElement.id }; });
    ok('v13h: block sits right before the More fold, outside it', place.next === 'daily-more' && place.inFirst === 'first', JSON.stringify(place));
    const simple = await page.evaluate(() => { const shown = sel => [...document.querySelectorAll(sel)].some(n => n.getClientRects().length > 0); return { top: shown('#checkin13 .ci13__top'), chips: shown('#checkin13 .ci13__chips'), btns: shown('#checkin13 .ci13__btn'), photo: shown('#checkin13 [data-ci="photo-take"]') }; });
    ok('v13h: check-in shows the photo only; status chips and quick buttons hidden by design', !simple.top && !simple.chips && !simple.btns && simple.photo, JSON.stringify(simple));
    const eyebrow = await page.textContent('#checkin13 .ci13__eyebrow');
    ok('eyebrow says Check-in', eyebrow.trim() === 'Check-in', eyebrow);
    const pGoal = await page.evaluate(k => CHADApp.goals(k).proteinGoal, TODAY);
    let c = await chips(page);
    ok('today chips match seeded real data', JSON.stringify(c) === JSON.stringify({ food: true, protein: true, water: false, weight: true, trained: false, photo: false }), JSON.stringify(c) + ' (protein goal ' + pGoal + ', eaten 255)');
    // Regression: read-only chips must not look like controls (no dashed border; not-done ones are plain text).
    const look = await page.evaluate(() => [...document.querySelectorAll('#checkin13 .ci13__chip')].map(n => { const cs = getComputedStyle(n); return { done: n.classList.contains('is-done'), border: cs.borderTopStyle === 'none' || cs.borderTopWidth === '0px', bg: cs.backgroundColor, cursor: cs.cursor }; }));
    ok('chips read as status, not buttons: no borders, not-done chips have no fill', look.every(x => x.border && x.cursor !== 'pointer') && look.filter(x => !x.done).every(x => x.bg === 'rgba(0, 0, 0, 0)'), JSON.stringify(look));
    let p = await pressed(page);
    ok('today buttons start unchecked', !p.trained && !p.steps && !p.sleep, JSON.stringify(p));
    const base = core(await st(page));
    await tap(page, 'trained');
    let s = await st(page);
    ok('Trained sets checkin13[today].trained only', JSON.stringify(s.checkin13[TODAY]) === '{"trained":true}', JSON.stringify(s.checkin13));
    c = await chips(page); p = await pressed(page);
    ok('Trained chip and button show done', c.trained && p.trained);
    ok('toast offers Undo', /Trained/.test(await toastText(page)) && /Undo/.test(await toastText(page)), await toastText(page));
    await undo(page); s = await st(page);
    ok('Undo removes the flag and the empty day', !s.checkin13?.[TODAY] && (await pressed(page)).trained === false, JSON.stringify(s.checkin13));
    await tap(page, 'trained'); await tap(page, 'steps'); await tap(page, 'sleep');
    s = await st(page);
    ok('three check-ins stored', JSON.stringify(s.checkin13[TODAY]) === JSON.stringify({ trained: true, steps: true, sleep: true }), JSON.stringify(s.checkin13[TODAY]));
    await tap(page, 'sleep'); s = await st(page);
    ok('tap again un-checks', JSON.stringify(s.checkin13[TODAY]) === JSON.stringify({ trained: true, steps: true }));
    const focus = await page.evaluate(() => ({ inHidden: !!document.activeElement?.closest?.('#checkin13 .ci13__btns'), visible: [...document.querySelectorAll('#checkin13 .ci13__btn')].some(b => b.getClientRects().length) }));
    ok('v13h: hidden quick buttons never hold focus after the rebuild', !focus.inHidden && !focus.visible, JSON.stringify(focus));
    await undo(page); s = await st(page);
    ok('Undo of un-check puts it back', s.checkin13[TODAY].sleep === true);
    for (const f of ['trained', 'steps', 'sleep']) await tap(page, f);
    s = await st(page);
    ok('removing the last flag deletes the day key', !(TODAY in (s.checkin13 || {})), JSON.stringify(s.checkin13));
    ok('no entries, goals, weights or quests changed by check-ins', core(s) === base);
    let j = await stored(page);
    ok('journal on disk matches (entries, weights, goals)', core(j) === base);

    // ---------------- 2) Past day editable, missing day, malformed day, future day ----------------
    await go(page, D1);
    c = await chips(page);
    ok('yesterday chips from real data (session + water)', JSON.stringify(c) === JSON.stringify({ food: true, protein: false, water: true, weight: false, trained: true, photo: false }), JSON.stringify(c));
    ok('past-day label', /Done · /.test(await page.textContent('#checkin13 .ci13__sub')), await page.textContent('#checkin13 .ci13__sub'));
    await tap(page, 'steps'); s = await st(page);
    ok('past day check-in saved on that day', s.checkin13?.[D1]?.steps === true && !s.checkin13?.[TODAY], JSON.stringify(s.checkin13));
    await go(page, D2);
    c = await chips(page); p = await pressed(page); s = await st(page);
    ok('missing day: nothing done, nothing invented', Object.values(c).every(v => !v) && Object.values(p).every(v => !v) && !s.checkin13?.[D2], JSON.stringify(c));
    await go(page, D3);
    c = await chips(page); p = await pressed(page);
    ok('malformed stored flags never show as checked', !p.steps && !p.trained && !p.sleep && c.food && c.weight && !c.trained, JSON.stringify({ c, p }));
    await go(page, TOMORROW);
    const fut = await page.evaluate(() => ({ btns: document.querySelectorAll('#checkin13 .ci13__btn').length, text: document.getElementById('checkin13').textContent }));
    ok('future day: no check-in buttons, says check in on the day', fut.btns === 0 && /Check in on the day/.test(fut.text));
    await go(page, TODAY);
    s = await st(page);
    ok('still no entries/goals/weights changed after past-day edit', core(s) === base);

    // ---------------- 3) Photo: take, replace, Undo, remove, Undo ----------------
    const photoStart = Date.now();
    ok('no photo stored yet', (await photos(page)).length === 0);
    const viaChooser = await choose(page, '#checkin13 [data-ci="photo-take"]', PNG1, 'synthetic-red.png');
    let ph = await photos(page);
    ok('photo: one record for today with the picked bytes', ph.length === 1 && ph[0].key === TODAY && ph[0].day === TODAY && recSig(ph[0]) === sig(PNG1) && ph[0].type === 'image/png', (viaChooser ? 'file chooser' : 'setInputFiles') + ' · ' + JSON.stringify(ph.map(r => [r.key, r.len])));
    c = await chips(page);
    const thumb = await page.evaluate(() => { const im = document.querySelector('#checkin13 .ci13__thumb'); return im ? { src: im.src.slice(0, 5), w: im.naturalWidth } : null; });
    ok('photo chip done, thumbnail shown from an object URL', c.photo && thumb && thumb.src === 'blob:' && thumb.w === 24, JSON.stringify(thumb));
    ok('toast: Photo saved', /Photo saved/.test(await toastText(page)), await toastText(page));
    await choose(page, '#checkin13 [data-ci="photo-replace"]', PNG2, 'synthetic-blue.png');
    ph = await photos(page);
    ok('replace: still one record, new bytes', ph.length === 1 && recSig(ph[0]) === sig(PNG2), JSON.stringify(ph.map(r => [r.key, r.len])));
    ok('toast: Photo replaced', /Photo replaced/.test(await toastText(page)), await toastText(page));
    await undo(page); ph = await photos(page);
    ok('Undo restores the previous bytes', ph.length === 1 && recSig(ph[0]) === sig(PNG1));
    const w2 = await page.evaluate(() => document.querySelector('#checkin13 .ci13__thumb')?.naturalWidth);
    ok('thumbnail follows the restored photo', w2 === 24, String(w2));
    await page.click('#checkin13 [data-ci="photo-remove"]'); await page.waitForTimeout(400);
    ph = await photos(page); c = await chips(page);
    ok('remove: no record, chip not done, take button back', ph.length === 0 && !c.photo && await page.$('#checkin13 [data-ci="photo-take"]') !== null);
    ok('toast: Photo removed', /Photo removed/.test(await toastText(page)), await toastText(page));
    await undo(page); ph = await photos(page);
    ok('Undo of remove restores the photo', ph.length === 1 && recSig(ph[0]) === sig(PNG1));
    await tap(page, 'steps');
    s = await st(page);
    ok('photo never enters the journal', core(s) === base && !JSON.stringify(s).includes('bytes'));

    // ---------------- 4) Reload keeps flags and photo ----------------
    await page.reload(); await page.waitForSelector('#checkin13 .ci13__btn', { state: 'attached' }); await page.waitForTimeout(600);
    c = await chips(page); p = await pressed(page);
    ok('reload: flags persist', p.steps && !p.trained && !p.sleep, JSON.stringify(p));
    ok('reload: photo persists', c.photo && (await page.$('#checkin13 .ci13__thumb')) !== null && (await photos(page)).length === 1);
    await layout(page, '390 light');
    await shotOf(page, 'checkin-light-390');

    // ---------------- 5) Privacy: storage, Crew keys, backup export, network ----------------
    const ls = await H.storage(page);
    const lsText = Object.entries(ls).map(([k, v]) => k + '=' + v).join('\n');
    ok('localStorage: no image data, no long base64, sane size', !/data:image/i.test(lsText) && !/[A-Za-z0-9+/]{200,}/.test(lsText) && lsText.length < 100000, lsText.length + ' chars, keys: ' + Object.keys(ls).join(','));
    const crewKeys = Object.keys(ls).filter(k => /crew13\.(outbox|pushed)/.test(k));
    ok('Crew outbox/pushed hold no photo', crewKeys.every(k => !/bytes|image|photo|checkin/i.test(ls[k])), crewKeys.join(',') || 'no Crew keys on this phone');
    ok('photo database is not in localStorage', !Object.keys(ls).some(k => /photo13/.test(k)));
    await page.evaluate(() => { const o = URL.createObjectURL.bind(URL); window.__blobs = []; URL.createObjectURL = b => { window.__blobs.push(b); return o(b); }; CHADApp.showView('settings'); });
    await page.waitForSelector('#export-backup', { timeout: 5000 });
    await page.click('#export-backup'); await page.waitForTimeout(300);
    const exp = await page.evaluate(async () => { const b = window.__blobs.filter(x => /json/.test(x.type)).pop(); return b ? await b.text() : null; });
    ok('backup export has no photo', exp && !/data:image|chad-photo13|"bytes"/i.test(exp) && !/[A-Za-z0-9+/]{200,}/.test(exp) && JSON.parse(exp).journal.checkin13?.[TODAY]?.steps === true, exp ? exp.length + ' chars' : 'no export captured');
    const bad = reqs.filter(r => !(r.url.startsWith(ORIGIN + '/') || r.url.startsWith('blob:' + ORIGIN) || r.url.startsWith('data:')) || r.body || r.method !== 'GET');
    ok('network: every request same-origin GET without a body', bad.length === 0, bad.slice(0, 3).map(r => r.method + ' ' + r.url).join(' | ') + ' (' + reqs.length + ' requests)');
    const after = reqs.filter(r => r.at >= photoStart && !r.url.startsWith('blob:'));
    const staticGet = r => r.method === 'GET' && !r.body && r.url.startsWith(ORIGIN + '/') && !/photo|upload|crew\/|api/i.test(new URL(r.url).pathname) && /\.(js|css|html|woff2|ttf|svg|png|webmanifest|json)$|^\/$/.test(new URL(r.url).pathname);
    const odd = after.filter(r => !staticGet(r));
    ok('network after photo capture: only same-origin static GETs (the reload)', odd.length === 0, after.length + ' requests' + (odd.length ? ' · odd: ' + odd.map(r => r.method + ' ' + r.type + ' ' + r.url).join(', ') : ''));
    ok('no page errors (main)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    // ---------------- 6) Rollover across Darwin midnight ----------------
    ({ ctx, page, errors } = await open(browser, { time: TODAY + 'T23:59:00+09:30' }));
    await tap(page, 'trained');
    await choose(page, '#checkin13 [data-ci="photo-take"]', PNG1, 'synthetic-red.png');
    await page.clock.fastForward('02:30'); await page.waitForTimeout(800);
    const nk = await page.evaluate(() => CHADApp.dayKey());
    if (nk === TODAY) { await page.clock.runFor(61000); await page.waitForTimeout(500); }
    const NEW = shift(TODAY, 1);
    const roll = await page.evaluate(() => ({ key: CHADApp.dayKey(), sel: CHADApp.selectedKey(), sub: document.querySelector('#checkin13 .ci13__sub').textContent }));
    p = await pressed(page); c = await chips(page);
    ok('rollover: new Darwin day shows fresh unchecked buttons', roll.key === NEW && roll.sel === NEW && roll.sub === 'Done today' && !p.trained && !p.steps && !p.sleep, JSON.stringify(roll) + ' ' + JSON.stringify(p));
    ok('rollover: new day has no photo, nothing carried over', !c.photo && !c.trained && !c.food && (await page.$('#checkin13 [data-ci="photo-take"]')) !== null, JSON.stringify(c));
    s = await st(page);
    ok("rollover: yesterday's flags kept", s.checkin13?.[TODAY]?.trained === true && !s.checkin13?.[NEW], JSON.stringify(s.checkin13));
    // v13h: the week strip lives under the closed "More food and progress" fold; open it as a user would
    if (!(await page.evaluate(() => document.getElementById('daily-more')?.open))) await page.click('#daily-more > summary');
    await page.click(`#week [data-day="${TODAY}"]`); await page.waitForTimeout(500);
    p = await pressed(page); c = await chips(page);
    ok('week strip: yesterday shows its check-in and photo', p.trained && c.trained && c.photo, JSON.stringify({ p, photo: c.photo }));
    ok('no page errors (rollover)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    // ---------------- 7) Mirror shot exists: counts, no second photo ----------------
    ({ ctx, page, errors } = await open(browser, { scheme: 'dark' }));
    await page.evaluate(day => new Promise(resolve => {
      const r = indexedDB.open('chad-mirror13', 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('photos')) r.result.createObjectStore('photos'); };
      r.onsuccess = () => { const db = r.result, t = db.transaction('photos', 'readwrite'); t.objectStore('photos').put({ day, bytes: new Uint8Array([1, 2, 3]).buffer, type: 'image/png', score: 50, parts: { light: 10, contrast: 10, sharpness: 15, colour: 15 }, category: 'sharpness', method: 'craft-1', status: 'entered', at: new Date().toISOString() }, day); t.oncomplete = () => { db.close(); resolve(); }; };
    }), TODAY);
    await page.reload(); await page.waitForSelector('#checkin13 .ci13__btn', { state: 'attached' }); await page.waitForTimeout(700);
    const mir = await page.evaluate(() => ({ mode: document.querySelector('#checkin13 .ci13__photo')?.dataset.photo, text: document.querySelector('#checkin13 .ci13__photo')?.textContent, take: !!document.querySelector('#checkin13 [data-ci="photo-take"]'), has: typeof CHADMirror13?.hasShot }));
    c = await chips(page);
    ok('Mirror shot counts: photo chip done, no second capture asked', mir.mode === 'mirror' && /Mirror shot counts/.test(mir.text) && !mir.take && c.photo && mir.has === 'function', JSON.stringify(mir));
    ok('Mirror case: no check-in photo stored', (await photos(page)).length === 0);
    await layout(page, '390 dark');
    await shotOf(page, 'checkin-dark-mirror-390');
    ok('no page errors (mirror)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    // ---------------- 7b) Regression: check-in photo first, then a Mirror shot: one photo per day, not two ----------------
    ({ ctx, page, errors } = await open(browser, {}));
    await choose(page, '#checkin13 [data-ci="photo-take"]', PNG1, 'synthetic-red.png');
    ok('7b: check-in photo stored first', (await photos(page)).length === 1);
    await page.evaluate(b64 => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return CHADMirror13.take(new File([u], 'synthetic-blue.png', { type: 'image/png' })); }, PNG2.toString('base64'));
    await page.waitForTimeout(600);
    const dup = await page.evaluate(async () => ({ mirror: await CHADMirror13.hasShot(CHADApp.dayKey()), mode: document.querySelector('#checkin13 .ci13__photo')?.dataset.photo }));
    const after7b = await photos(page);
    ok('7b: Mirror shot entered; the check-in copy is gone (no duplicate); block says Mirror shot counts', dup.mirror && after7b.length === 0 && dup.mode === 'mirror', JSON.stringify({ ...dup, checkin: after7b.length }));
    await page.evaluate(() => CHADMirror13.withdraw()); await page.waitForTimeout(400);
    await page.evaluate(() => CHADCheckin13.reloadPhoto()); await page.waitForTimeout(500);
    const back7b = await photos(page), mode7b = await page.evaluate(() => document.querySelector('#checkin13 .ci13__photo')?.dataset.photo);
    ok('7b: withdrawing the Mirror shot brings the check-in photo back', back7b.length === 1 && recSig(back7b[0]) === sig(PNG1) && mode7b === 'mine', JSON.stringify({ n: back7b.length, mode: mode7b }));
    ok('no page errors (7b one photo per day)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();

    // ---------------- 8) Dark plain + 360 wide light and dark ----------------
    ({ ctx, page, errors } = await open(browser, { scheme: 'dark' }));
    await tap(page, 'trained');
    await shotOf(page, 'checkin-dark-390');
    await ctx.close();
    for (const scheme of ['light', 'dark']) {
      ({ ctx, page, errors } = await open(browser, { scheme, size: { width: 360, height: 780 } }));
      await tap(page, 'sleep');
      await choose(page, '#checkin13 [data-ci="photo-take"]', PNG2, 'synthetic-blue.png');
      await layout(page, '360 ' + scheme);
      await shotOf(page, 'checkin-' + scheme + '-360');
      ok('no page errors (360 ' + scheme + ')', errors.length === 0, errors.slice(0, 3).join(' / '));
      await ctx.close();
    }

    // ---------------- 9) IndexedDB refuses (private mode): says so, keeps nothing ----------------
    ({ ctx, page, errors } = await open(browser, { init: () => { const o = IDBFactory.prototype.open; IDBFactory.prototype.open = function (name, v) { if (name === 'chad-photo13') throw new DOMException('denied', 'InvalidStateError'); return o.call(this, name, v); }; } }));
    await choose(page, '#checkin13 [data-ci="photo-take"]', PNG1, 'synthetic-red.png');
    const fail = await page.evaluate(() => ({ err: document.querySelector('#checkin13 .ci13__err')?.textContent || '', thumb: !!document.querySelector('#checkin13 .ci13__thumb'), chip: document.querySelector('#checkin13 [data-chip="photo"]').dataset.done }));
    const ls2 = await H.storage(page);
    ok('IndexedDB failure: plain message, nothing kept', /Could not save the photo on this phone\./.test(fail.err) && !fail.thumb && fail.chip === 'false' && !/data:image|[A-Za-z0-9+/]{200,}/.test(JSON.stringify(ls2)), JSON.stringify(fail));
    ok('no page errors (IndexedDB failure)', errors.length === 0, errors.slice(0, 3).join(' / '));
    await ctx.close();
  } finally { await browser.close(); server.close(); }
  const failed = results.filter(r => !r.pass);
  console.log(failed.length ? 'FAILED ' + failed.length + '/' + results.length : 'PASS v13-checkin-check ' + results.length + '/' + results.length);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
