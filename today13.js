'use strict';
// CHAD v13: Today. "What do I eat next?" One focal card first: protein left (big), kcal left, one suggested meal and a
// one-tap Log meal. Late in the day it offers a protein top-up combo instead. Below: morning weight, a compact 7-day
// block and a quiet progress-photo line every second Sunday. Everything stays on this device.
(function (root) {
  const TOPUP_RE = /shake|pudding|egg|steak|yopro|protein milk|protein pot/i;
  // Top-ups are simple add-ons (shake, pudding, eggs, a plain steak), never a mixed ready meal.
  const MEAL_RE = /mash|meal|rice|noodle|chips|pita|wrap|bowl/i;
  const isTopUp = name => TOPUP_RE.test(name) && !MEAL_RE.test(name);

  // Pure optimiser. foods: [{name,kcal,p,c?,f?}]. Each food 0..3 servings, at most 4 servings in all.
  // Fits = closes the protein gap and stays within kcal left. Best fit: fewest servings, then lowest kcal.
  // No fit: the closest useful option with a one-line trade-off.
  function topUp(foods, gapP, kcalLeft) {
    const list = [], seen = new Set();
    for (const f of foods || []) {
      const key = String(f.name || '').trim().toLowerCase();
      if (!key || seen.has(key) || !(f.kcal > 0) || !(f.p > 0)) continue;
      seen.add(key); list.push(f);
    }
    if (!(gapP > 0) || !list.length) return null;
    let fit = null, over = null, under = null;
    const counts = new Array(list.length).fill(0);
    const visit = (i, servings, kcal, p) => {
      if (i === list.length) {
        if (!servings) return;
        const closes = p >= gapP - 0.5, inside = kcal <= kcalLeft + 0.5;
        const pick = () => ({ items: counts.map((n, j) => ({ food: list[j], n })).filter(x => x.n), servings, kcal, p });
        if (closes && inside) { if (!fit || servings < fit.servings || (servings === fit.servings && kcal < fit.kcal)) fit = pick(); }
        else if (closes) { if (!over || kcal < over.kcal || (kcal === over.kcal && servings < over.servings)) over = pick(); }
        else if (inside) { if (!under || p > under.p || (p === under.p && kcal < under.kcal)) under = pick(); }
        return;
      }
      for (let n = 0; n <= 3 && servings + n <= 4; n++) {
        counts[i] = n;
        visit(i + 1, servings + n, kcal + n * list[i].kcal, p + n * list[i].p);
      }
      counts[i] = 0;
    };
    visit(0, 0, 0, 0);
    if (fit) return { ...fit, fits: true, note: '' };
    const overBy = over ? Math.round(over.kcal - Math.max(0, kcalLeft)) : Infinity;
    const shortBy = under ? Math.round(gapP - under.p) : Infinity;
    // Prefer closing protein when the overshoot is small; otherwise stay under.
    if (over && (overBy <= 200 || !under || under.p <= 0)) return { ...over, fits: false, note: 'Closes protein · ' + overBy + ' kcal over' };
    if (under && under.p > 0) return { ...under, fits: false, note: 'Stays under · ' + shortBy + ' g short' };
    return over ? { ...over, fits: false, note: 'Closes protein · ' + overBy + ' kcal over' } : null;
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { topUp }; return; }
  if (!root.document) { root.CHADToday13 = { topUp }; return; }

  const A = () => root.CHADApp;
  const Q = () => root.CHADQuest;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fmt = n => (A()?.whole ? A().whole(n) : String(Math.round(n)));
  const g = n => Math.round(n) + ' g';

  // Darwin minutes since midnight.
  const nowMin = () => { const p = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Darwin', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()); const h = +p.find(x => x.type === 'hour').value, m = +p.find(x => x.type === 'minute').value; return (h % 24) * 60 + m; };
  // "Lunch · 12–1 pm" -> end 13:00; "Pre-gym · 2:30 pm" -> 14:30; "Bed" -> 22:00. Unknown -> null (always fits).
  function endOf(when) {
    const w = String(when || '').toLowerCase();
    if (/\bbed\b/.test(w)) return 22 * 60;
    const times = [...w.matchAll(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/g)];
    if (!times.length) return null;
    const ampm = (w.match(/(am|pm)/) || [])[1];
    const last = times[times.length - 1];
    let h = +last[1] % 12; const m = +(last[2] || 0), mer = last[3] || ampm;
    if (mer === 'pm') h += 12;
    return h * 60 + m;
  }
  const doneToday = (s, key, items, item) => {
    const logged = id => s.entries.some(e => e.day === key && e.goto === id);
    if (logged(item.id)) return true;
    return !!item.group && items.some(o => o.group === item.group && logged(o.id));
  };
  function nextGoto(s, key, isToday) {
    const items = A().gotoItems(), open = items.filter(i => !doneToday(s, key, items, i));
    if (!open.length) return null;
    if (!isToday) return open[0];
    const now = nowMin();
    return open.find(i => { const end = endOf(i.when); return end == null || end + 60 >= now; }) || null;
  }

  function topUpFoods(s) {
    const out = [];
    for (const i of A().gotoItems()) if (isTopUp(i.name)) out.push({ name: i.name, kcal: i.kcal, p: i.p, c: i.c || 0, f: i.f || 0, meal: i.meal });
    for (const f of s.savedFoods12 || []) if (f && A().personalFood(f) && isTopUp(f.name || '')) { const p = f.protein ?? f.p; if (Number.isFinite(f.kcal) && Number.isFinite(p)) out.push({ name: f.name, kcal: f.kcal, p, c: f.carbs ?? f.c ?? 0, f: f.fat ?? f.f ?? 0 }); }
    return out;
  }

  function logGoto(item, key) {
    const app = A(), s = app.state();
    if (doneToday(s, key, app.gotoItems(), item)) return;
    const entry = { id: 'goto-' + app.newId(), day: key, name: item.name, kcal: item.kcal, protein: item.p, carbs: item.c ?? 0, fat: item.f ?? 0, at: new Date().toISOString(), meal: item.meal || app.defaultMeal(), source: 'goto', goto: item.id };
    app.change({ label: item.name + ' · ' + fmt(item.kcal) + ' kcal', day: key,
      forward: st => ({ ...st, entries: [...st.entries.filter(x => x.id !== entry.id), entry] }),
      backward: st => ({ ...st, entries: st.entries.filter(x => x.id !== entry.id) }) });
  }
  function logCombo(combo, key) {
    const app = A(), at = new Date().toISOString(), meal = app.defaultMeal();
    const list = combo.items.map(({ food, n }) => ({ id: 'top-' + app.newId(), day: key, name: (n > 1 ? n + ' × ' : '') + food.name, kcal: Math.round(food.kcal * n), protein: +(food.p * n).toFixed(1), carbs: +((food.c || 0) * n).toFixed(1), fat: +((food.f || 0) * n).toFixed(1), at, meal: food.meal || meal, source: 'topup' }));
    app.logEntries(list, 'Top-up · ' + fmt(combo.kcal) + ' kcal');
  }

  function saveWeight(key, raw) {
    const kg = Math.round(parseFloat(String(raw).replace(',', '.')) * 10) / 10;
    if (!Number.isFinite(kg) || kg < 20 || kg > 400) { A().message('Type your weight in kg, like 82.4.', true); return false; } // input bounds, not data (synthetic-safe)
    const prior = A().state().weights13?.[key];
    const put = (st, v) => { const w = { ...(st.weights13 || {}) }; if (v === undefined) delete w[key]; else w[key] = v; const next = { ...st, weights13: w }; if (!Object.keys(w).length) delete next.weights13; return next; };
    return A().change({ label: 'Weight ' + kg + ' kg', day: key, kind: 'save', forward: st => put(st, kg), backward: st => put(st, prior) });
  }

  // Every second Sunday from the first Sunday on/after the journey start.
  function photoDay(s, key) {
    const q = Q(); if (!q || q.weekday(key) !== 0) return false;
    let start = s.journeyStartDate || key;
    for (let i = 0; i < 7 && q.weekday(start) !== 0; i++) start = q.shift(start, 1);
    const days = Math.round((Date.parse(key + 'T12:00:00Z') - Date.parse(start + 'T12:00:00Z')) / 864e5);
    return days >= 0 && days % 14 === 0;
  }

  function stats(s, key) {
    const app = A(), q = Q(), days = [];
    for (let i = 6; i >= 0; i--) days.push(q.shift(key, -i));
    const dots = [], kcals = [], weights = [];
    for (const d of days) {
      const list = s.entries.filter(e => e.day === d), logged = list.length > 0, t = app.totals(list);
      const pg = app.goals(d).proteinGoal, hit = logged && pg > 0 && t.protein >= pg - 0.5;   // same rule as Crew (crewcore13 dayResult); 0 = no targets that day
      dots.push({ d, logged, hit });
      if (logged) kcals.push(t.kcal);
      const w = s.weights13?.[d]; if (Number.isFinite(w)) weights.push(w);
    }
    return { dots, avgKcal: kcals.length ? kcals.reduce((a, b) => a + b, 0) / kcals.length : null, avgWeight: weights.length ? weights.reduce((a, b) => a + b, 0) / weights.length : null, hits: dots.filter(x => x.hit).length };
  }

  function button(cls, label, fn) { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', fn); return b; }

  function renderFocus(s, key) {
    const app = A(), first = $('first'); if (!first) return;
    let card = $('today13');
    if (!card) { card = el('section', 't13'); card.id = 'today13'; card.setAttribute('aria-label', 'Next meal'); first.prepend(card); }
    const configured = app.targetsReady(s), dayReady = configured && app.targetsReady(s, key) !== false;
    $('first').classList.toggle('needs-targets', !dayReady);
    // A day from before this member set targets keeps no goal (so no Crew points): say so, never 'Protein hit'.
    if (configured && !dayReady) {
      const past = el('div', 't13__next');
      past.append(el('b', 't13__name', 'No targets that day'), el('span', 't13__meta', 'Your macros start from the day you set them.'));
      card.replaceChildren(past);
      return;
    }
    if (!configured) {
      const prompt = el('div', 't13__next');
      prompt.append(el('b', 't13__name', 'Set your macros'),
        el('span', 't13__meta', 'Enter your own targets or get a suggestion.'),
        button('t13__log', 'Set targets', () => window.CHADQuiz13.open('settings')));
      card.replaceChildren(prompt);
      return;
    }
    const isToday = key === app.dayKey();
    const t = app.totals(s.entries.filter(e => e.day === key)), goal = app.goals(key);
    const pLeft = Math.max(0, goal.proteinGoal - t.protein), kLeft = goal.target - t.kcal, hit = pLeft <= 0.5;
    const nodes = [];
    const focus = el('div', 't13__focus');
    if (hit) focus.append(el('span', 't13__eyebrow', 'Protein'), el('b', 't13__big t13__big--hit', 'Protein hit'));
    else { const big = el('b', 't13__big'); big.append(fmt(pLeft), el('small', '', 'g')); focus.append(el('span', 't13__eyebrow', 'Protein left'), big); }
    const kc = el('span', 't13__kcal'); kc.append(el('b', '', fmt(Math.abs(kLeft))), ' kcal ' + (kLeft >= 0 ? 'left' : 'over'));
    focus.append(kc);
    nodes.push(focus);

    const late = isToday && nowMin() >= 19 * 60 + 30;
    const next = late ? null : nextGoto(s, key, isToday);
    const box = el('div', 't13__next');
    if (next) {
      box.append(el('span', 't13__eyebrow', 'Eat next' + (next.when ? ' · ' + next.when : '')), el('b', 't13__name', next.name));
      const meta = el('span', 't13__meta'); meta.append(el('b', '', g(next.p)), ' protein · ', el('b', '', fmt(next.kcal)), ' kcal');
      box.append(meta, button('t13__log', 'Log meal', () => logGoto(next, key)));
      box.dataset.kind = 'goto'; box.dataset.goto = next.id;
    } else if (!hit) {
      const combo = topUp(topUpFoods(s), pLeft, Math.max(0, kLeft));
      if (combo) {
        box.append(el('span', 't13__eyebrow', 'Top-up'), el('b', 't13__name', combo.items.map(x => (x.n > 1 ? x.n + ' × ' : '') + x.food.name).join(' + ')));
        const meta = el('span', 't13__meta'); meta.append(el('b', '', g(combo.p)), ' protein · ', el('b', '', fmt(combo.kcal)), ' kcal');
        box.append(meta);
        if (combo.note) box.append(el('span', 't13__trade', combo.note));
        box.append(button('t13__log', 'Log top-up', () => logCombo(combo, key)));
        box.dataset.kind = 'topup';
      } else { box.append(el('span', 't13__eyebrow', 'Next'), el('b', 't13__name', 'Ready to log'), el('span', 't13__meta', 'Your food log starts with what you add.')); box.dataset.kind = 'none'; }
    } else { box.append(el('span', 't13__eyebrow', 'Next'), el('b', 't13__name', 'Protein goal reached')); box.dataset.kind = 'done'; }
    nodes.push(box);
    if (photoDay(s, key)) nodes.push(el('p', 't13__quiet', 'Progress photo day'));
    card.replaceChildren(...nodes);
  }

  function renderMore(s, key) {
    const first = $('first'); if (!first) return;
    let more = $('today13-more');
    if (!more) { more = el('section', 't13more'); more.id = 'today13-more'; more.setAttribute('aria-label', 'Weight and week'); ($('daily-more') || first).append(more); }
    const typing = document.activeElement && document.activeElement.id === 't13-weight';
    const st = stats(s, key), w = s.weights13?.[key];
    // Weight row. Never prefilled from another day.
    const form = el('form', 't13w');
    const lab = el('label', 't13w__label', 'Weight'); lab.htmlFor = 't13-weight';
    const input = el('input', 't13w__input'); input.id = 't13-weight'; input.inputMode = 'decimal'; input.autocomplete = 'off'; input.placeholder = 'kg'; input.setAttribute('aria-label', 'Weight today in kg');
    if (Number.isFinite(w)) input.value = String(w);
    const save = el('button', 't13w__save', Number.isFinite(w) ? 'Saved' : 'Save'); save.type = 'submit';
    form.append(lab, input, save);
    form.addEventListener('submit', ev => { ev.preventDefault(); if (saveWeight(key, input.value)) input.blur(); });
    input.addEventListener('input', () => { save.textContent = 'Save'; });
    // Stats: one block.
    const block = el('div', 't13s');
    const strip = el('div', 't13s__dots'); strip.setAttribute('role', 'img'); strip.setAttribute('aria-label', 'Protein hit on ' + st.hits + ' of the last 7 days');
    for (const d of st.dots) { const i = el('i', 't13s__dot' + (d.hit ? ' is-hit' : d.logged ? ' is-logged' : '')); i.title = d.d; strip.append(i); }
    const row = (label, value) => { const r = el('div', 't13s__row'); r.append(el('span', '', label), el('b', '', value)); return r; };
    block.append(row('Protein hit · 7 days', st.hits + '/7'), strip,
      row('Avg kcal · logged days', st.avgKcal == null ? '–' : fmt(st.avgKcal)),
      row('Avg weight · 7 days', st.avgWeight == null ? '–' : st.avgWeight.toFixed(1) + ' kg'));
    if (typing && more.querySelector('.t13s')) { more.querySelector('.t13s').replaceWith(block); return; }
    more.replaceChildren(form, block);
  }

  function render(detail) {
    const app = A(); if (!app?.state) return;
    const s = detail?.state || app.state(), key = detail?.key || app.selectedKey();
    try { renderFocus(s, key); renderMore(s, key); } catch (err) { console.error('today13', err); }
  }
  document.addEventListener('chad:render', e => render(e.detail));
  // Re-check the suggestion when the clock passes a meal time.
  setInterval(() => { if (!document.hidden && A()?.state) render(); }, 60000);
  root.CHADToday13 = { topUp, render, endOf, photoDay, stats, topUpFoods };
})(typeof window !== 'undefined' ? window : globalThis);
// Integration (v13): the flame pill repeats "Day N" when no day was missed; show it only when it says something new.
document.addEventListener('chad:render', () => {
  const pill = document.getElementById('home-streak'), day = document.getElementById('journey-day');
  if (!pill || !day) return;
  const n = s => (String(s || '').match(/\d+/) || [''])[0];
  pill.hidden = !!n(pill.textContent) && n(pill.textContent) === n(day.textContent);
});
