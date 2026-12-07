'use strict';
// CHAD v13 · plan13: a phase plan per person (Cut, Maintain or Bulk, with a start date, a review date and an
// optional next phase). Rule: new nutrition targets never apply without a one-tap confirmation. Saving a plan never
// changes targets; Apply / Start go through CHADApp.setGoals, from today on, so past days and past Crew points stand.
// Data: state.plan13 = { v:1, phases:[{ id, kind, name?, from, review, targets:[kcal,p,c,f], startedOn?, retarget? }],
// pinnedOn? }. `review` is the last planned day; the next phase starts the day after. `retarget` marks a running
// phase whose targets were edited and wait for Apply. Dates are Darwin day keys ('YYYY-MM-DD'); maths on keys is
// whole-day UTC arithmetic on the key itself, never device local time.
(function (root) {
  const KINDS = [['cut', 'Cut'], ['maintain', 'Maintain'], ['bulk', 'Bulk']];
  const KIND_LABEL = Object.fromEntries(KINDS);
  const LEGACY = [['cut', '2026-12-06', [1900, 220, 150, 45]], ['reset', '2026-12-13', [2700, 200, 320, 70]], ['bulk', '2027-05-02', [3000, 200, 370, 80]]];
  const GOAL_KEYS = ['phaseMode', 'target', 'proteinGoal', 'carbsGoal', 'fatGoal', 'customGoals', 'phaseMacros', 'phaseEnds'];
  const SNOOZE = 'chad.plan13.notNow';
  const isKey = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && !Number.isNaN(Date.parse(k + 'T12:00:00Z'));
  const shift = (key, n) => { const d = new Date(key + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const diff = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
  const weekday = key => new Date(key + 'T12:00:00Z').getUTCDay();
  const nextMonday = key => shift(key, ((8 - weekday(key)) % 7) || 7);
  const validTargets = v => Array.isArray(v) && v.length === 4 && v.every(Number.isFinite) && v[0] >= 1 && v[0] <= 50000 && v.slice(1).every(n => n >= 1 && n <= 5000);
  const label = p => (p && (p.name || KIND_LABEL[p.kind])) || 'Phase';
  const goalsArr = g => [g.target, g.proteinGoal, g.carbsGoal, g.fatGoal].map(Number);
  const same = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === 4 && a.every((n, i) => Math.abs(Number(n) - Number(b[i])) < 0.05);
  const newId = () => 'ph' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const byFrom = (a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0);

  function phasesOf(state) {
    const list = state?.plan13?.phases;
    if (!Array.isArray(list)) return [];
    return list.filter(p => p && isKey(p.from) && isKey(p.review) && p.review > p.from && KIND_LABEL[p.kind] && validTargets(p.targets)).slice().sort(byFrom);
  }
  const goalsFor = (state, key) => { const Q = root.CHADQuest; return Q?.goals ? goalsArr(Q.goals(state, key)) : null; };

  // Which phase is in force (targets confirmed, or already the same), which one the calendar says, and what is due.
  // status: none | before (plan starts later) | on | pending (calendar phase, targets not confirmed) | due (review
  // date reached or passed; targets stay until a tap) | ended (every phase is in the past and none was started).
  function current(state, key) {
    const ph = phasesOf(state);
    if (!ph.length) return { status: 'none', phases: ph };
    const goals = goalsFor(state, key);
    let fi = -1;
    for (let i = 0; i < ph.length; i++) if (ph[i].from <= key) fi = i;
    let inForce = null, ii = -1;
    // A started phase stays in force only while its targets are the day's goals (or a confirmed edit of them waits):
    // targets changed outside the plan (Settings, a quiz rerun) mean no phase is in force, so no phase is named.
    const holds = p => !goals || same(p.targets, goals) || (!!p.startedOn && !!p.retarget);
    if (fi >= 0 && (ph[fi].startedOn || (goals && same(ph[fi].targets, goals))) && holds(ph[fi])) { inForce = ph[fi]; ii = fi; }
    else for (let i = fi - 1; i >= 0; i--) if (ph[i].startedOn) { if (holds(ph[i])) { inForce = ph[i]; ii = i; } break; }
    const base = { phases: ph, inForce, goals };
    if (inForce && key >= inForce.review) return { ...base, status: 'due', phase: inForce, index: ii, next: ph[ii + 1] || null, since: inForce.review };
    const si = ph.findIndex(p => p.from <= key && key <= p.review);
    if (si >= 0) {
      const p = ph[si], on = p === inForce;
      const confirm = !!goals && !same(p.targets, goals) && (!on || !!p.retarget);
      return { ...base, status: on ? 'on' : 'pending', phase: p, index: si, next: ph[si + 1] || null, confirm };
    }
    const ui = ph.findIndex(p => p.from > key);
    if (ui >= 0) return { ...base, status: 'before', phase: ph[ui], index: ui, next: ph[ui + 1] || null };
    return { ...base, status: 'ended', phase: ph[ph.length - 1], index: ph.length - 1, next: null };
  }
  const upcoming = (state, key) => phasesOf(state).filter(p => p.from > key);
  // The phase whose targets are in force on `key` (or null), for the hero's phase line and the Quick log add-ons.
  const inForceAt = (state, key) => (state?.plan13 ? current(state, key).inForce || null : null);
  function hint(state, key) {
    const p = inForceAt(state, key); if (!p) return null;
    const left = diff(key, p.review);
    return label(p) + ' · ' + (left > 0 ? left + 'd left' : left === 0 ? 'last day' : 'review due');
  }

  // Legacy pin (pure): 'auto' goals used to switch by date with no confirmation. From today the goals in force are
  // kept as Custom goals with a dated goalLog13 snapshot (past days keep their auto goals), and an existing journal gets
  // the old schedule as a plan whose current phase counts as started today. Returns the next state, or null.
  function pin(state, today, opts = {}) {
    if (!state || state.plan13 || !(state.phaseMode === undefined || state.phaseMode === 'auto') || !isKey(today)) return null;
    const g = goalsFor(state, today); if (!g || !validTargets(g)) return null;
    // Every snapshot carries its resolved phase ends, so an 'auto' past day never reads the live phaseEnds.
    const snap = src => ({ ...Object.fromEntries(GOAL_KEYS.filter(k => src[k] !== undefined).map(k => [k, src[k]])), phaseEnds: src.phaseEnds || LEGACY.map(x => x[1]) });
    // v13 only adds to an existing journal: target..fatGoal stay as they were (custom goals read customGoals, and the
    // dated snapshot carries all four), so nothing already saved is altered.
    const fields = { phaseMode: 'custom', customGoals: g };
    const log = Array.isArray(state.goalLog13) && state.goalLog13.length ? state.goalLog13.slice() : [{ from: '2000-01-01', settings: snap(state) }];
    const goalLog13 = [...log.filter(x => x && x.from !== today), { from: today, settings: snap({ ...state, ...fields, target: g[0], proteinGoal: g[1], carbsGoal: g[2], fatGoal: g[3] }) }];
    const plan = { v: 1, phases: [], pinnedOn: today };
    // An existing journal on the old automatic dates (entries or not) gets that schedule as its plan; a new phone none.
    if (opts.existing ?? (Array.isArray(state.entries) && state.entries.length > 0)) {
      let ends = Array.isArray(state.phaseEnds) && state.phaseEnds.length === 3 && state.phaseEnds.every(isKey) ? state.phaseEnds.slice() : LEGACY.map(x => x[1]);
      if (!(ends[0] < ends[1] && ends[1] < ends[2])) ends = LEGACY.map(x => x[1]);
      const start = isKey(state.journeyStartDate) && state.journeyStartDate < ends[0] ? state.journeyStartDate : shift(ends[0], -27);
      const froms = [start, shift(ends[0], 1), shift(ends[1], 1)];
      const phases = LEGACY.map(([name, , def], i) => {
        const t = state.phaseMacros?.[name], targets = validTargets(Array.isArray(t) ? t.map(Number) : null) ? t.map(Number) : def.slice();
        return { id: 'legacy-' + name, kind: name === 'reset' ? 'maintain' : name, ...(name === 'reset' ? { name: 'Reset' } : {}), from: froms[i], review: ends[i], targets };
      });
      let cur = -1; phases.forEach((p, i) => { if (p.from <= today) cur = i; });
      phases.forEach((p, i) => { if (i < cur) p.startedOn = p.from; else if (i === cur) p.startedOn = today; });
      plan.phases = phases;
    }
    return { ...state, ...fields, goalLog13, plan13: plan };
  }

  // Phases may not overlap: earlier ones end the day before the anchor starts; later ones move along, keeping their
  // length.
  function tidy(phases, anchorId) {
    const list = phases.slice().sort(byFrom), anchor = list.find(p => p.id === anchorId), out = [];
    for (let p of list) {
      p = { ...p };
      // The anchor also wins a tie: a phase starting the same day is replaced, never used to push the anchor along.
      if (anchor && p.id !== anchorId && p.from <= anchor.from && p.review >= anchor.from) { p.review = shift(anchor.from, -1); if (p.review <= p.from) continue; }
      const prev = out[out.length - 1];
      if (prev && p.from <= prev.review) { const d = diff(p.from, shift(prev.review, 1)); p.from = shift(p.from, d); p.review = shift(p.review, d); }
      out.push(p);
    }
    return out;
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { current, upcoming, inForceAt, hint, pin, tidy, phasesOf, shift, diff, nextMonday }; return; }
  if (!root.document) return;

  /* ---------------------------------------------------------------- browser ---------------------------------------- */
  const A = () => root.CHADApp;
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; };
  const parts = (key, o) => Object.fromEntries(new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', ...o }).formatToParts(new Date(key + 'T12:00:00Z')).map(x => [x.type, x.value]));
  const dm = key => { const p = parts(key, { day: 'numeric', month: 'short' }); return p.day + ' ' + p.month; };
  const wdm = key => { const p = parts(key, { weekday: 'short', day: 'numeric', month: 'short' }); return p.weekday + ' ' + p.day + ' ' + p.month; };
  const num = n => new Intl.NumberFormat('en-AU', { maximumFractionDigits: 1 }).format(n);
  const targetsText = t => num(t[0]) + ' kcal · P ' + num(t[1]) + ' · C ' + num(t[2]) + ' · F ' + num(t[3]);
  const today = () => A()?.dayKey?.() || root.CHADQuest?.dayKey?.();
  const days = n => n + (n === 1 ? ' day' : ' days');
  const weeksText = (from, review) => { const n = diff(from, review) + 1; return n % 7 === 0 ? (n / 7) + (n === 7 ? ' week' : ' weeks') : days(n); };
  const snoozed = (key, id) => { try { return localStorage.getItem(SNOOZE) === key + ':' + id; } catch { return false; } };
  const planOf = s => ({ v: 1, ...(s.plan13 || {}), phases: phasesOf(s).map(p => ({ ...p, targets: p.targets.slice() })) });

  /* ---- Today: one slim line under the week strip, and a quiet card when something needs a tap ---- */
  // WD marks a weekday that narrow screens drop ("Tue 30 Dec" -> "30 Dec") so the line stays one row.
  const WD = '\u0001';
  const withWd = text => { const span = el('span', 'p13-line__top'); text.split(/\u0001(\w+ )/).forEach((part, i) => span.append(i % 2 ? el('span', 'p13-wd', part) : part)); return span; };
  function lineText(c, key) {
    if (c.status === 'none' || c.status === 'ended') return null;
    const p = c.phase, L = label(p).toUpperCase();
    let top;
    if (c.status === 'before') top = L + ' from ' + WD + wdm(p.from) + ' · ' + weeksText(p.from, p.review);
    else if (c.status === 'due' && key > p.review) top = L + ' · review due since ' + WD + wdm(p.review);
    else if (c.status === 'pending') top = L + ' · targets not applied · review ' + WD + wdm(p.review);
    else {
      const n = diff(p.from, p.review) + 1, d = diff(p.from, key) + 1, left = diff(key, p.review);
      top = L + ' · day ' + d + ' of ' + n + ' · ' + (left ? days(left) + ' left · review ' + WD + wdm(p.review) : 'last day · review today');
    }
    let sub = '';
    const nx = c.next, later = c.phases.slice(nx ? c.phases.indexOf(nx) + 1 : c.index + 1), cut = later.find(x => x.kind === 'cut' && x.from > key);
    if (nx) { sub = 'Next: ' + label(nx) + (nx.from > key ? ' from ' + dm(nx.from) : ' · waits for your tap'); if (nx.kind !== 'cut' && cut) sub += ' · next cut ' + dm(cut.from); }
    else if (cut) sub = 'Next cut ' + dm(cut.from);
    return { top, sub };
  }

  function renderToday(s, key) {
    const week = $('week'), first = $('first'); if (!week || !first) return;
    const t = today(), show = key === t;
    let line = $('plan13-line');
    if (!line) { line = btn('p13-line'); line.id = 'plan13-line'; line.addEventListener('click', openFromLine); }
    // The phase line and its review card stay on Today's first screen, never inside the closed "More" disclosure, so the
    // boundary review is one tap (the brief). Without that disclosure they follow the week strip as before.
    const more = $('daily-more');
    if (more && more.parentNode === first && more.contains(week)) { if (first.firstElementChild !== line) first.prepend(line); }
    else if (line.previousElementSibling !== week) week.after(line);
    let card = $('plan13-review');
    if (!card) { card = el('section', 'p13-review'); card.id = 'plan13-review'; card.setAttribute('aria-label', 'Phase plan'); }
    if (card.previousElementSibling !== line) line.after(card);
    line.hidden = !show;
    if (!show) { card.hidden = true; return; }
    const c = current(s, t), text = lineText(c, t);
    line.dataset.status = c.status;
    if (!text) {
      const ended = c.status === 'ended', top = el('span', 'p13-line__top');
      top.append(ended ? 'Plan ended · ' : 'No phase plan · ', el('span', 'p13-line__link', ended ? 'Plan next phase' : 'Set one up'));
      line.replaceChildren(top);
    } else {
      const nodes = [withWd(text.top)];
      if (text.sub) nodes.push(el('span', 'p13-line__sub', text.sub));
      line.replaceChildren(...nodes);
    }
    line.setAttribute('aria-label', line.textContent + '. Edit phase plan');
    renderCard(card, s, c, t);
  }
  function openFromLine() {
    const s = A().state(), c = current(s, today());
    if (c.status === 'none') return open();
    if (c.status === 'ended') return open({ startAfter: c.phase.id, start: 'today' });
    open({ phaseId: (c.inForce && c.status !== 'pending' ? c.inForce : c.phase).id });
  }

  function renderCard(card, s, c, t) {
    const nodes = [];
    if (c.status === 'due') {
      const p = c.phase, nx = c.next, late = t > p.review;
      const head = el('div', 'p13-review__head');
      head.append(el('span', 'p13-review__eyebrow', '👀 ' + label(p) + (late ? ' · review overdue' : ' · last day')));
      if (nx) head.append(btn('p13-link p13-link--head', 'Edit plan', () => open({ phaseId: p.id })));
      nodes.push(head, el('b', 'p13-review__title', late ? 'Review due since ' + wdm(p.review) : 'Review today'));
      const row = el('div', 'p13-review__row');
      if (nx) {
        nodes.push(el('span', 'p13-review__meta', 'Next: ' + label(nx) + ' · ' + targetsText(nx.targets)));
        row.append(btn('p13-btn p13-btn--fill', 'Start ' + label(nx), startNext), btn('p13-btn', 'Extend 2 weeks', () => extend(14)));
      } else {
        nodes.push(el('span', 'p13-review__meta', 'Targets stay ' + targetsText(p.targets)));
        row.append(btn('p13-btn p13-btn--fill', 'Keep going 4 weeks', () => extend(28)), btn('p13-btn', 'Plan next phase', () => open({ startAfter: p.id, start: 'today' })));
      }
      nodes.push(row); card.dataset.kind = 'review';
    } else if ((c.status === 'pending' || c.status === 'on') && c.confirm && !snoozed(t, c.phase.id)) {
      const p = c.phase;
      nodes.push(el('span', 'p13-review__eyebrow', '🙋 ' + label(p) + ' · ' + wdm(p.from) + ' to ' + wdm(p.review)),
        el('b', 'p13-review__title', 'Start ' + label(p) + ' targets?'), el('span', 'p13-review__meta', targetsText(p.targets) + ' · from today'));
      const row = el('div', 'p13-review__row');
      row.append(btn('p13-btn p13-btn--fill', 'Apply targets', () => apply(p.id)), btn('p13-btn', 'Not now', () => {
        try { localStorage.setItem(SNOOZE, t + ':' + p.id); } catch { /* no storage: the card stays */ }
        renderToday(A().state(), t);
      }));
      nodes.push(row); card.dataset.kind = 'confirm';
    } else delete card.dataset.kind;
    card.hidden = !nodes.length;
    card.replaceChildren(...nodes);
  }

  // Actions: each is one step with Undo. Targets change only here (Apply / Start), from today on.
  function apply(id) {
    const app = A(), s = app.state(), t = today(), plan = planOf(s), p = plan.phases.find(x => x.id === id); if (!p) return;
    p.startedOn = t; delete p.retarget;
    app.setGoals(p.targets, { label: label(p) + ' targets from today', extra: { plan13: plan } });
  }
  function startNext() {
    const app = A(), s = app.state(), t = today(), c = current(s, t); if (c.status !== 'due' || !c.next) return;
    const plan = planOf(s), cur = plan.phases.find(x => x.id === c.phase.id), nx = plan.phases.find(x => x.id === c.next.id);
    const len = diff(nx.from, nx.review);
    if (shift(t, -1) > cur.from) cur.review = shift(t, -1);          // it ran until yesterday
    nx.from = t; const keepLen = shift(t, Math.max(1, len)); if (nx.review < keepLen) nx.review = keepLen;   // never shorter than planned
    nx.startedOn = t; delete nx.retarget;
    plan.phases = tidy(plan.phases, nx.id);
    app.setGoals(nx.targets, { label: label(nx) + ' started · new targets from today', extra: { plan13: plan } });
  }
  function extend(n) {
    const app = A(), s = app.state(), t = today(), c = current(s, t); if (!c.phase) return;
    const plan = planOf(s), p = plan.phases.find(x => x.id === c.phase.id);
    p.review = shift(p.review < t ? t : p.review, n);
    plan.phases = tidy(plan.phases, p.id);
    app.setFields({ plan13: plan }, { label: 'Review moved to ' + wdm(p.review), kind: 'save' });
  }

  /* ---- the editor sheet ---- */
  let sheet = null, ed = null;
  function estimate(kind, s) {
    const Qz = root.CHADQuiz13, answers = s.quiz13?.answers;
    if (!answers || typeof Qz?.estimate !== 'function') return null;
    try {
      const r = Qz.estimate({ ...answers, goal: kind === 'cut' ? 'lose' : kind === 'bulk' ? 'gain' : 'maintain' });
      const v = Array.isArray(r) ? r : r && typeof r === 'object' ? [r.kcal ?? r.target ?? r.calories, r.protein ?? r.proteinGoal, r.carbs ?? r.carbsGoal, r.fat ?? r.fatGoal] : null;
      const nums = v && v.map(Number);
      return nums && validTargets(nums) ? nums.map(n => Math.round(n)) : null;
    } catch (err) { console.error('plan13 estimate', err); return null; }
  }
  function defaults(kind, s, t) {
    const o = ed?.opts?.targets;
    if (Array.isArray(o) && validTargets(o.map(Number)) && (!ed.opts.kind || ed.opts.kind === kind)) return o.map(Number);
    return estimate(kind, s) || goalsFor(s, t) || [2000, 150, 200, 60];
  }
  const lenFor = (from, review) => { const n = diff(from, review) + 1; return [28, 56, 84].includes(n) ? n / 7 : 'pick'; };

  // open(opts): opts.phaseId edits that phase (and the one after it); opts.startAfter adds a phase after that one
  // (opts.start 'today' starts it today); otherwise a new plan from today. opts.kind / opts.targets preset the first
  // phase; opts.confirmed marks it started today (its targets were already applied, e.g. by the quiz).
  function open(opts = {}) {
    const app = A(); if (!app?.state) return;
    const s = app.state(), t = today(), ph = phasesOf(s);
    const idx = opts.phaseId ? ph.findIndex(p => p.id === opts.phaseId) : -1;
    ed = { opts, t, editId: idx >= 0 ? ph[idx].id : null, oldNextId: null };
    if (idx >= 0) {
      const p = ph[idx], nx = ph[idx + 1];
      ed.a = { kind: p.kind, startMode: p.from === t ? 'today' : 'pick', from: p.from, len: lenFor(p.from, p.review), review: p.review, targets: p.targets.slice(), touched: true, orig: p };
      ed.b = nx ? { kind: nx.kind, len: lenFor(nx.from, nx.review), review: nx.review, targets: nx.targets.slice(), touched: true, orig: nx } : { kind: null, len: 4, touched: false };
      if (nx) ed.oldNextId = nx.id;
    } else {
      const after = opts.startAfter ? ph.find(p => p.id === opts.startAfter) : null;
      let from = t, startMode = 'today';
      if (after && opts.start !== 'today' && shift(after.review, 1) > t) { from = shift(after.review, 1); startMode = from === nextMonday(t) ? 'monday' : 'pick'; }
      const kind = KIND_LABEL[opts.kind] ? opts.kind : after ? (after.kind === 'cut' ? 'maintain' : after.kind === 'bulk' ? 'cut' : 'bulk') : 'cut';
      ed.a = { kind, startMode, from, len: 8, touched: false };
      ed.a.targets = defaults(kind, s, t);
      ed.b = { kind: null, len: 4, touched: false };
    }
    build();
    $('p13-title').textContent = idx >= 0 ? 'Edit ' + label(ph[idx]) : 'Phase plan';
    paint();
    root.CHADUX?.wireSheet?.(sheet, { drag: false });
    if (root.CHADUX?.showSheet) root.CHADUX.showSheet(sheet); else if (!sheet.open) sheet.showModal();
    setTimeout(() => $('p13-title')?.focus({ preventScroll: true }), 30);
  }
  function close() { if (!sheet?.open) return; if (root.CHADUX?.closeSheet) root.CHADUX.closeSheet(sheet); else sheet.close(); }

  function build() {
    if (sheet) return;
    sheet = el('dialog', 'ch-sheet p13-sheet'); sheet.id = 'plan13-sheet';
    sheet.setAttribute('aria-labelledby', 'p13-title'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('role', 'dialog');
    const head = el('div', 'ch-sheet__head p13-head'), title = el('h2', 'ch-sheet__title p13-title', 'Phase plan'); title.id = 'p13-title'; title.tabIndex = -1;
    const x = btn('ch-sheet__close', '', close); x.setAttribute('aria-label', 'Close');
    x.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" style="position:relative"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';
    head.append(title, x);
    const body = el('div', 'ch-sheet__body p13-body'); body.id = 'p13-body';
    const foot = el('div', 'p13-foot'), saveB = btn('p13-save', 'Save plan', save); saveB.id = 'p13-save';
    foot.append(btn('p13-btn p13-btn--quiet', 'Cancel', close), saveB);
    sheet.append(head, body, foot);
    // Tab stays inside the sheet (showModal already makes the page inert; this covers older WebKit).
    sheet.addEventListener('keydown', e => {
      if (e.key !== 'Tab') return;
      const f = [...sheet.querySelectorAll('button,input')].filter(n => !n.disabled && n.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === title)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
    document.body.append(sheet);
  }

  function chips(name, options, value, onPick) {
    const g = el('div', 'p13-chips'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', name);
    for (const [v, text] of options) { const b = btn('p13-chip', text, () => onPick(v)); b.dataset.value = String(v); b.setAttribute('aria-pressed', String(String(v) === String(value))); g.append(b); }
    return g;
  }
  function dateInput(id, labelText, value, min, onSet) {
    const wrap = el('label', 'p13-date'); wrap.htmlFor = id;
    const i = el('input', 'p13-input'); i.type = 'date'; i.id = id; i.value = value || ''; if (min) i.min = min;
    i.addEventListener('change', () => { if (isKey(i.value)) onSet(i.value); });
    wrap.append(el('span', 'p13-date__label', labelText), i); return wrap;
  }
  function targetInputs(prefix, part) {
    const g = el('div', 'p13-targets');
    [['kcal', 'Calories', 'kcal'], ['p', 'Protein', 'g'], ['c', 'Carbs', 'g'], ['f', 'Fat', 'g']].forEach(([k, name, unit], i) => {
      const lab = el('label', 'p13-target'), input = el('input', 'p13-input p13-input--num'); input.id = prefix + '-' + k;
      input.type = 'text'; input.inputMode = 'numeric'; input.autocomplete = 'off'; input.value = String(part.targets[i]);
      input.addEventListener('input', () => { part.targets[i] = input.value.trim() === '' ? NaN : Number(input.value.replace(/,/g, '')); part.touched = true; });
      lab.htmlFor = input.id; lab.append(el('span', 'p13-target__name', name + ' (' + unit + ')'), input); g.append(lab);
    });
    return g;
  }
  const field = (title, ...kids) => { const f = el('section', 'p13-field'); f.append(el('h3', 'p13-field__h', title), ...kids); return f; };

  function resolveA() {
    const a = ed.a, t = ed.t;
    if (a.startMode === 'today') a.from = t; else if (a.startMode === 'monday') a.from = nextMonday(t);
    if (a.len !== 'pick') a.review = shift(a.from, a.len * 7 - 1);
    else if (!isKey(a.review)) a.review = shift(a.from, 55);
    return a;
  }
  function resolveB() {
    const b = ed.b; if (!b.kind) return null;
    b.from = shift(ed.a.review, 1);
    if (b.len !== 'pick') b.review = shift(b.from, b.len * 7 - 1);
    else if (!isKey(b.review)) b.review = shift(b.from, 27);
    return b;
  }

  function paint() {
    const body = $('p13-body'), s = A().state(), t = ed.t; if (!body) return;
    const a = resolveA(), b = resolveB(), nodes = [];
    nodes.push(el('p', 'p13-lead', 'Saving keeps today’s targets. You confirm new targets on Today.'));
    const kinds = el('div', 'p13-kinds'); kinds.setAttribute('role', 'group'); kinds.setAttribute('aria-label', 'Phase');
    for (const [k, text] of KINDS) {
      const kb = btn('p13-kind', text, () => { if (a.kind === k) return; a.kind = k; if (!a.touched) a.targets = defaults(k, s, t); paint(); });
      kb.dataset.kind = k; kb.setAttribute('aria-pressed', String(a.kind === k)); kinds.append(kb);
    }
    nodes.push(field('Phase', kinds));
    const start = [chips('Start', [['today', 'Today'], ['monday', 'Next Monday'], ['pick', 'Pick a date']], a.startMode, v => { a.startMode = v; paint(); })];
    if (a.startMode === 'pick') start.push(dateInput('p13-from', 'Start date', a.from, null, v => { a.from = v; paint(); }));
    start.push(el('p', 'p13-hint', 'Starts ' + wdm(a.from)));
    nodes.push(field('Start', ...start));
    const len = [chips('Length', [[4, '4 weeks'], [8, '8 weeks'], [12, '12 weeks'], ['pick', 'Pick a date']], a.len, v => { a.len = v; paint(); })];
    if (a.len === 'pick') len.push(dateInput('p13-review', 'Review date', a.review, shift(a.from, 1), v => { a.review = v; paint(); }));
    len.push(el('p', 'p13-hint', a.review > a.from ? 'Review ' + wdm(a.review) + ' · ' + weeksText(a.from, a.review) : '⚠️ Pick a review date after ' + wdm(a.from) + '.'));
    nodes.push(field('Length', ...len));
    nodes.push(field('Daily targets', targetInputs('p13-a', a)));
    const then = [chips('Next phase', [['', 'None'], ['cut', 'Cut'], ['maintain', 'Maintain'], ['bulk', 'Bulk']], ed.b.kind || '', v => {
      const was = ed.b.kind; ed.b.kind = v || null;
      if (v && v !== was) { delete ed.b.orig; if (!ed.b.touched || !ed.b.targets) ed.b.targets = defaults(v, s, t); }
      paint();
    })];
    if (b) {
      then.push(chips('Next phase length', [[4, '4 weeks'], [8, '8 weeks'], [12, '12 weeks'], ['pick', 'Pick a date']], b.len, v => { b.len = v; paint(); }));
      if (b.len === 'pick') then.push(dateInput('p13-b-review', 'Next review date', b.review, shift(b.from, 1), v => { b.review = v; paint(); }));
      then.push(el('p', 'p13-hint', b.review > b.from ? label(b) + ' from ' + wdm(b.from) + ' · review ' + wdm(b.review) : '⚠️ Pick a next review date after ' + wdm(b.from) + '.'), targetInputs('p13-b', b));
    }
    nodes.push(field('Then', ...then));
    const err = el('p', 'p13-error'); err.id = 'p13-error'; err.setAttribute('role', 'alert'); nodes.push(err);
    if (ed.editId) nodes.push(btn('p13-link', 'Remove this phase', () => remove(ed.editId)));
    // Keep the place and the focus across a repaint.
    const f = document.activeElement, inside = f && sheet.contains(f);
    const fid = inside ? f.id : '', fval = inside ? f.dataset.value : undefined, fgroup = inside ? f.parentElement?.getAttribute('aria-label') : '', fkind = inside ? f.dataset.kind : '';
    const keep = body.scrollTop;
    body.replaceChildren(...nodes); body.scrollTop = keep;
    let back = fid && $(fid);
    if (!back && fgroup && fval != null) back = body.querySelector(`[aria-label="${fgroup}"] [data-value="${fval}"]`);
    if (!back && fkind) back = body.querySelector(`.p13-kind[data-kind="${fkind}"]`);
    if (back && back !== document.activeElement) back.focus({ preventScroll: true });
  }

  function save() {
    const app = A(), s = app.state(), t = ed.t, err = $('p13-error');
    const a = resolveA(), b = resolveB();
    const fail = m => { err.textContent = m; err.scrollIntoView?.({ block: 'nearest' }); return false; };
    if (!isKey(a.from)) return fail('Pick a start date.');
    if (!isKey(a.review) || a.review <= a.from) return fail('The review date must be after the start date.');
    if (!validTargets(a.targets)) return fail('Check the daily targets: calories 1 to 50,000, grams 1 to 5,000.');
    if (b && !validTargets(b.targets)) return fail('Check the next phase targets.');
    if (b && (!isKey(b.review) || b.review <= b.from)) return fail('The next review date must be after its start.');
    const plan = planOf(s), goals = goalsFor(s, t), orig = a.orig;
    const pa = { id: orig?.id || newId(), kind: a.kind, ...(orig?.name && orig.kind === a.kind ? { name: orig.name } : {}), from: a.from, review: a.review, targets: a.targets.map(Number) };
    // Quiz hand-off: its targets are already applied. The phase counts as started only if it still has those targets;
    // a changed kind or number falls through to 'pending', so Today asks before the new targets apply.
    if (ed.opts.confirmed && a.from <= t && goals && same(pa.targets, goals)) pa.startedOn = t;
    else if (orig?.startedOn && a.from <= t) { pa.startedOn = orig.startedOn; if (!same(orig.targets, pa.targets) || orig.retarget) pa.retarget = true; }
    else if (a.from <= t && goals && same(pa.targets, goals)) pa.startedOn = t;
    if (pa.retarget && goals && same(pa.targets, goals)) delete pa.retarget;
    const drop = new Set([ed.editId, ed.oldNextId].filter(Boolean));
    const list = plan.phases.filter(p => !drop.has(p.id));
    list.push(pa);
    if (b) {
      const ob = b.orig;
      const pb = { id: ob?.id || newId(), kind: b.kind, ...(ob?.name && ob.kind === b.kind ? { name: ob.name } : {}), from: b.from, review: b.review, targets: b.targets.map(Number) };
      if (ob?.startedOn && ob.kind === b.kind && same(ob.targets, pb.targets)) pb.startedOn = ob.startedOn;
      list.push(pb);
    }
    // Phases after the edited ones stay; any overlap moves them along.
    plan.phases = tidy(list, pa.id);
    for (const p of plan.phases) if (p.startedOn && p.from > t) delete p.startedOn;   // a phase moved to later has not started
    if (!plan.pinnedOn) plan.pinnedOn = t;
    if (JSON.stringify(s.plan13 || null) === JSON.stringify(plan)) { close(); app.message?.('Plan unchanged.'); return true; }
    // Save first and close only when it worked: on a full phone the sheet stays open with what was typed.
    if (!app.setFields({ plan13: plan }, { label: 'Plan saved · targets unchanged', kind: 'save' })) return fail('⚠️ Could not save. Storage may be full. Your plan is unchanged. Try again.');
    close();
    return true;
  }
  function remove(id) {
    const app = A(), plan = planOf(app.state());
    plan.phases = plan.phases.filter(p => p.id !== id);
    if (!app.setFields({ plan13: plan }, { label: 'Phase removed', kind: 'off' })) { const err = $('p13-error'); if (err) err.textContent = '⚠️ Could not save. Storage may be full. Nothing was removed. Try again.'; return; }
    close();
  }

  /* ---- Settings: every phase with its dates and targets, each editable ---- */
  function renderSettings(s) {
    const anchor = $('phase-settings'); if (!anchor) return;
    let box = $('plan13-settings');
    if (!box) { box = el('div', 'ch-group p13-settings'); box.id = 'plan13-settings'; }
    if (box.previousElementSibling !== anchor) anchor.after(box);
    const focusId = box.contains(document.activeElement) ? document.activeElement.dataset.p13 : null;
    const t = today(), ph = phasesOf(s), c = current(s, t), list = el('div', 'ch-list p13-list');
    for (const p of ph) {
      const state = c.inForce === p ? (c.status === 'due' ? '👀 Review due' : '🔥 Now') : p.review < t ? '✅ Done' : p.from > t ? '⏳ Planned' : '🙋 Needs you';
      const row = el('div', 'p13-row'), words = el('div', 'p13-row__words');
      words.append(el('b', 'p13-row__title', label(p) + ' · ' + state), el('span', 'p13-row__meta', wdm(p.from) + ' to ' + wdm(p.review) + ' · ' + weeksText(p.from, p.review)), el('span', 'p13-row__meta', targetsText(p.targets)));
      const edit = btn('p13-btn', 'Edit', () => open({ phaseId: p.id })); edit.dataset.p13 = 'edit-' + p.id; edit.setAttribute('aria-label', 'Edit ' + label(p) + ', ' + wdm(p.from));
      row.dataset.phase = p.id; row.append(words, edit); list.append(row);
    }
    const add = btn('p13-row p13-row--add', ph.length ? 'Add a phase' : 'Set up a phase plan', () => open(ph.length ? { startAfter: ph[ph.length - 1].id } : {}));
    add.dataset.p13 = 'add'; list.append(add);
    box.replaceChildren(el('h2', 'ch-list-h', 'Phase plan'), list, el('p', 'ch-list-f', 'New targets start only when you tap Apply or Start on Today. Past days keep their targets.'));
    if (focusId) box.querySelector(`[data-p13="${focusId}"]`)?.focus({ preventScroll: true });
  }

  function render(detail) {
    const app = A(); if (!app?.state) return;
    const s = detail?.state || app.state(), key = detail?.key || app.selectedKey?.() || today();
    try { renderToday(s, key); renderSettings(s); } catch (err) { console.error('plan13', err); }
  }
  document.addEventListener('chad:render', e => render(e.detail));
  // The legacy pin runs inside app12.js's start-up (read, pin, save), never on a timer: one deterministic write.
  root.CHADPlan13 = { open, close, current, upcoming, inForceAt, hint, pin, tidy, phasesOf, render };
})(typeof window !== 'undefined' ? window : globalThis);
