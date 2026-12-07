'use strict';
// CHAD v13 · first-run macro quiz. After a person picks their name (onboard13 'chad:profile'), CHAD asks once how to set
// their daily targets: type in targets they already have, or answer five short questions for a conservative estimate
// (Mifflin-St Jeor; method, constants and sources in docs/MACRO-QUIZ.md). Everything stays on this phone. Saving goes
// through CHADApp.setGoals: targets apply from today on (past days keep theirs, so Crew points stand), with one Undo.
// localStorage 'chad.quiz13': 'pending' (shown on every launch until Save or Skip) | 'done'. 'chad.quiz13.draft' keeps
// typed answers while it is pending, so closing the app mid-quiz loses nothing. An existing install never gets the quiz
// on its own; anyone can rerun it from Settings ('Work out my targets').
(() => {
  const FLAG = 'chad.quiz13', DRAFT = 'chad.quiz13.draft';
  const FACTOR = { sitting: 1.2, light: 1.375, moderate: 1.55, very: 1.725 };
  const CHANGE = { lose: 0.85, maintain: 1.0, gain: 1.05 };
  const SEX_S = { male: 5, female: -161, unsaid: -78 };
  const FLOOR = { male: 1500, female: 1200, unsaid: 1350 };
  const round5 = x => Math.round(x / 5) * 5;

  // Pure. answers {age, sex, height (cm), weight (kg), activity, goal} -> targets plus the working.
  function estimate(a) {
    const w = Number(a.weight), h = Number(a.height), age = Number(a.age), sex = Object.hasOwn(SEX_S, a.sex) ? a.sex : 'unsaid';
    const factor = FACTOR[a.activity] ?? FACTOR.sitting, change = CHANGE[a.goal] ?? 1, floor = FLOOR[sex];
    const bmr = 10 * w + 6.25 * h - 5 * age + SEX_S[sex], tdee = bmr * factor;
    // Capped at the quiz's own save limits (6,000 kcal, 900 g carbs), so a suggestion can always be saved.
    const kcal = Math.min(6000, Math.round(Math.max(tdee * change, bmr, floor) / 10) * 10);
    const m = h / 100, bmi = w / (m * m), refWeight = bmi > 30 ? 25 * m * m : w;
    const protein = round5(1.6 * refWeight), fat = round5(0.25 * kcal / 9);
    let carbs = round5(Math.max(0, kcal - 4 * protein - 9 * fat) / 4); if (carbs < 1) carbs = 1; carbs = Math.min(carbs, 900);
    return { kcal, protein, carbs, fat, bmr, tdee, factor, change, floor, refWeight };
  }

  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { } };
  const today = () => window.CHADApp?.dayKey?.() || null;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fmt = n => Math.round(n).toLocaleString('en-AU');

  const ACTIVITY = [
    ['sitting', 'Mostly sitting', 'Desk job, little or no exercise.'],
    ['light', 'Lightly active', 'On your feet some of the day, or exercise 1–3 days a week.'],
    ['moderate', 'Moderately active', 'Exercise 3–5 days a week.'],
    ['very', 'Very active', 'Hard exercise 6–7 days a week, or a physical job.']
  ];
  const GOAL = [
    ['lose', 'Lose fat (Cut)', 'A modest deficit: about 15% under what you burn.'],
    ['maintain', 'Maintain', 'Eat about what you burn.'],
    ['gain', 'Build muscle (Bulk)', 'A small surplus: about 5% over what you burn.']
  ];
  const SEX = [['male', 'Male'], ['female', 'Female'], ['unsaid', 'Rather not say']];
  const TARGETS = [['kcal', 'Calories', 'kcal', 800, 6000], ['protein', 'Protein', 'g', 20, 400], ['carbs', 'Carbs', 'g', 1, 900], ['fat', 'Fat', 'g', 10, 300]];
  const SUGGEST_STEPS = ['about', 'body', 'activity', 'goal', 'review'];
  const BACK = { enter: 'choose', about: 'choose', body: 'about', activity: 'body', goal: 'activity', review: 'goal', minor: 'about' };

  let root = null, d = null, opener = null;   // d: the draft { from, step, path, answers, enter, review, reviewFor }

  const keep = () => { if (d && d.from === 'onboard') set(DRAFT, JSON.stringify(d)); };
  function readInputs() {                      // what is typed now goes into the draft, so Back keeps it
    if (!root || !d) return;
    for (const [id, k] of [['q13-age', 'age'], ['q13-height', 'height'], ['q13-weight', 'weight']]) { const i = root.querySelector('#' + id); if (i) d.answers[k] = i.value.trim(); }
    if (d.step === 'enter' || d.step === 'review') {
      const box = d.step === 'enter' ? (d.enter ||= {}) : (d.review ||= {});
      for (const [k] of TARGETS) { const i = root.querySelector('#q13-' + k); if (i) box[k] = i.value.trim(); }
    }
    keep();
  }

  function open(from = 'settings', resume = null) {
    if (root) return;
    const st = window.CHADApp?.state?.() || {}, prev = st.quiz13 && typeof st.quiz13 === 'object' ? st.quiz13 : null;
    d = resume || { from, step: 'choose', path: null, answers: { ...(prev?.answers || {}) }, enter: null, review: null, reviewFor: null };
    if (!d.answers || typeof d.answers !== 'object') d.answers = {};
    opener = document.activeElement;
    root = el('section', 'q13'); root.id = 'quiz13';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'q13-title');
    // On the document (capture): a tap on text or a WebKit button leaves focus on <body>, and Escape must still close.
    document.addEventListener('keydown', onKey, true);
    document.body.append(root);
    document.documentElement.classList.add('q13-on');
    show(STEPS[d.step] ? d.step : 'choose', true);
  }
  function close() {
    if (!root) return;
    document.removeEventListener('keydown', onKey, true);
    root.remove(); root = null;
    document.documentElement.classList.remove('q13-on');
    if (opener && opener.isConnected && opener !== document.body) try { opener.focus({ preventScroll: true }); } catch { }
    opener = null;
  }
  function skip() {                            // closes, keeps the current targets, never comes back on its own
    set(FLAG, 'done'); set(DRAFT, null); close(); d = null;
  }
  function back() {
    readInputs();
    if (d.step === 'choose') {                 // first step: back to the name picker (first run) or out (Settings)
      const from = d.from; close(); d = null;
      if (from === 'onboard' && window.CHADProfile13?.repick) window.CHADProfile13.repick();
      return;
    }
    show(BACK[d.step] || 'choose', true);
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); skip(); return; }
    if (e.key !== 'Tab') return;               // keep focus inside the dialog
    const f = [...root.querySelectorAll('button:not([disabled]), input, summary')].filter(x => x.getClientRects().length);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1], a = document.activeElement;
    if (e.shiftKey && (a === first || !f.includes(a))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (a === last || !root.contains(a))) { e.preventDefault(); first.focus(); }
  }

  /* ---- building blocks ---- */
  function button(cls, text, fn, attrs = {}) {
    const b = el('button', cls); b.type = 'button';
    if (Array.isArray(text)) b.append(el('span', cls + '__title', text[0]), el('span', cls + '__desc', text[1])); else b.textContent = text;
    for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
    b.addEventListener('click', fn);
    return b;
  }
  function field(id, label, unit, value, { mode = 'numeric', min, max, step = '1' } = {}) {
    const wrap = el('label', 'q13__field'); wrap.htmlFor = id;
    const i = el('input', 'q13__input'); i.id = id; i.type = 'number'; i.inputMode = mode; i.autocomplete = 'off'; i.min = min; i.max = max; i.step = step;
    if (value != null && value !== '') i.value = value;
    i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); root?.querySelector('.q13__next')?.click(); } });
    i.addEventListener('input', readInputs);   // typed values survive a reload while the quiz is pending
    wrap.append(el('span', 'q13__label', label), i, el('span', 'q13__unit', unit));
    return wrap;
  }
  function error(text) {
    const p = root?.querySelector('.q13__error'); if (!p) return;
    p.textContent = '⚠️ ' + text; p.hidden = false;
  }
  function frame(step, eyebrow, title, sub) {
    d.step = step; root.dataset.step = step; keep();
    root.replaceChildren();
    const bar = el('div', 'q13__bar');
    bar.append(button('q13__back', 'Back', back), button('q13__skip', 'Skip', skip));
    const body = el('div', 'q13__body');
    if (eyebrow) body.append(el('p', 'q13__eyebrow', eyebrow));
    const h = el('h1', 'q13__title', title); h.id = 'q13-title'; h.tabIndex = -1; body.append(h);
    if (sub) body.append(el('p', 'q13__sub', sub));
    const card = el('div', 'q13__card'), err = el('p', 'q13__error'); err.setAttribute('role', 'alert'); err.hidden = true;
    body.append(card, err);
    root.append(bar, body);
    return { body, card };
  }
  const eyebrowFor = step => { const i = SUGGEST_STEPS.indexOf(step); return `Step ${i + 1} of ${SUGGEST_STEPS.length}`; };
  function show(step, keepReview = false) {
    if (!root) return;
    STEPS[step](keepReview);
    root.scrollTop = 0;
    const focus = () => { const h = root?.querySelector('#q13-title'); if (h && !root.contains(document.activeElement)) try { h.focus({ preventScroll: true }); } catch { } };
    focus(); requestAnimationFrame(focus);     // at launch the app may take focus after us: take it back once
  }
  function targetFields(card, pre) {
    for (const [k, label, unit, min, max] of TARGETS) card.append(field('q13-' + k, label, unit, pre?.[k], { mode: k === 'kcal' ? 'numeric' : 'decimal', min, max, step: k === 'kcal' ? '1' : '0.1' }));
  }

  const STEPS = {
    choose() {
      const { card } = frame('choose', null, 'Your daily targets', 'Calories, protein, carbs and fat for each day. Change them any time in Settings.');
      card.classList.add('q13__choices');
      card.append(
        button('q13__choice', ['Enter my existing daily targets', 'From your coach, dietitian or another app.'], () => { d.path = 'enter'; show('enter'); }, { 'data-q13': 'enter' }),
        button('q13__choice', ['Suggest targets based on my goals', 'Five quick questions. About a minute.'], () => { d.path = 'suggest'; show('about'); }, { 'data-q13': 'suggest' }));
    },
    enter() {
      d.path = 'enter';
      const { card, body } = frame('enter', null, 'Enter your targets', 'Your daily numbers. They apply from today.');
      const g = window.CHADApp?.goals?.(today()) || {};
      targetFields(card, d.enter || (window.CHADApp?.targetsReady() ? { kcal: g.target, protein: g.proteinGoal, carbs: g.carbsGoal, fat: g.fatGoal } : null));
      body.append(button('q13__next', 'Save targets', () => saveTargets('enter')));
    },
    about() {
      d.path = 'suggest';
      const { card, body } = frame('about', eyebrowFor('about'), 'About you', null);
      card.append(field('q13-age', 'Age', 'years', d.answers.age, { min: 13, max: 99 }));
      const grp = el('div', 'q13__group'); grp.setAttribute('role', 'group'); grp.setAttribute('aria-labelledby', 'q13-sex-label');
      const lab = el('p', 'q13__label q13__label--group'); lab.id = 'q13-sex-label';
      lab.append(el('span', '', 'Sex'), el('span', 'q13__hint', 'For the calorie formula only'));
      const row = el('div', 'q13__seg');
      for (const [v, t] of SEX) row.append(button('q13__opt', t, () => {
        d.answers.sex = v; for (const b of row.children) b.setAttribute('aria-pressed', String(b.dataset.q13Sex === v)); keep();
      }, { 'data-q13-sex': v, 'aria-pressed': String(d.answers.sex === v) }));
      grp.append(lab, row); card.append(grp);
      body.append(button('q13__next', 'Next', () => {
        readInputs();
        const raw = d.answers.age, age = Number(raw);
        if (raw === '' || !Number.isInteger(age) || age < 13 || age > 99) return error('Enter your age in whole years, 18 to 99.');
        if (age < 18) return show('minor');
        if (!Object.hasOwn(SEX_S, d.answers.sex)) return error('Choose one: Male, Female or Rather not say.');
        show('body');
      }));
    },
    body() {
      const { card, body } = frame('body', eyebrowFor('body'), 'Height and weight', 'Today’s weight is fine. Nothing leaves this phone.');
      card.append(field('q13-height', 'Height', 'cm', d.answers.height, { min: 120, max: 230 }), field('q13-weight', 'Weight', 'kg', d.answers.weight, { mode: 'decimal', min: 35, max: 300, step: '0.1' }));
      body.append(button('q13__next', 'Next', () => {
        readInputs();
        const h = Number(d.answers.height), w = Number(d.answers.weight);
        if (d.answers.height === '' || !(h >= 120 && h <= 230)) return error('Enter a height from 120 to 230 cm.');
        if (d.answers.weight === '' || !(w >= 35 && w <= 300)) return error('Enter a weight from 35 to 300 kg.');
        show('activity');
      }));
    },
    activity() {
      const { card } = frame('activity', eyebrowFor('activity'), 'How active are you?', 'Pick the closest. Think of a normal week.');
      card.classList.add('q13__choices');
      for (const [v, t, desc] of ACTIVITY) card.append(button('q13__choice', [t, desc], () => { d.answers.activity = v; show('goal'); }, { 'data-q13-activity': v, 'aria-pressed': String(d.answers.activity === v) }));
    },
    goal() {
      const { card } = frame('goal', eyebrowFor('goal'), 'What’s your goal?', null);
      card.classList.add('q13__choices');
      for (const [v, t, desc] of GOAL) card.append(button('q13__choice', [t, desc], () => { d.answers.goal = v; show('review'); }, { 'data-q13-goal': v, 'aria-pressed': String(d.answers.goal === v) }));
    },
    review() {
      const a = d.answers, e = estimate(a), sig = JSON.stringify([a.age, a.sex, a.height, a.weight, a.activity, a.goal]);
      if (!d.review || d.reviewFor !== sig) { d.review = { kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat }; d.reviewFor = sig; }   // same answers: keep edits
      const { card, body } = frame('review', eyebrowFor('review'), 'Your suggested targets', 'A starting point. Change any number, then save.');
      targetFields(card, d.review);
      const how = el('details', 'q13__how'); how.append(el('summary', '', 'How this was worked out'));
      const sexWord = { male: 'male', female: 'female', unsaid: 'not said (midpoint of the male and female formulas)' }[a.sex] || 'not said';
      const goalWord = { lose: 'Lose fat: 15% under (×0.85)', maintain: 'Maintain: no change (×1.00)', gain: 'Build muscle: 5% over (×1.05)' }[a.goal];
      const ul = el('ul', 'q13__list');
      for (const t of [
        `Resting burn (BMR, Mifflin-St Jeor): ${fmt(e.bmr)} kcal. Age ${a.age}, ${a.height} cm, ${a.weight} kg, sex ${sexWord}.`,
        `Activity factor ×${e.factor}: about ${fmt(e.tdee)} kcal a day.`,
        `${goalWord}. Never below your BMR or ${fmt(e.floor)} kcal. Rounded to 10 kcal.`,
        `Protein: 1.6 g per kg ${e.refWeight !== Number(a.weight) ? 'of a healthy reference weight (' + Math.round(e.refWeight) + ' kg, BMI 25)' : 'of body weight'}.`,
        'Fat: 25% of calories. Carbs: the rest. Grams rounded to 5.'
      ]) ul.append(el('li', '', t));
      how.append(ul, el('p', 'q13__src', 'Sources: Mifflin et al. 1990; Frankenfield et al. 2005; FAO/WHO/UNU 2004; ISSN protein position stand (Jäger et al. 2017); Morton et al. 2018; NHMRC Nutrient Reference Values.'));
      body.append(how, el('p', 'q13__note', 'Estimates for healthy adults, not medical advice. Pregnant, breastfeeding or managing a health condition? Check with your GP or dietitian.'));
      body.append(button('q13__next', 'Save targets', () => saveTargets('suggest')));
    },
    minor() {
      const { card, body } = frame('minor', null, 'Adults only', null);
      card.append(el('p', 'q13__text', 'CHAD’s suggestions are for adults (18+).'), el('p', 'q13__text', 'Use targets from your doctor, dietitian or coach.'));
      body.append(button('q13__next', 'Enter my targets', () => { d.path = 'enter'; show('enter'); }, { 'data-q13': 'enter' }));
    }
  };

  function saveTargets(path) {
    readInputs();
    const box = path === 'enter' ? d.enter : d.review, v = [];
    for (const [k, label, unit, min, max] of TARGETS) {
      const raw = box?.[k], n = Number(raw);
      if (raw === '' || raw == null || !Number.isFinite(n) || n < min || n > max) { error(`${label}: enter ${fmt(min)} to ${fmt(max)} ${unit}.`); root.querySelector('#q13-' + k)?.focus(); return; }
      v.push(n);
    }
    const app = window.CHADApp;
    if (!app?.setGoals) return error('Could not save right now. Your targets are unchanged. Try again.');
    const quiz13 = { path, at: new Date().toISOString() };
    if (path === 'suggest') { const a = d.answers; quiz13.answers = { age: Number(a.age), sex: a.sex, height: Number(a.height), weight: Number(a.weight), activity: a.activity, goal: a.goal }; }
    const goal = d.answers.goal, draft = d;
    close();                                   // close first: the Undo toast sits on the app, not under the quiz
    const saved = app.setGoals(v, { label: 'Targets saved', extra: { quiz13 } }), g = saved && app.goals(app.dayKey());
    if (!saved || !g || g.target !== v[0] || g.proteinGoal !== v[1]) {        // storage full or blocked: stay on this step
      d = null; open(draft.from, draft); error('Could not save. Storage may be full or blocked. Your targets are unchanged. Try again.'); return;
    }
    set(FLAG, 'done'); set(DRAFT, null); d = null;
    if (path === 'suggest' && typeof window.CHADPlan13?.open === 'function') {   // next: pick the phase dates (skippable)
      try { window.CHADPlan13.open({ kind: goal === 'lose' ? 'cut' : goal === 'gain' ? 'bulk' : 'maintain', targets: v, confirmed: true, from: 'quiz' }); } catch (err) { console.error(err); }
    }
  }

  /* ---- Settings: rerun any time ---- */
  function settingsButton() {
    const form = document.getElementById('settings-form');
    if (!form || document.getElementById('q13-open')) return;
    const wrap = el('div', 'q13-entry');
    const b = button('q13-entry__btn', 'Work out my targets', () => open('settings')); b.id = 'q13-open';
    wrap.append(b, el('p', 'q13-entry__hint', 'Enter targets you already have, or answer five questions for a suggestion.'));
    form.after(wrap);
  }

  /* ---- launch ---- */
  function launch() {
    settingsButton();
    if (get(FLAG) !== 'pending' || !window.CHADProfile13?.get?.() || document.getElementById('onboard13')) return;
    let resume = null; try { resume = JSON.parse(get(DRAFT) || 'null'); } catch { }
    if (!resume || typeof resume !== 'object' || !STEPS[resume.step] || !resume.answers || typeof resume.answers !== 'object') resume = null;
    open('onboard', resume ? { ...resume, from: 'onboard' } : null);
  }
  document.addEventListener('chad:profile', () => {      // a person tapped their name in the first-run picker
    set(FLAG, 'pending');
    if (!root) open('onboard');
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', launch, { once: true }); else launch();

  window.CHADQuiz13 = { estimate, open: from => open(from === 'onboard' ? 'onboard' : 'settings') };
})();
