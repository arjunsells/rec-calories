'use strict';
// CHAD v13: checkin13.js. Today's check-in block, right under the water card, for the day in view.
// 1) "Done today" chips from real data only: food, protein, water, weigh-in, training, photo. Nothing is invented.
// 2) Three one-tap check-ins (Trained, 10k steps, Slept 7h+) stored as state.checkin13[day] = {trained, steps, sleep}.
//    They never touch entries, goals or weights. Tap again to un-check. Undo in the toast.
// 3) One optional daily photo. Private: IndexedDB 'chad-photo13' (store 'days', key = day) on this phone only.
//    Never in localStorage, never in the journal or a backup, never sent anywhere. One per day: a new one replaces it.
//    A Mirror shot already entered on this phone counts, so no second photo is asked for. One photo per day: when a
//    Mirror shot is entered for a day that already has a check-in photo, the check-in copy is removed (dropDay), and it
//    comes back if that Mirror shot is withdrawn in the same session (e.g. its Undo).
(function () {
  const DB = 'chad-photo13', STORE = 'days', FLAGS = ['trained', 'steps', 'sleep'];
  const E = { food: '\u{1F37D}️', protein: '\u{1F969}', water: '\u{1F4A7}', weight: '⚖️', trained: '\u{1F3CB}️', photo: '\u{1F4F8}', steps: '\u{1F45F}', sleep: '\u{1F634}', done: '✅' };
  const BUTTONS = [['trained', 'Trained', E.trained], ['steps', '10k steps', E.steps], ['sleep', 'Slept 7h+', E.sleep]];
  const A = () => window.CHADApp, Q = () => window.CHADQuest;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const toast = (text, undo) => { try { window.CHADUX?.toast(text, undo); } catch (e) {} };

  /* ---------- real data for one day ---------- */
  const flagsOf = (s, key) => { const d = s?.checkin13?.[key]; const out = {}; if (d && typeof d === 'object') for (const f of FLAGS) if (d[f] === true) out[f] = true; return out; };
  function trainedLogged(s, key) {
    const q = s?.questsV5?.[key]; if (!q || typeof q !== 'object') return false;
    let fin = false; try { fin = !!window.CHADTrain?.finished(q); } catch (e) {}
    return fin || !!q.training || !!q.cardio || (Array.isArray(q.workout?.sets) && q.workout.sets.length > 0);
  }
  function facts(s, key) {
    const app = A(), q = s.questsV5?.[key] || {}, list = s.entries.filter(e => e.day === key);
    const t = app.totals(list), goal = app.goals(key), flags = flagsOf(s, key);
    let waterGoal = Infinity; try { waterGoal = Q().waterGoal(key); } catch (e) {}
    const w = s.weights13?.[key];
    return {
      food: list.length > 0,
      protein: list.length > 0 && goal.proteinGoal > 0 && t.protein >= goal.proteinGoal - 0.5,   // same rule as Today and Crew
      water: (Number(q.water) || 0) >= waterGoal,                            // same goal as the water card (quest12)
      weight: Number.isFinite(w) || Number.isFinite(q.weight),
      trained: trainedLogged(s, key) || !!flags.trained,
      flags
    };
  }

  /* ---------- check-in toggles (journal, one day, one flag) ---------- */
  function withFlag(st, key, flag, on) {
    const all = { ...(st.checkin13 && typeof st.checkin13 === 'object' && !Array.isArray(st.checkin13) ? st.checkin13 : {}) };
    const day = { ...(all[key] && typeof all[key] === 'object' ? all[key] : {}) };
    if (on) day[flag] = true; else delete day[flag];
    if (Object.keys(day).length) all[key] = day; else delete all[key];
    const next = { ...st };
    if (Object.keys(all).length) next.checkin13 = all; else delete next.checkin13;
    return next;
  }
  // forward/backward touch only this day's flag, so a later edit elsewhere survives an Undo (as app12 change()).
  function toggle(flag, key) {
    const app = A(), on = !flagsOf(app.state(), key)[flag], name = BUTTONS.find(b => b[0] === flag)[1];
    focusAfter = 'flag-' + flag;
    app.change({ label: name + (on ? ' ' + E.done : ' unchecked'), day: key, kind: on ? 'on' : 'off',
      forward: st => withFlag(st, key, flag, on), backward: st => withFlag(st, key, flag, !on) });
  }

  /* ---------- the private photo (IndexedDB only) ---------- */
  let dbp = null;
  function idb() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('no idb'));
      let r; try { r = indexedDB.open(DB, 1); } catch (e) { return reject(e); }
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
      r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); r.onblocked = () => reject(new Error('blocked'));
    }).catch(e => { dbp = null; throw e; });
    return dbp;
  }
  const tx = (mode, fn) => idb().then(db => new Promise((resolve, reject) => { const t = db.transaction(STORE, mode), q = fn(t.objectStore(STORE)); t.oncomplete = () => resolve(q && q.result); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error); }));
  const idbGet = day => tx('readonly', s => s.get(day));
  const idbPut = (day, rec) => tx('readwrite', s => s.put(rec, day));
  const idbDel = day => tx('readwrite', s => s.delete(day));
  const mirrorShot = day => { try { const m = window.CHADMirror13; return m && typeof m.hasShot === 'function' ? Promise.resolve(m.hasShot(day)).then(Boolean, () => false) : Promise.resolve(false); } catch (e) { return Promise.resolve(false); } };

  // What this phone has for the day in view. url is an object URL for the thumbnail, revoked on every change.
  const photo = { day: null, rec: null, mirror: false, url: null, token: 0 };
  let busy = false, err = '', errDay = null, focusAfter = null, input = null, pickDay = null, current = null;
  function setRec(day, rec) {
    if (photo.url) { try { URL.revokeObjectURL(photo.url); } catch (e) {} photo.url = null; }
    photo.day = day; photo.rec = rec && rec.bytes ? rec : null;
    if (photo.rec) try { photo.url = URL.createObjectURL(new Blob([photo.rec.bytes], { type: photo.rec.type || 'image/jpeg' })); } catch (e) {}
  }
  let displaced = null;                         // { day, rec }: a check-in photo replaced by that day's Mirror shot
  async function dropDay(day) {                 // one photo per day: the Mirror shot wins
    let rec = null; try { rec = await idbGet(day); } catch (e) { rec = null; }
    if (rec && rec.bytes) { try { await idbDel(day); displaced = { day, rec }; } catch (e) { /* kept: shown as Mirror shot counts */ } }
    if (current && current.key === day) await loadPhoto(day);
  }
  async function loadPhoto(day) {
    const token = ++photo.token;
    let rec = null, mirror = false;
    try { rec = await idbGet(day); } catch (e) { rec = null; }
    try { mirror = await mirrorShot(day); } catch (e) { mirror = false; }
    if (rec && rec.bytes && mirror) { try { await idbDel(day); displaced = { day, rec }; rec = null; } catch (e) {} }
    else if (!rec && !mirror && displaced && displaced.day === day) {             // the Mirror shot was withdrawn
      const back = displaced.rec; displaced = null;
      try { await idbPut(day, back); rec = back; } catch (e) {}
    }
    if (token !== photo.token) return;
    photo.mirror = mirror; setRec(day, rec || null);
    paint();
  }

  async function take(file, day) {
    if (!file || busy || !day) return;
    if (file.type && !/^image\//.test(file.type)) { err = 'That file is not a photo. Try another.'; errDay = day; paint(); return; }
    busy = true; err = ''; paint();
    let prev = null, bytes;
    try { bytes = await file.arrayBuffer(); } catch (e) { busy = false; err = 'That photo would not open. Try another.'; errDay = day; paint(); return; }
    try { prev = await idbGet(day); } catch (e) { prev = null; }
    // Stored as bytes, not a Blob: Safari private mode and some WebViews refuse Blobs in IndexedDB.
    const rec = { day, bytes, type: file.type || 'image/jpeg', at: new Date().toISOString() };
    try { await idbPut(day, rec); }
    catch (e) { busy = false; err = 'Could not save the photo on this phone.'; errDay = day; await loadPhoto(day); return; }   // keep nothing
    busy = false; focusAfter = 'photo-replace';
    await loadPhoto(day);
    if (prev && prev.bytes) toast('Photo replaced', () => { focusAfter = 'photo-replace'; return restore(day, prev); });
    else toast('Photo saved ' + E.done, () => drop(day, true));
  }
  async function restore(day, rec) {
    try { await idbPut(day, rec); } catch (e) { err = 'Could not save the photo on this phone.'; errDay = day; }
    await loadPhoto(day);
  }
  async function drop(day, quiet) {
    let prev = null; try { prev = await idbGet(day); } catch (e) {}
    try { await idbDel(day); } catch (e) {}
    focusAfter = 'photo-take';
    await loadPhoto(day);
    if (!quiet && prev && prev.bytes) toast('Photo removed', () => { focusAfter = 'photo-replace'; return restore(day, prev); });
  }
  // The existing private capture pattern (as mirror13): a hidden file input, front camera on iPhone.
  function picker() {
    if (input) return input;
    input = el('input', 'ci13__file'); input.type = 'file'; input.accept = 'image/*'; input.setAttribute('capture', 'user');
    input.hidden = true; input.setAttribute('aria-hidden', 'true'); input.tabIndex = -1; input.id = 'checkin13-file';
    input.addEventListener('change', () => { const f = input.files && input.files[0], day = pickDay || current?.key; take(f, day).finally(() => { input.value = ''; }); });
    return input;
  }
  const pick = (day, capture = true) => {
    if (busy) return;
    pickDay = day; err = '';
    const field = picker();
    if (capture) field.setAttribute('capture', 'user'); else field.removeAttribute('capture');
    field.click();
  };

  /* ---------- view ---------- */
  function host() {
    let h = document.getElementById('checkin13');
    if (h) return h;
    const first = document.getElementById('first'); if (!first) return null;
    h = el('section', 'ci13'); h.id = 'checkin13'; h.setAttribute('aria-labelledby', 'ci13-title');
    const more = document.getElementById('daily-more');
    if (more) more.before(h); else first.append(h);
    h.append(picker(), el('div', 'ci13__body'));
    return h;
  }
  function chip(id, emoji, label, done, note) {
    const li = el('li', 'ci13__chip' + (done ? ' is-done' : '')); li.dataset.chip = id; li.dataset.done = String(done);
    const e = el('span', 'ci13__emoji', emoji); e.setAttribute('aria-hidden', 'true');
    const mark = el('span', 'ci13__mark', done ? '✓' : ''); mark.setAttribute('aria-hidden', 'true');
    li.append(e, el('span', 'ci13__label', label), mark, el('span', 'ci13__sr', done ? ', done' : ', not yet'));
    if (note) li.title = note;
    return li;
  }
  function photoRow(s, key, ownPhoto, mirror) {
    const box = el('div', 'ci13__photo'); box.dataset.photo = ownPhoto ? 'mine' : mirror ? 'mirror' : photo.day === key ? 'none' : 'loading';
    let progress = false; try { progress = !!window.CHADToday13?.photoDay?.(s, key); } catch (e) {}
    const btn = (label, cls, ci, fn) => { const b = el('button', 'ci13__pbtn ' + cls, label); b.type = 'button'; b.dataset.ci = ci; b.disabled = busy; b.addEventListener('click', fn); return b; };
    const name = progress ? 'Progress photo' : 'Daily photo';
    if (ownPhoto) {
      if (photo.url) { const im = el('img', 'ci13__thumb'); im.src = photo.url; im.alt = name + (key === A().dayKey() ? ', today' : ''); box.append(im); }
      const words = el('div', 'ci13__pwords');
      words.append(el('b', 'ci13__ptitle', (progress ? 'Progress photo' : 'Photo') + ' saved ' + E.done), el('span', 'ci13__pnote', 'Only on this phone.'));
      const acts = el('div', 'ci13__pacts');
      acts.append(btn('Retake', '', 'photo-replace', () => pick(key)), btn('Upload', '', 'photo-upload', () => pick(key, false)), btn('Remove', 'ci13__pbtn--link', 'photo-remove', () => drop(key, false)));
      words.append(acts); box.append(words);
    } else if (mirror) {
      const words = el('div', 'ci13__pwords');
      words.append(el('b', 'ci13__ptitle', 'Mirror shot counts ' + E.done), el('span', 'ci13__pnote', 'No second photo needed.'));
      box.append(el('span', 'ci13__pemoji', E.photo), words);
    } else {
      const b = btn(busy ? 'Saving…' : 'Take ' + name.toLowerCase(), 'ci13__pbtn--go', 'photo-take', () => pick(key));
      const actions = el('div', 'ci13__pacts');
      actions.append(b, btn('Upload', '', 'photo-upload', () => pick(key, false)));
      box.append(actions, el('span', 'ci13__pnote', 'Selfie or body photo. Stays on this phone.'));
    }
    return box;
  }
  function paint() {
    if (!current) return;
    const app = A(); if (!app?.state) return;
    const h = host(); if (!h) return;
    const s = app.state(), key = current.key, today = app.dayKey(), future = key > today;
    const prevFocus = document.activeElement && h.contains(document.activeElement) ? document.activeElement.dataset.ci : null;
    const body = el('div', 'ci13__body');
    const f = facts(s, key), ownPhoto = photo.day === key && !!photo.rec, mirror = photo.day === key && photo.mirror;
    const items = [
      ['food', E.food, 'Food logged', f.food], ['protein', E.protein, 'Protein hit', f.protein], ['water', E.water, 'Water', f.water],
      ['weight', E.weight, 'Weighed in', f.weight], ['trained', E.trained, 'Trained', f.trained], ['photo', E.photo, 'Photo', ownPhoto || mirror]
    ];
    const n = items.filter(x => x[3]).length;
    const head = el('div', 'ci13__head');
    const title = el('h2', 'ci13__eyebrow', 'Check-in'); title.id = 'ci13-title';
    const count = el('span', 'ci13__count', n + ' of ' + items.length + ' done');
    head.append(title, count);
    const label = key === today ? 'Done today' : 'Done · ' + (window.CHADUX?.dayLabel ? CHADUX.dayLabel(key) : key);
    const chips = el('ul', 'ci13__chips'); chips.setAttribute('aria-label', label);
    for (const [id, emoji, text, done] of items) chips.append(chip(id, emoji, text, done, id === 'photo' && mirror && !ownPhoto ? 'Mirror shot counts' : ''));
    const top = el('div', 'ci13__top'); top.append(head, el('p', 'ci13__sub', label));
    body.append(top, chips);
    if (future) body.append(el('p', 'ci13__pnote', 'Check in on the day.'));
    else {
      const row = el('div', 'ci13__btns'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', 'Check in');
      for (const [flag, text, emoji] of BUTTONS) {
        const on = !!f.flags[flag], b = el('button', 'ci13__btn' + (on ? ' is-on' : ''));
        b.type = 'button'; b.dataset.ci = 'flag-' + flag; b.dataset.flag = flag; b.setAttribute('aria-pressed', String(on));
        const e = el('span', 'ci13__emoji', emoji); e.setAttribute('aria-hidden', 'true');
        const mark = el('span', 'ci13__tick', on ? '✓' : ''); mark.setAttribute('aria-hidden', 'true');
        b.append(e, el('span', 'ci13__btnlabel', text), mark);
        b.addEventListener('click', () => toggle(flag, key));
        row.append(b);
      }
      body.append(row, photoRow(s, key, ownPhoto, mirror));
    }
    if (err && errDay === key) { const p = el('p', 'ci13__err', err); p.setAttribute('role', 'alert'); body.append(p); }
    h.querySelector('.ci13__body').replaceWith(body);
    // Keep focus on the control that was used (the block is rebuilt on every render).
    const want = focusAfter || prevFocus; focusAfter = null;
    if (want && (prevFocus || !document.activeElement || document.activeElement === document.body)) body.querySelector('[data-ci="' + want + '"]')?.focus({ preventScroll: true });
  }
  function render(detail) {
    const app = A(); if (!app?.state) return;
    const key = detail?.key || app.selectedKey?.() || app.dayKey();
    current = { key };
    if (photo.day !== key) { photo.mirror = false; setRec(null, null); loadPhoto(key); }
    try { paint(); } catch (e) { console.error('checkin13', e); }
  }
  document.addEventListener('chad:render', e => render(e.detail));
  // A Mirror shot taken on Crew counts here: re-check when a view changes.
  document.addEventListener('chad:view', () => { if (current) loadPhoto(current.key); });
  window.CHADCheckin13 = { render, facts, flags: flagsOf, dropDay, reloadPhoto: () => current && loadPhoto(current.key) };
})();
