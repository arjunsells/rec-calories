'use strict';
// CHAD v13 · Gym: "What do I lift next?" On today's gym day the Gym tab opens on the current lift: its name, the
// prescription and the weight from last time, two fill buttons (Same as last time, +2.5 kg), kg/reps and one Log set
// button. Sets are journal changes (Undo like everything else); a logged set opens a small sheet to fix kg/reps.
// The rest timer lives in the shared device store "chad.gym" (ui.rest {until,total,at}, ms timestamps, the same as
// gym11.js), so it shows true time after the app is hidden, suspended or reloaded.
(() => {
  const STORE = 'chad.gym';
  const T = () => window.CHADTrain, A = () => window.CHADApp;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  let ticker = null;

  const loadUI = () => { try { const v = JSON.parse(localStorage.getItem(STORE) || 'null'); return v && typeof v.key === 'string' ? v : null; } catch { return null; } };
  const saveUI = v => { try { if (v) localStorage.setItem(STORE, JSON.stringify(v)); else localStorage.removeItem(STORE); } catch { /* screen state only */ } };
  const uiFor = key => { const v = loadUI(); return v && v.key === key ? { kg: {}, reps: {}, ex: 0, rest: null, open: false, ...v } : { key, open: false, ex: 0, kg: {}, reps: {}, rest: null }; };
  const clock = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const kgText = n => T().kgText(n);
  const setText = (s, e) => e.kind === 'time' ? s.reps + ' s' : (s.kg > 0 ? kgText(s.kg) + ' kg × ' : '') + s.reps + (s.kg > 0 ? '' : ' reps');
  const withWorkout = (s, key, fn) => { const w = s.questsV5?.[key]?.workout; return w ? A().patchDay(s, key, { workout: fn({ ...w, sets: Array.isArray(w.sets) ? w.sets : [] }) }) : s; };

  // The lift to do now: the first one in program order with sets still to do.
  function currentIndex(state, key) {
    const s = T().plan(key), w = state.questsV5?.[key]?.workout;
    return s.ex.findIndex(e => T().setsFor(w, e.name).length < e.sets);
  }

  function fill(kg, reps) {
    const k = $('g13-kg'), r = $('g13-reps');
    if (k && kg != null) k.value = String(kg);
    if (r && reps != null) r.value = String(reps);
    window.CHADMotion?.haptic?.('tap');
  }

  function logSet(key, e) {
    const app = A(); if (!app) return;
    const state = app.state(), d = state.questsV5?.[key] || {}, w = d.workout, s = T().plan(key);
    if (w?.end) return;
    let kg = e.kind === 'time' ? 0 : Number($('g13-kg')?.value || 0), reps = Number($('g13-reps')?.value);
    if (e.kind === 'kg' && !(kg > 0)) { app.message('Add the weight first', true); $('g13-kg')?.focus(); return; }
    if (!(reps >= 1 && reps <= 300)) { app.message(e.kind === 'time' ? 'How many seconds?' : 'How many reps?', true); $('g13-reps')?.focus(); return; }
    kg = Math.round(Math.max(0, Math.min(500, kg)) * 10) / 10; reps = Math.round(reps);
    const at = Date.now(), set = { x: e.name, kg, reps, at }, n = T().setsFor(w, e.name).length + 1, was = app.shape(state, key);
    // The rest starts with the set (saved first, so the render after the change already shows it).
    const before = loadUI(), ui = uiFor(key);
    ui.kg = { ...ui.kg, [e.name]: kg }; ui.reps = { ...ui.reps, [e.name]: reps };
    const p = T().progress(state, key);
    ui.rest = p.done + 1 < p.total ? { until: at + e.rest * 1000, total: e.rest * 1000, at } : null;
    saveUI(ui);
    const label = (e.kind === 'time' ? 'Sprint ' : 'Set ') + n + ' · ' + setText(set, e);
    const ok = w
      ? app.change({ label, kind: 'on', positive: true, day: key,
        forward: st => withWorkout(st, key, wk => ({ ...wk, sets: [...wk.sets.filter(x => !(x.at === at && x.x === e.name)), set] })),
        backward: st => withWorkout(st, key, wk => ({ ...wk, sets: wk.sets.filter(x => !(x.at === at && x.x === e.name)) })) })
      // No workout yet: the first set starts it, as one change (Undo takes both back).
      : app.change({ label, kind: 'on', positive: true, day: key,
        forward: st => app.patchDay(st, key, { workout: { id: s.id, start: at, sets: [set] } }),
        backward: st => app.patchDay(st, key, { workout: undefined }, was) });
    if (!ok) { saveUI(before); return; }
    window.CHADMotion?.haptic?.('success');
  }

  // Fix a logged set: kg and reps in a small sheet. Save is one change; Remove takes the set out (both undoable).
  function fixSet(key, e, set, j) {
    const ux = window.CHADUX; if (!ux?.detail) return;
    const wrap = el('div', 'g13-fix');
    const field = (id, label, value, unit, mode) => { const l = el('label', 'g13-field'); const i = el('input'); i.id = id; i.type = 'number'; i.inputMode = mode; i.value = String(value); i.min = '0'; i.setAttribute('aria-label', label); l.append(i, el('span', '', unit)); return l; };
    const row = el('div', 'g13-inputs');
    if (e.kind !== 'time') row.append(field('g13-fix-kg', 'Weight in kg', set.kg, e.kind === 'bw' ? '+kg' : 'kg', 'decimal'));
    row.append(field('g13-fix-reps', e.kind === 'time' ? 'Seconds' : 'Reps', set.reps, e.kind === 'time' ? 's' : 'reps', 'numeric'));
    wrap.append(row);
    const same = x => x.at === set.at && x.x === set.x;
    const save = btn('g13-btn g13-btn--go', 'Save', () => {
      const kg = e.kind === 'time' ? 0 : Math.round(Math.max(0, Math.min(500, Number($('g13-fix-kg').value || 0))) * 10) / 10, reps = Math.round(Number($('g13-fix-reps').value));
      if (!(reps >= 1 && reps <= 300) || (e.kind === 'kg' && !(kg > 0))) { A().message('Check the numbers', true); return; }
      ux.closeSheets?.();
      if (kg === set.kg && reps === set.reps) return;
      const fixed = { ...set, kg, reps };
      A().change({ label: 'Set ' + (j + 1) + ' fixed · ' + setText(fixed, e), kind: 'save', day: key,
        forward: st => withWorkout(st, key, wk => ({ ...wk, sets: wk.sets.map(x => same(x) ? fixed : x) })),
        backward: st => withWorkout(st, key, wk => ({ ...wk, sets: wk.sets.map(x => same(x) ? set : x) })) });
    });
    save.id = 'g13-fix-save';
    const remove = btn('g13-btn g13-btn--quiet', 'Remove set', () => {
      ux.closeSheets?.();
      const w = A().state().questsV5?.[key]?.workout, index = (w?.sets || []).findIndex(same);
      A().change({ label: 'Set ' + (j + 1) + ' removed', kind: 'off', day: key,
        forward: st => withWorkout(st, key, wk => ({ ...wk, sets: wk.sets.filter(x => !same(x)) })),
        backward: st => withWorkout(st, key, wk => { const sets = wk.sets.filter(x => !same(x)); sets.splice(Math.max(0, Math.min(index, sets.length)), 0, set); return { ...wk, sets }; }) });
    });
    remove.id = 'g13-fix-remove';
    wrap.append(save, remove);
    ux.detail((e.kind === 'time' ? 'Sprint ' : 'Set ') + (j + 1) + ' · ' + e.name, [wrap]);
  }

  function paintRest() {
    const box = $('g13-rest'); if (!box) { clearInterval(ticker); ticker = null; return; }
    const ui = loadUI(), key = box.dataset.key, rest = ui && ui.key === key ? ui.rest : null, left = rest ? rest.until - Date.now() : 0;
    if (!rest || left <= 0) {
      if (rest && left <= 0) { ui.rest = null; saveUI(ui); window.CHADMotion?.haptic?.('success'); }
      box.hidden = true; clearInterval(ticker); ticker = null; return;
    }
    box.hidden = false;
    $('g13-rest-time').textContent = clock(left + 999);
    box.style.setProperty('--p', String(Math.max(0, Math.min(1, 1 - left / rest.total))));
    if (!ticker) ticker = setInterval(paintRest, 250);
  }

  function render(state, key) {
    const page = $('training'), box = $('training-content');
    box?.querySelector('.g13')?.remove();
    document.documentElement.classList.remove('g13-on');
    if (!page || !box || page.hidden || !state || !T() || !A()) return;
    const today = A().dayKey(), s = T().plan(key), w = state.questsV5?.[key]?.workout;
    if (key !== today || s.kind !== 'gym' || w?.end || T().finished(state.questsV5?.[key])) return;
    const i = currentIndex(state, key); if (i < 0) return;
    const e = s.ex[i], mine = T().setsFor(w, e.name), have = mine.length, top = T().last(state, e.name, key);
    // A rest whose set was undone goes with it.
    const ui = uiFor(key);
    if (ui.rest && !(w?.sets || []).some(x => x.at === ui.rest.at)) { ui.rest = null; saveUI(ui); }

    const sec = el('section', 'g13'); sec.setAttribute('aria-labelledby', 'g13-name');
    const p = T().progress(state, key);
    sec.append(el('p', 'g13-eyebrow', s.name + (s.deload ? ' · deload' : '') + ' · lift ' + (i + 1) + ' of ' + s.ex.length));
    const head = el('div', 'g13-head');
    const name = el('h2', 'g13-name', e.name); name.id = 'g13-name';
    const lastBox = el('div', 'g13-last'); lastBox.id = 'g13-last';
    if (e.kind === 'time') lastBox.append(el('small', '', 'Target'), el('b', '', T().reps(e)));
    else if (top) lastBox.append(el('small', '', 'Last time'), el('b', '', top.kg > 0 ? kgText(top.kg) + ' kg' : 'BW'), el('span', '', '× ' + top.reps));
    else lastBox.append(el('small', '', 'New lift'), el('b', 'g13-first', 'First time'));
    head.append(name, lastBox); sec.append(head);
    sec.append(el('p', 'g13-rx', T().rx(e) + (e.kind === 'time' ? '' : ' reps') + ' · rest ' + T().restText(e.rest) + ' · ' + p.done + '/' + p.total + ' sets'));

    // Sets: done ones (tap to fix), then the ones to go.
    const sets = el('div', 'g13-sets'); sets.id = 'g13-sets'; sets.setAttribute('role', 'group'); sets.setAttribute('aria-label', 'Sets');
    for (let j = 0; j < Math.max(e.sets, have); j++) {
      const set = mine[j];
      if (set) { const b = btn('g13-set is-done', e.kind === 'time' ? set.reps + 's' : (set.kg > 0 ? kgText(set.kg) + '×' : '×') + set.reps, () => fixSet(key, e, set, j)); b.dataset.set = String(j); b.setAttribute('aria-label', 'Set ' + (j + 1) + ': ' + setText(set, e) + '. Fix'); sets.append(b); }
      else { const t = el('span', 'g13-set' + (j === have ? ' is-next' : ''), String(j + 1)); t.setAttribute('aria-hidden', 'true'); sets.append(t); }
    }
    sec.append(sets);

    // Fill buttons, then kg and reps, then the one primary button.
    const prev = mine.at(-1), sug = T().suggest(e, top);
    const kg0 = prev ? prev.kg : ui.kg?.[e.name] ?? (top ? top.kg : sug.kg), reps0 = prev ? prev.reps : ui.reps?.[e.name] ?? sug.reps;   // the last set today (as fixed), else typed, else last time
    if (e.kind !== 'time') {
      const fills = el('div', 'g13-fills');
      const same = btn('g13-btn', 'Same as last', () => top && fill(top.kg, top.reps)); same.id = 'g13-same'; same.disabled = !top;
      same.setAttribute('aria-label', 'Same as last time');
      const plus = btn('g13-btn', '+' + kgText(T().STEP) + ' kg', () => { const base = top ? top.kg : Number($('g13-kg').value || 0); fill(Math.round((base + T().STEP) * 10) / 10, top ? e.reps[0] : null); }); plus.id = 'g13-plus';
      fills.append(same, plus); sec.append(fills);
    }
    const inputs = el('div', 'g13-inputs');
    const field = (id, label, value, unit, mode, step) => { const l = el('label', 'g13-field'); const i2 = el('input'); i2.id = id; i2.type = 'number'; i2.inputMode = mode; i2.step = step; i2.min = '0'; i2.placeholder = '–'; i2.autocomplete = 'off'; i2.setAttribute('aria-label', label); if (value != null) i2.value = String(value); l.append(i2, el('span', '', unit)); return l; };
    if (e.kind !== 'time') inputs.append(field('g13-kg', 'Weight in kg', kg0, e.kind === 'bw' ? '+kg' : 'kg', 'decimal', '0.5'));
    inputs.append(field('g13-reps', e.kind === 'time' ? 'Seconds' : 'Reps', reps0, e.kind === 'time' ? 's' : 'reps', 'numeric', '1'));
    sec.append(inputs);
    const go = btn('g13-btn g13-btn--go', (e.kind === 'time' ? 'Log sprint ' : 'Log set ') + (have + 1) + ' of ' + e.sets, () => logSet(key, e)); go.id = 'g13-log';
    sec.append(go);

    const rest = el('div', 'g13-rest'); rest.id = 'g13-rest'; rest.dataset.key = key; rest.hidden = true;
    const t = el('b', '', ''); t.id = 'g13-rest-time'; t.setAttribute('role', 'timer'); t.setAttribute('aria-live', 'off');
    const more = btn('g13-link', '+15 s', () => { const u = uiFor(key); if (u.rest) { u.rest.until += 15000; u.rest.total += 15000; saveUI(u); paintRest(); } });
    const skip = btn('g13-link', 'Skip', () => { const u = uiFor(key); u.rest = null; saveUI(u); paintRest(); });
    rest.append(el('small', '', 'Rest'), t, el('span', 'g13-rest__bar'), more, skip);
    sec.append(rest);
    const next = s.ex.slice(i + 1).find(lift => T().setsFor(w, lift.name).length < lift.sets);
    sec.append(el('p', 'g13-up-next', next ? 'Up next · ' + next.name : 'Last lift'));

    box.prepend(sec);
    document.documentElement.classList.add('g13-on');
    paintRest();
  }

  document.addEventListener('chad:render', ev => render(ev.detail?.state, ev.detail?.key));
  document.addEventListener('chad:view', ev => { if (ev.detail?.id === 'training' && A()) setTimeout(() => render(A().state(), A().selectedKey()), 0); });
  // Coming back from the background (or the back-forward cache): the rest shows true time again.
  const back = () => { if (!document.hidden) paintRest(); };
  document.addEventListener('visibilitychange', back);
  addEventListener('pageshow', back);
  addEventListener('focus', back);

  window.CHADGym13 = { render: () => A() && render(A().state(), A().selectedKey()), currentIndex };
})();
